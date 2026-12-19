//! `pickier-zig lint-batch`: lint files for the TypeScript CLI on every core.
//!
//! Reads one JSON request from stdin -
//!
//!   { "threads": 11,
//!     "format": { "quotes": "single", "indent": 2, "indentStyle": "spaces" },
//!     "builtins": { "quotes": "warning", "indent": "warning", "no-debugger": "error", ... },
//!     "rules": [ { "id": "general/no-unused-vars", "severity": "error", "options": {...} }, ... ],
//!     "files": [ "/abs/a.ts", ... ] }
//!
//! - and writes `{"v":<protocol_version>,"f":[...]}`, with one entry per file
//! in the same order: the file's issues (see `lintOne` for the encoding), or
//! `null` when the file could not be read or was declined (the CLI then lints
//! it itself).
//! Exit status 2 means the request asked for something this engine does not
//! implement, and nothing was written.

const std = @import("std");
const types = @import("types.zig");
const pipeline = @import("pipeline.zig");
const registry = @import("registry.zig");

const Allocator = std.mem.Allocator;
const gpa = std.heap.smp_allocator;

/// The output format's version, which the CLI checks before decoding: a CLI
/// paired with an engine of another version lints on the TypeScript path.
pub const protocol_version = 2;

const empty_issues_json: []const u8 = "{\"s\":[],\"i\":[]}";
const max_file_size: u64 = 50 * 1024 * 1024;
const scratch_retain_limit: usize = 8 * 1024 * 1024;

const Job = struct {
    io: std.Io,
    files: []const []const u8,
    settings: *const types.Settings,
    next: std.atomic.Value(usize) = .init(0),
    results: []?[]const u8,
    failed: std.atomic.Value(bool) = .init(false),
};

pub fn run(io: std.Io, arena: Allocator) !u8 {
    var stdin_buf: [65536]u8 = undefined;
    var reader = std.Io.File.stdin().readerStreaming(io, &stdin_buf);
    const raw = try reader.interface.allocRemaining(arena, .unlimited);
    const request = std.json.parseFromSliceLeaky(std.json.Value, arena, raw, .{}) catch {
        writeStderr(io, "lint-batch: invalid JSON request\n");
        return 1;
    };
    if (request != .object) {
        writeStderr(io, "lint-batch: request root must be a JSON object\n");
        return 1;
    }

    var settings: types.Settings = .{};
    const root = request.object;
    if (root.get("format")) |fmt| {
        if (fmt != .object) return 1;
        if (fmt.object.get("quotes")) |q| {
            if (q == .string) settings.quotes = if (std.mem.eql(u8, q.string, "double")) .double else .single;
        }
        if (fmt.object.get("indent")) |n| {
            if (n == .integer) {
                settings.indent = std.math.cast(u8, n.integer) orelse {
                    writeStderr(io, "lint-batch: format.indent out of range\n");
                    return 1;
                };
            }
        }
        if (fmt.object.get("indentStyle")) |s| {
            if (s == .string) settings.indent_style = if (std.mem.eql(u8, s.string, "tabs")) .tabs else .spaces;
        }
    }
    if (root.get("builtins")) |b| {
        if (b != .object) return 1;
        const sev = struct {
            fn of(v: ?std.json.Value) ?types.Severity {
                const value = v orelse return null;
                return if (value == .string) types.Severity.parse(value.string) else null;
            }
        };
        settings.builtins = .{
            .quotes = sev.of(b.object.get("quotes")),
            .indent = sev.of(b.object.get("indent")),
            .no_debugger = sev.of(b.object.get("no-debugger")),
            .no_console = sev.of(b.object.get("no-console")),
            .no_template_curly_in_string = sev.of(b.object.get("no-template-curly-in-string")),
            .no_cond_assign = sev.of(b.object.get("no-cond-assign")),
        };
    }
    var rules: std.ArrayList(types.RuleSetting) = .empty;
    if (root.get("rules")) |list| {
        if (list != .array) return 1;
        for (list.array.items) |item| {
            if (item != .object) return 1;
            const id_val = item.object.get("id") orelse return 1;
            if (id_val != .string) return 1;
            const id = id_val.string;
            const check_fn = registry.lookup(id) orelse {
                writeStderr(io, "lint-batch: rule not implemented natively: ");
                writeStderr(io, id);
                writeStderr(io, "\n");
                return 2;
            };
            const options = item.object.get("options");
            try rules.append(arena, .{
                .id = id,
                .severity = if (item.object.get("severity")) |v| (if (v == .string) types.Severity.parse(v.string) else null) else null,
                .options = if (options != null and options.? != .null) options else null,
                .check_fn = check_fn,
                .default_help = try pipeline.defaultHelp(arena, id),
            });
        }
    }
    settings.rules = rules.items;

    const files_val = root.get("files") orelse {
        writeStderr(io, "lint-batch: missing files array\n");
        return 1;
    };
    if (files_val != .array) return 1;
    var files: std.ArrayList([]const u8) = .empty;
    for (files_val.array.items) |f| {
        if (f != .string) return 1;
        try files.append(arena, f.string);
    }

    const results = try arena.alloc(?[]const u8, files.items.len);
    @memset(results, null);
    var job: Job = .{ .io = io, .files = files.items, .settings = &settings, .results = results };

    const cpus = std.Thread.getCpuCount() catch 1;
    const wanted: usize = blk: {
        if (root.get("threads")) |t| {
            if (t == .integer) {
                const clamped = @max(@as(i64, 1), @min(t.integer, @as(i64, 256)));
                break :blk @intCast(clamped);
            }
        }
        break :blk cpus;
    };
    const threads = @max(1, @min(wanted, @max(@as(usize, 1), files.items.len)));

    // Own per-worker result arenas so they are cleanly released after stdout flush.
    const result_arenas = try arena.alloc(std.heap.ArenaAllocator, threads);
    for (result_arenas) |*ra| ra.* = std.heap.ArenaAllocator.init(gpa);
    defer for (result_arenas) |*ra| ra.deinit();

    // Spawn `threads - 1` helper threads and run one worker on the main thread
    // so total active workers equals `threads` without oversubscription.
    const extra = threads - 1;
    const pool = try arena.alloc(?std.Thread, extra);
    for (pool, 0..) |*t, idx| {
        t.* = std.Thread.spawn(.{ .stack_size = 16 << 20 }, worker, .{ &job, &result_arenas[idx + 1] }) catch null;
    }
    worker(&job, &result_arenas[0]);
    for (pool) |t| {
        if (t) |thread| thread.join();
    }

    if (job.failed.load(.acquire)) return 1;

    // Stream output directly without duplicating all results in a second buffer.
    var stdout_buf: [65536]u8 = undefined;
    var w = std.Io.File.stdout().writerStreaming(io, &stdout_buf);
    var hdr_buf: [64]u8 = undefined;
    const hdr = try std.fmt.bufPrint(&hdr_buf, "{{\"v\":{d},\"f\":[", .{protocol_version});
    try w.interface.writeAll(hdr);
    for (results, 0..) |r, i| {
        if (i > 0) try w.interface.writeAll(",");
        try w.interface.writeAll(r orelse "null");
    }
    try w.interface.writeAll("]}\n");
    try w.interface.flush();
    return 0;
}

const worker_chunk_size: usize = 8;

fn worker(job: *Job, result_arena: *std.heap.ArenaAllocator) void {
    // Reuse a single ArenaAllocator across all files processed by this thread,
    // capping retained capacity so one huge minified file doesn't pin RAM forever.
    var scratch_arena = std.heap.ArenaAllocator.init(gpa);
    defer scratch_arena.deinit();

    const result_alloc = result_arena.allocator();

    while (true) {
        const start = job.next.fetchAdd(worker_chunk_size, .acq_rel);
        if (start >= job.files.len) return;
        const end = @min(start + worker_chunk_size, job.files.len);
        for (start..end) |i| {
            _ = scratch_arena.reset(.{ .retain_with_limit = scratch_retain_limit });
            job.results[i] = lintOne(job, job.files[i], scratch_arena.allocator(), result_alloc) catch |err| blk: {
                if (err == error.UnsupportedRule) job.failed.store(true, .release);
                break :blk null;
            };
        }
    }
}

/// One file's issues as a JSON array, or an error if it could not be read.
fn lintOne(job: *Job, path: []const u8, arena: Allocator, result_alloc: Allocator) ![]const u8 {
    const file = try std.Io.Dir.cwd().openFile(job.io, path, .{});
    defer file.close(job.io);
    const stat = try file.stat(job.io);
    if (stat.kind != .file or stat.size > max_file_size) return error.Declined;
    const size: usize = @intCast(stat.size);
    const buf = try arena.alloc(u8, size);
    const n = if (size == 0) 0 else try file.readPositionalAll(job.io, buf, 0);
    const content = buf[0..n];

    const issues = try pipeline.lintFile(arena, path, content, job.settings);
    if (issues.len == 0) return empty_issues_json;

    // `{"s":[strings],"i":[line,column,ruleId,message,severity,help,rule, ...]}`:
    // each issue is seven numbers, the strings indexes into `s` (help -1 when
    // there is none, severity 0 error / 1 warning), and the reporting rule's
    // index in the request's `rules` (-1 for a built-in check), which lets the
    // CLI merge these issues with ones from rules it ran itself. Rule ids, messages and
    // help repeat across a file's issues; sending each once keeps a run with
    // tens of thousands of issues from being mostly JSON.
    var table: Strings = .{ .index = std.StringHashMap(u32).init(arena) };
    var numbers: std.ArrayList(u8) = .empty;
    for (issues, 0..) |issue, k| {
        if (k > 0) try numbers.append(arena, ',');
        const rule = try table.intern(arena, issue.rule_id);
        const message = try table.intern(arena, issue.message);
        const help: i64 = if (issue.help) |h| try table.intern(arena, h) else -1;
        try numbers.print(arena, "{d},{d},{d},{d},{d},{d},{d}", .{
            issue.line,
            issue.column,
            rule,
            message,
            @as(u8, if (issue.severity == .@"error") 0 else 1),
            help,
            issue.rule_index,
        });
    }
    var json: std.ArrayList(u8) = .empty;
    try json.appendSlice(arena, "{\"s\":[");
    for (table.list.items, 0..) |str, k| {
        if (k > 0) try json.append(arena, ',');
        try appendString(&json, arena, str);
    }
    try json.appendSlice(arena, "],\"i\":[");
    try json.appendSlice(arena, numbers.items);
    try json.appendSlice(arena, "]}");
    return result_alloc.dupe(u8, json.items);
}

/// Strings numbered in the order they are first seen.
const Strings = struct {
    index: std.StringHashMap(u32),
    list: std.ArrayList([]const u8) = .empty,

    fn intern(self: *Strings, allocator: Allocator, s: []const u8) !u32 {
        const gop = try self.index.getOrPut(s);
        if (!gop.found_existing) {
            gop.value_ptr.* = @intCast(self.list.items.len);
            try self.list.append(allocator, s);
        }
        return gop.value_ptr.*;
    }
};

/// A JSON string literal; only what JSON requires is escaped.
fn appendString(out: *std.ArrayList(u8), allocator: Allocator, s: []const u8) !void {
    try out.append(allocator, '"');
    for (s) |c| {
        switch (c) {
            '"' => try out.appendSlice(allocator, "\\\""),
            '\\' => try out.appendSlice(allocator, "\\\\"),
            '\n' => try out.appendSlice(allocator, "\\n"),
            '\r' => try out.appendSlice(allocator, "\\r"),
            '\t' => try out.appendSlice(allocator, "\\t"),
            0...8, 11, 12, 14...0x1f => try out.print(allocator, "\\u{x:0>4}", .{c}),
            else => try out.append(allocator, c),
        }
    }
    try out.append(allocator, '"');
}

fn writeStderr(io: std.Io, msg: []const u8) void {
    var buf: [1024]u8 = undefined;
    var w = std.Io.File.stderr().writerStreaming(io, &buf);
    w.interface.writeAll(msg) catch {};
    w.interface.flush() catch {};
}
