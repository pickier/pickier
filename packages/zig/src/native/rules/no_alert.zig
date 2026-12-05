//! `eslint/no-alert` & `quality/no-alert` - port of packages/pickier/src/rules/quality/no-alert.ts
//!
//! Disallows `alert()`, `confirm()`, and `prompt()`.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "eslint/no-alert";

const Target = struct { name: []const u8, msg: []const u8 };
const targets = [_]Target{
    .{ .name = "alert", .msg = "Unexpected alert" },
    .{ .name = "confirm", .msg = "Unexpected confirm" },
    .{ .name = "prompt", .msg = "Unexpected prompt" },
};

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOf(u8, ctx.content, "alert") == null and
        std.mem.indexOf(u8, ctx.content, "confirm") == null and
        std.mem.indexOf(u8, ctx.content, "prompt") == null)
    {
        return;
    }

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const lines = try text.splitLines(a, masked);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOf(u8, line, "alert") == null and
            std.mem.indexOf(u8, line, "confirm") == null and
            std.mem.indexOf(u8, line, "prompt") == null)
        {
            continue;
        }

        var p: usize = 0;
        while (p < line.len) {
            if (p > 0 and text.isWordByte(line[p - 1])) {
                p += 1;
                continue;
            }
            var matched = false;
            for (targets) |t| {
                if (!std.mem.startsWith(u8, line[p..], t.name)) continue;
                var j = p + t.name.len;
                if (j < line.len and text.isWordByte(line[j])) continue;
                while (j < line.len) {
                    const n = text.whitespaceLenAt(line, j);
                    if (n == 0) break;
                    j += n;
                }
                if (j < line.len and line[j] == '(') {
                    try out.append(a, .{
                        .line = @intCast(i + 1),
                        .column = @intCast(text.utf16Index(line, p) + 1),
                        .rule_id = rule_id,
                        .message = t.msg,
                        .severity = .warning,
                        .help = null,
                    });
                    p = j + 1;
                    matched = true;
                    break;
                }
            }
            if (!matched) p += 1;
        }
    }
}

test "no-alert flags alert/confirm/prompt calls in code only" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\/* alert(1) */
        \\const s = 'confirm(2)'
        \\alert('hi')
        \\prompt ('name')
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
    try std.testing.expectEqualStrings("Unexpected alert", issues.items[0].message);
    try std.testing.expectEqual(@as(u32, 4), issues.items[1].line);
    try std.testing.expectEqualStrings("Unexpected prompt", issues.items[1].message);
}
