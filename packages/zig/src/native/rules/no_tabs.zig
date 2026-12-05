//! `style/no-tabs` - port of packages/pickier/src/rules/style/no-tabs.ts
//!
//! Disallows tab characters when using spaces for indentation.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");

const rule_id = "style/no-tabs";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (ctx.settings.indent_style == .tabs) return;
    if (std.mem.indexOfScalar(u8, ctx.content, '\t') == null) return;

    const a = ctx.allocator;
    const lines = try text.splitLines(a, ctx.content);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOfScalar(u8, line, '\t')) |tab_idx| {
            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = @intCast(text.utf16Index(line, tab_idx) + 1),
                .rule_id = rule_id,
                .message = "Unexpected tab character",
                .severity = .warning,
                .help = "Use spaces for indentation instead of tabs.",
            });
        }
    }
}

test "no-tabs flags tabs when indent style is spaces and ignores when tabs" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();

    const spaces_settings: types.Settings = .{ .indent_style = .spaces };
    const src = "const a = 1\n\tconst b = 2\nconst c = \t3\n";
    const ctx1: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &spaces_settings, .allocator = arena.allocator() };
    var issues1: std.ArrayList(types.Issue) = .empty;
    try check(&ctx1, &issues1);
    try std.testing.expectEqual(@as(usize, 2), issues1.items.len);
    try std.testing.expectEqual(@as(u32, 2), issues1.items[0].line);
    try std.testing.expectEqual(@as(u32, 1), issues1.items[0].column);
    try std.testing.expectEqual(@as(u32, 3), issues1.items[1].line);
    try std.testing.expectEqual(@as(u32, 11), issues1.items[1].column);

    const tabs_settings: types.Settings = .{ .indent_style = .tabs };
    const ctx2: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &tabs_settings, .allocator = arena.allocator() };
    var issues2: std.ArrayList(types.Issue) = .empty;
    try check(&ctx2, &issues2);
    try std.testing.expectEqual(@as(usize, 0), issues2.items.len);
}
