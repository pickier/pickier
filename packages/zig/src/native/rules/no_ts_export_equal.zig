//! `ts/no-ts-export-equal` - port of packages/pickier/src/rules/ts/no-ts-export-equal.ts
//!
//! Disallows `exports =` in TypeScript files; prefers ESM `export default`.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "ts/no-ts-export-equal";

fn isTsPath(file_path: []const u8) bool {
    const dot = std.mem.lastIndexOfScalar(u8, file_path, '.') orelse return false;
    const ext = file_path[dot + 1 ..];
    return std.mem.eql(u8, ext, "ts") or
        std.mem.eql(u8, ext, "tsx") or
        std.mem.eql(u8, ext, "mts") or
        std.mem.eql(u8, ext, "cts");
}

fn findExportsEqual(line: []const u8) ?usize {
    var from: usize = 0;
    while (std.mem.indexOfPos(u8, line, from, "exports")) |pos| {
        from = pos + 1;
        if (pos > 0 and text.isWordByte(line[pos - 1])) continue;
        var j = pos + "exports".len;
        if (j < line.len and text.isWordByte(line[j])) continue;
        while (j < line.len) {
            const n = text.whitespaceLenAt(line, j);
            if (n == 0) break;
            j += n;
        }
        if (j < line.len and line[j] == '=') return pos;
    }
    return null;
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (!isTsPath(ctx.file_path)) return;
    if (std.mem.indexOf(u8, ctx.content, "exports") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const lines = try text.splitLines(a, masked);

    for (lines, 0..) |line, i| {
        if (findExportsEqual(line)) |pos| {
            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = @intCast(text.utf16Index(line, pos) + 1),
                .rule_id = rule_id,
                .message = "Use ESM `export default` instead of `exports =`",
                .severity = .@"error",
                .help = null,
            });
        }
    }
}

test "no-ts-export-equal flags code exports = and ignores strings, comments, and js" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\// exports = comment
        \\const note = 'exports = string'
        \\exports = module.exports = {}
        \\export default {}
        \\
    ;
    const ctx_ts: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues_ts: std.ArrayList(types.Issue) = .empty;
    try check(&ctx_ts, &issues_ts);
    try std.testing.expectEqual(@as(usize, 1), issues_ts.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues_ts.items[0].line);
    try std.testing.expectEqual(@as(u32, 1), issues_ts.items[0].column);

    const ctx_js: types.RuleContext = .{ .file_path = "a.js", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues_js: std.ArrayList(types.Issue) = .empty;
    try check(&ctx_js, &issues_js);
    try std.testing.expectEqual(@as(usize, 0), issues_js.items.len);
}
