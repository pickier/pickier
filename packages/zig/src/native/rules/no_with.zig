//! `eslint/no-with` & `quality/no-with` - port of packages/pickier/src/rules/quality/no-with.ts
//!
//! Disallows `with` statements.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "eslint/no-with";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOf(u8, ctx.content, "with") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const lines = try text.splitLines(a, masked);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOf(u8, line, "with") == null) continue;

        var from: usize = 0;
        while (std.mem.indexOfPos(u8, line, from, "with")) |pos| {
            from = pos + 4;
            if (pos > 0 and text.isWordByte(line[pos - 1])) continue;
            var j = pos + 4;
            if (j < line.len and text.isWordByte(line[j])) continue;
            while (j < line.len) {
                const n = text.whitespaceLenAt(line, j);
                if (n == 0) break;
                j += n;
            }
            if (j < line.len and line[j] == '(') {
                try out.append(a, .{
                    .line = @intCast(i + 1),
                    .column = @intCast(text.utf16Index(line, pos) + 1),
                    .rule_id = rule_id,
                    .message = "Unexpected use of 'with' statement",
                    .severity = .@"error",
                    .help = null,
                });
                from = j + 1;
            }
        }
    }
}

test "no-with flags with statements in code only" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\// with (a) {}
        \\const s = 'with (b) {}'
        \\with (obj) {}
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 1), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 1), issues.items[0].column);
}
