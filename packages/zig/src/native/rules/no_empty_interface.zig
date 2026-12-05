//! `ts/no-empty-interface` - port of packages/pickier/src/rules/ts/modern-ts-rules.ts
//!
//! Disallows declaration of empty TypeScript interfaces.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "ts/no-empty-interface";

fn isTsExt(file_path: []const u8) bool {
    const dot = std.mem.lastIndexOfScalar(u8, file_path, '.') orelse return false;
    const ext = file_path[dot + 1 ..];
    return std.ascii.eqlIgnoreCase(ext, "ts") or
        std.ascii.eqlIgnoreCase(ext, "tsx") or
        std.ascii.eqlIgnoreCase(ext, "mts") or
        std.ascii.eqlIgnoreCase(ext, "cts");
}

fn isIdentChar(c: u8) bool {
    return text.isWordByte(c) or c == '$';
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
    if (std.mem.indexOf(u8, ctx.content, "interface") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);

    var from: usize = 0;
    while (std.mem.indexOfPos(u8, masked, from, "interface")) |pos| {
        from = pos + "interface".len;
        if (pos > 0 and text.isWordByte(masked[pos - 1])) continue;

        // Require \s+
        const after_kw = pos + "interface".len;
        const name_start = skipWs(masked, after_kw);
        if (name_start == after_kw) continue;

        // Capture ([\w$]+)
        var name_end = name_start;
        while (name_end < masked.len and isIdentChar(masked[name_end])) : (name_end += 1) {}
        if (name_end == name_start) continue;

        const name = masked[name_start..name_end];
        var j = skipWs(masked, name_end);

        // Optional (?:\s*<[^>]*>)?
        if (j < masked.len and masked[j] == '<') {
            const gt = std.mem.indexOfScalarPos(u8, masked, j + 1, '>') orelse continue;
            j = skipWs(masked, gt + 1);
        }

        // Require \{\s*\}
        if (j >= masked.len or masked[j] != '{') continue;
        j = skipWs(masked, j + 1);
        if (j >= masked.len or masked[j] != '}') continue;

        const loc = offsetToLineCol(masked, pos);
        const msg = try std.fmt.allocPrint(a, "An empty interface '{s}' is equivalent to `{{}}`", .{name});
        try out.append(a, .{
            .line = loc.line,
            .column = loc.col,
            .rule_id = rule_id,
            .message = msg,
            .severity = .warning,
            .help = "Add members to the interface, extend another interface, or replace it with a type alias.",
        });
        from = j + 1;
    }
}

test "no-empty-interface flags empty interfaces and ignores non-empty and extending ones" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\// interface Ignored {}
        \\interface Empty {}
        \\interface GenericEmpty<T> {
        \\}
        \\interface NonEmpty { a: number }
        \\interface Sub extends NonEmpty {}
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 2), issues.items[0].line);
    try std.testing.expectEqualStrings("An empty interface 'Empty' is equivalent to `{}`", issues.items[0].message);
    try std.testing.expectEqual(@as(u32, 3), issues.items[1].line);
}
