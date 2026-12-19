//! `eslint/no-var` & `quality/no-var` - port of packages/pickier/src/rules/quality/no-var.ts
//!
//! Disallows `var` declarations; requires `let` or `const` instead.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "eslint/no-var";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOf(u8, ctx.content, "var") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const masked_lines = try text.splitLines(a, masked);

    for (masked_lines, 0..) |line, i| {
        if (std.mem.indexOf(u8, line, "var") == null) continue;

        var from: usize = 0;
        while (std.mem.indexOfPos(u8, line, from, "var")) |pos| {
            from = pos + 3;
            if (pos > 0 and text.isWordByte(line[pos - 1])) continue;
            if (pos + 3 >= line.len) continue;
            const ws = text.whitespaceLenAt(line, pos + 3);
            if (ws == 0) continue;

            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = @intCast(text.utf16Index(line, pos) + 1),
                .rule_id = rule_id,
                .message = "Unexpected var, use let or const instead",
                .severity = .@"error",
                .help = null,
            });
            from = pos + 3 + ws;
        }
    }
}

test "no-var flags code var declarations and ignores comments and strings" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\/* var ignored = 1 */
        \\const s = 'var x = 1' // var y = 2
        \\var real = 3
        \\const tvar = 4
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 1), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 1), issues.items[0].column);
}

test "no-var handles trailing var at EOL without OOB" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = "obj.var\n", .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 0), issues.items.len);
}
