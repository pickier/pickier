//! `eslint/no-caller` & `quality/no-caller` - port of packages/pickier/src/rules/quality/no-caller.ts
//!
//! Disallows use of `arguments.caller` and `arguments.callee`.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "eslint/no-caller";

fn skipWs(s: []const u8, start: usize) usize {
    var i = start;
    while (i < s.len) {
        const n = text.whitespaceLenAt(s, i);
        if (n == 0) break;
        i += n;
    }
    return i;
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOf(u8, ctx.content, "arguments") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const lines = try text.splitLines(a, masked);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOf(u8, line, "arguments") == null) continue;

        var from: usize = 0;
        while (std.mem.indexOfPos(u8, line, from, "arguments")) |pos| {
            from = pos + "arguments".len;
            if (pos > 0 and text.isWordByte(line[pos - 1])) continue;
            var j = pos + "arguments".len;
            if (j < line.len and text.isWordByte(line[j])) continue;
            j = skipWs(line, j);
            if (j >= line.len or line[j] != '.') continue;
            j = skipWs(line, j + 1);

            const msg: ?[]const u8 = if (std.mem.startsWith(u8, line[j..], "caller") and
                (j + 6 == line.len or !text.isWordByte(line[j + 6])))
                "Avoid arguments.caller"
            else if (std.mem.startsWith(u8, line[j..], "callee") and
                (j + 6 == line.len or !text.isWordByte(line[j + 6])))
                "Avoid arguments.callee"
            else
                null;

            if (msg) |m| {
                try out.append(a, .{
                    .line = @intCast(i + 1),
                    .column = @intCast(text.utf16Index(line, pos) + 1),
                    .rule_id = rule_id,
                    .message = m,
                    .severity = .@"error",
                    .help = null,
                });
                from = j + 6;
            }
        }
    }
}

test "no-caller flags arguments.caller and arguments.callee in code only" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\// arguments.caller
        \\const s = 'arguments.callee'
        \\const f = arguments.callee
        \\const g = arguments . caller
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
    try std.testing.expectEqualStrings("Avoid arguments.callee", issues.items[0].message);
    try std.testing.expectEqual(@as(u32, 4), issues.items[1].line);
    try std.testing.expectEqualStrings("Avoid arguments.caller", issues.items[1].message);
}
