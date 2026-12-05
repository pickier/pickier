//! `style/padded-blocks` - port of packages/pickier/src/rules/style/padded-blocks.ts
//!
//! Disallows empty lines immediately after `{` or immediately before `}`.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");

const rule_id = "style/padded-blocks";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOfScalar(u8, ctx.content, '{') == null and
        std.mem.indexOfScalar(u8, ctx.content, '}') == null) return;

    const a = ctx.allocator;
    const lines = try text.splitLines(a, ctx.content);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOfScalar(u8, line, '{') == null and
            std.mem.indexOfScalar(u8, line, '}') == null) continue;

        const trimmed = text.trim(line);
        if (trimmed.len == 0) continue;

        if (trimmed[trimmed.len - 1] == '{' and i + 1 < lines.len) {
            if (text.trim(lines[i + 1]).len == 0) {
                try out.append(a, .{
                    .line = @intCast(i + 2),
                    .column = 1,
                    .rule_id = rule_id,
                    .message = "Unexpected empty line after opening brace",
                    .severity = .warning,
                });
            }
        }

        if (std.mem.eql(u8, trimmed, "}") and i > 0) {
            if (text.trim(lines[i - 1]).len == 0) {
                try out.append(a, .{
                    .line = @intCast(i),
                    .column = 1,
                    .rule_id = rule_id,
                    .message = "Unexpected empty line before closing brace",
                    .severity = .warning,
                });
            }
        }
    }
}

test "padded-blocks detects leading and trailing empty lines" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src = "function f() {\n\n  return 1\n\n}\n";
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 2), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 4), issues.items[1].line);
}
