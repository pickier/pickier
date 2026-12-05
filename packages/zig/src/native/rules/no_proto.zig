//! `eslint/no-proto` & `quality/no-proto` - port of packages/pickier/src/rules/quality/no-proto.ts
//!
//! Disallows use of the deprecated `__proto__` property.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "eslint/no-proto";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOf(u8, ctx.content, "__proto__") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const lines = try text.splitLines(a, masked);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOf(u8, line, "__proto__") == null) continue;

        var from: usize = 0;
        while (std.mem.indexOfPos(u8, line, from, "__proto__")) |pos| {
            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = @intCast(text.utf16Index(line, pos) + 1),
                .rule_id = rule_id,
                .message = "The '__proto__' property is deprecated",
                .severity = .@"error",
                .help = null,
            });
            from = pos + "__proto__".len;
        }
    }
}

test "no-proto flags __proto__ in code and ignores strings and comments" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\// obj.__proto__
        \\const k = '__proto__'
        \\const p = obj.__proto__
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 1), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 15), issues.items[0].column);
}
