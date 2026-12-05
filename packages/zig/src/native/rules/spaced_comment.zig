//! `style/spaced-comment` - port of packages/pickier/src/rules/style/spaced-comment.ts
//!
//! Requires a space or tab after `//` and `/*` comment openers (allowing `///`,
//! `//!`, `/**`, `/*!`, and URLs like `http://` / `https://`).

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");

const rule_id = "style/spaced-comment";

fn evenQuotesBefore(s: []const u8) bool {
    var singles: usize = 0;
    var doubles: usize = 0;
    var backticks: usize = 0;
    for (s) |c| {
        switch (c) {
            '\'' => singles += 1,
            '"' => doubles += 1,
            '`' => backticks += 1,
            else => {},
        }
    }
    return (singles & 1) == 0 and (doubles & 1) == 0 and (backticks & 1) == 0;
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    const has_line = std.mem.indexOf(u8, ctx.content, "//") != null;
    const has_block = std.mem.indexOf(u8, ctx.content, "/*") != null;
    if (!has_line and !has_block) return;

    const a = ctx.allocator;
    const lines = try text.splitLines(a, ctx.content);

    for (lines, 0..) |line, i| {
        if (has_line) {
            if (std.mem.indexOf(u8, line, "//")) |idx| {
                const before = line[0..idx];
                if (evenQuotesBefore(before) and !std.mem.endsWith(u8, before, "http:") and !std.mem.endsWith(u8, before, "https:")) {
                    const after = line[idx + 2 ..];
                    if (after.len > 0 and after[0] != ' ' and after[0] != '\t' and after[0] != '/' and after[0] != '!') {
                        try out.append(a, .{
                            .line = @intCast(i + 1),
                            .column = @intCast(text.utf16Index(line, idx) + 3),
                            .rule_id = rule_id,
                            .message = "Missing space after '//'",
                            .severity = .warning,
                            .help = "Add a space after // in comments.",
                        });
                    }
                }
            }
        }

        if (has_block) {
            if (std.mem.indexOf(u8, line, "/*")) |idx| {
                const after = line[idx + 2 ..];
                if (after.len > 0 and after[0] != '*' and after[0] != '!') {
                    const before = line[0..idx];
                    if (evenQuotesBefore(before) and after[0] != ' ' and after[0] != '\t' and after[0] != '\n') {
                        try out.append(a, .{
                            .line = @intCast(i + 1),
                            .column = @intCast(text.utf16Index(line, idx) + 3),
                            .rule_id = rule_id,
                            .message = "Missing space after '/*'",
                            .severity = .warning,
                            .help = "Add a space after /* in comments.",
                        });
                    }
                }
            }
        }
    }
}

test "spaced-comment matches TypeScript rule behavior" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src = "//bad\n/// ref\n//! ok\nconst u = 'https://example.com'\n/*bad*/\n/** ok */\n";
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 1), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].column);
    try std.testing.expectEqual(@as(u32, 5), issues.items[1].line);
    try std.testing.expectEqual(@as(u32, 3), issues.items[1].column);
}
