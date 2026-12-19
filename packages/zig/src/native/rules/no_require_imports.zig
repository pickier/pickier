//! `ts/no-require-imports` - port of packages/pickier/src/rules/ts/no-require-imports.ts
//!
//! Disallows `require()` in `.ts` files; prefers ESM imports.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");

const rule_id = "ts/no-require-imports";

fn hasDynamicImport(s: []const u8) bool {
    var from: usize = 0;
    while (std.mem.indexOfPos(u8, s, from, "import")) |pos| {
        from = pos + 1;
        if (pos > 0 and text.isWordByte(s[pos - 1])) continue;
        var j = pos + "import".len;
        if (j < s.len and text.isWordByte(s[j])) continue;
        while (j < s.len) {
            const n = text.whitespaceLenAt(s, j);
            if (n == 0) break;
            j += n;
        }
        if (j < s.len and s[j] == '(') return true;
    }
    return false;
}

/// Matches `/^import\s+(?:\S.*|[\t\v\f \xA0\u1680\u2000-\u200A\u202F\u205F\u3000\uFEFF])=\s*require\s*\(/`.
fn isImportEqualsRequire(trimmed: []const u8) bool {
    if (!std.mem.startsWith(u8, trimmed, "import")) return false;
    var i: usize = "import".len;
    if (i >= trimmed.len) return false;
    const ws1 = text.whitespaceLenAt(trimmed, i);
    if (ws1 == 0) return false;
    while (i < trimmed.len) {
        const n = text.whitespaceLenAt(trimmed, i);
        if (n == 0) break;
        i += n;
    }
    if (i >= trimmed.len) return false;

    // Find `=\s*require\s*\(` anywhere after the non-empty post-import token
    var eq_from = i + 1;
    while (std.mem.indexOfScalarPos(u8, trimmed, eq_from, '=')) |eq| {
        eq_from = eq + 1;
        var j = eq + 1;
        while (j < trimmed.len) {
            const n = text.whitespaceLenAt(trimmed, j);
            if (n == 0) break;
            j += n;
        }
        if (!std.mem.startsWith(u8, trimmed[j..], "require")) continue;
        j += "require".len;
        while (j < trimmed.len) {
            const n = text.whitespaceLenAt(trimmed, j);
            if (n == 0) break;
            j += n;
        }
        if (j < trimmed.len and trimmed[j] == '(') return true;
    }
    return false;
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (!std.mem.endsWith(u8, ctx.file_path, ".ts")) return;
    if (std.mem.indexOf(u8, ctx.content, "require") == null) return;

    const a = ctx.allocator;
    const lines = try text.splitLines(a, ctx.content);
    var in_block_comment = false;

    for (lines, 0..) |raw, i| {
        var line: []const u8 = raw;
        if (in_block_comment) {
            if (std.mem.indexOf(u8, line, "*/")) |end_idx| {
                line = line[end_idx + 2 ..];
                in_block_comment = false;
            } else {
                continue;
            }
        }
        const block_start = std.mem.indexOf(u8, line, "/*");
        const line_comment = std.mem.indexOf(u8, line, "//");
        if (block_start != null and (line_comment == null or block_start.? < line_comment.?)) {
            const bs = block_start.?;
            if (std.mem.indexOfPos(u8, line, bs + 2, "*/")) |end_idx| {
                line = try std.mem.concat(a, u8, &.{ line[0..bs], line[end_idx + 2 ..] });
            } else {
                in_block_comment = true;
                line = line[0..bs];
            }
        }
        if (line_comment) |lc| {
            line = line[0..@min(lc, line.len)];
        }
        const trimmed = text.trim(line);
        if (trimmed.len == 0) continue;
        if (hasDynamicImport(trimmed)) continue;

        if (std.mem.indexOf(u8, trimmed, "require(")) |idx| {
            const col: usize = if (std.mem.indexOf(u8, raw, "require(")) |r_idx|
                text.utf16Index(raw, r_idx) + 1
            else
                text.utf16Index(trimmed, idx) + 1;
            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = @intCast(col),
                .rule_id = rule_id,
                .message = "Do not use require() in TypeScript files. Use ESM import syntax instead.",
                .severity = .@"error",
                .help = null,
            });
            continue;
        }
        if (isImportEqualsRequire(trimmed)) {
            const col: usize = if (std.mem.indexOf(u8, raw, "require(")) |r_idx|
                text.utf16Index(raw, r_idx) + 1
            else
                1;
            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = @intCast(col),
                .rule_id = rule_id,
                .message = "Do not use require() in TypeScript files. Use ESM import syntax instead.",
                .severity = .@"error",
                .help = null,
            });
        }
    }
}

test "no-require-imports flags require() and import = require() in .ts files" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\// const a = require('fs')
        \\const b = require('path')
        \\import c = require ('os')
        \\const d = await import('fs')
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 2), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 11), issues.items[0].column);
    try std.testing.expectEqual(@as(u32, 3), issues.items[1].line);
    try std.testing.expectEqual(@as(u32, 1), issues.items[1].column);
}

test "no-require-imports handles bare import line without OOB" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src = "import // require\n";
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 0), issues.items.len);
}
