//! `style/no-mixed-spaces-and-tabs` - port of packages/pickier/src/rules/style/no-mixed-spaces-and-tabs.ts
//!
//! Disallows leading indentation mixing both space and tab characters.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");

const rule_id = "style/no-mixed-spaces-and-tabs";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOfScalar(u8, ctx.content, '\t') == null) return;
    if (std.mem.indexOfScalar(u8, ctx.content, ' ') == null) return;

    const a = ctx.allocator;
    const lines = try text.splitLines(a, ctx.content);

    for (lines, 0..) |line, i| {
        if (line.len == 0) continue;
        // Fast check: leading char must be whitespace
        if (line[0] < 0x80 and !text.isAsciiSpace(line[0])) continue;

        var ws_end: usize = 0;
        var has_tabs = false;
        var has_spaces = false;
        while (ws_end < line.len) {
            const n = text.whitespaceLenAt(line, ws_end);
            if (n == 0) break;
            if (line[ws_end] == '\t') has_tabs = true else if (line[ws_end] == ' ') has_spaces = true;
            ws_end += n;
        }
        if (has_tabs and has_spaces) {
            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = 1,
                .rule_id = rule_id,
                .message = "Mixed spaces and tabs in indentation",
                .severity = .warning,
                .help = "Use either spaces or tabs for indentation, not both.",
            });
        }
    }
}

test "no-mixed-spaces-and-tabs flags mixed leading whitespace only" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src = "  const a = 1\n\tconst b = 2\n\t  const c = 3\n";
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 1), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
}
