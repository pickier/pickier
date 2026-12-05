//! `ts/array-type` - port of packages/pickier/src/rules/ts/modern-ts-rules.ts
//!
//! Enforces `T[]` / `readonly T[]` shorthand over `Array<T>` / `ReadonlyArray<T>` for simple types.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "ts/array-type";

fn isTsExt(file_path: []const u8) bool {
    const dot = std.mem.lastIndexOfScalar(u8, file_path, '.') orelse return false;
    const ext = file_path[dot + 1 ..];
    return std.ascii.eqlIgnoreCase(ext, "ts") or
        std.ascii.eqlIgnoreCase(ext, "tsx") or
        std.ascii.eqlIgnoreCase(ext, "mts") or
        std.ascii.eqlIgnoreCase(ext, "cts");
}

fn skipWs(s: []const u8, start: usize) usize {
    var i = start;
    while (i < s.len) {
        const n = text.whitespaceLenAt(s, i);
        if (n == 0) break;
        i += n;
    }
    return i;
}

fn isTypeStart(c: u8) bool {
    return (c >= 'A' and c <= 'Z') or (c >= 'a' and c <= 'z') or c == '_' or c == '$';
}

fn isTypeCont(c: u8) bool {
    return text.isWordByte(c) or c == '$' or c == '.';
}

/// Mirrors `/\bnew\s+$/.test(masked.slice(Math.max(0, kw_start - 8), kw_start))`.
fn precededByNew(masked: []const u8, kw_start: usize) bool {
    const win_start = kw_start -| 8;
    const before = masked[win_start..kw_start];
    if (before.len < 4) return false;
    // Trim trailing JS whitespace; require at least one whitespace char
    const trimmed = text.trimEnd(before);
    if (trimmed.len == before.len) return false;
    if (!std.mem.endsWith(u8, trimmed, "new")) return false;
    const new_pos = trimmed.len - 3;
    if (new_pos > 0 and text.isWordByte(trimmed[new_pos - 1])) return false;
    return true;
}

fn offsetToLineCol(source: []const u8, offset: usize) struct { line: u32, col: u32 } {
    var line: u32 = 1;
    var last_nl: usize = 0;
    const end = @min(offset, source.len);
    var i: usize = 0;
    while (i < end) : (i += 1) {
        if (source[i] == '\n') {
            line += 1;
            last_nl = i + 1;
        }
    }
    const col: u32 = @intCast(text.utf16Index(source[last_nl..], end - last_nl) + 1);
    return .{ .line = line, .col = col };
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (!isTsExt(ctx.file_path)) return;
    if (std.mem.indexOf(u8, ctx.content, "Array") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);

    var from: usize = 0;
    while (std.mem.indexOfPos(u8, masked, from, "Array")) |pos| {
        from = pos + "Array".len;
        const is_readonly = pos >= "Readonly".len and std.mem.eql(u8, masked[pos - "Readonly".len .. pos], "Readonly");
        const kw_start = if (is_readonly) pos - "Readonly".len else pos;

        if (kw_start > 0 and text.isWordByte(masked[kw_start - 1])) continue;
        if (precededByNew(masked, kw_start)) continue;

        var j = skipWs(masked, pos + "Array".len);
        if (j >= masked.len or masked[j] != '<') continue;
        j = skipWs(masked, j + 1);
        if (j >= masked.len or !isTypeStart(masked[j])) continue;

        const inner_start = j;
        j += 1;
        while (j < masked.len and isTypeCont(masked[j])) : (j += 1) {}
        const inner = masked[inner_start..j];

        j = skipWs(masked, j);
        if (j >= masked.len or masked[j] != '>') continue;

        const matched = masked[kw_start .. j + 1];
        const expected = if (is_readonly)
            try std.fmt.allocPrint(a, "readonly {s}[]", .{inner})
        else
            try std.fmt.allocPrint(a, "{s}[]", .{inner});
        const msg = try std.fmt.allocPrint(a, "Use '{s}' instead of '{s}'", .{ expected, matched });
        const help = try std.fmt.allocPrint(a, "Replace '{s}' with '{s}' or run with --fix.", .{ matched, expected });
        const loc = offsetToLineCol(masked, kw_start);

        try out.append(a, .{
            .line = loc.line,
            .column = loc.col,
            .rule_id = rule_id,
            .message = msg,
            .severity = .warning,
            .help = help,
        });
        from = j + 1;
    }
}

test "array-type flags Array<T> and ReadonlyArray<T> and skips new Array<T>()" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\const a: Array<string> = []
        \\const b: ReadonlyArray<number> = []
        \\const c = new Array<string>()
        \\const d: Array<string | number> = []
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 1), issues.items[0].line);
    try std.testing.expectEqualStrings("Use 'string[]' instead of 'Array<string>'", issues.items[0].message);
    try std.testing.expectEqual(@as(u32, 2), issues.items[1].line);
    try std.testing.expectEqualStrings("Use 'readonly number[]' instead of 'ReadonlyArray<number>'", issues.items[1].message);
}
