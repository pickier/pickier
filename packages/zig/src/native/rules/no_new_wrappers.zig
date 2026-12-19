//! `eslint/no-new-wrappers` & `quality/no-new-wrappers` - port of packages/pickier/src/rules/quality/no-new-wrappers.ts
//!
//! Disallows `new String()`, `new Number()`, and `new Boolean()`.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "eslint/no-new-wrappers";

const Wrapper = struct { name: []const u8, msg: []const u8 };
const wrappers = [_]Wrapper{
    .{ .name = "String", .msg = "Do not use String as a constructor" },
    .{ .name = "Number", .msg = "Do not use Number as a constructor" },
    .{ .name = "Boolean", .msg = "Do not use Boolean as a constructor" },
};

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOf(u8, ctx.content, "new") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const lines = try text.splitLines(a, masked);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOf(u8, line, "new") == null) continue;

        var from: usize = 0;
        while (std.mem.indexOfPos(u8, line, from, "new")) |pos| {
            from = pos + 3;
            if (pos > 0 and text.isWordByte(line[pos - 1])) continue;

            var j = pos + 3;
            if (j >= line.len) continue;
            const ws1 = text.whitespaceLenAt(line, j);
            if (ws1 == 0) continue;
            while (j < line.len) {
                const n = text.whitespaceLenAt(line, j);
                if (n == 0) break;
                j += n;
            }

            var matched_msg: ?[]const u8 = null;
            for (wrappers) |w| {
                if (std.mem.startsWith(u8, line[j..], w.name)) {
                    const after_name = j + w.name.len;
                    if (after_name < line.len and text.isWordByte(line[after_name])) continue;
                    var k = after_name;
                    while (k < line.len) {
                        const n = text.whitespaceLenAt(line, k);
                        if (n == 0) break;
                        k += n;
                    }
                    if (k < line.len and line[k] == '(') {
                        matched_msg = w.msg;
                        from = k + 1;
                        break;
                    }
                }
            }

            if (matched_msg) |msg| {
                try out.append(a, .{
                    .line = @intCast(i + 1),
                    .column = @intCast(text.utf16Index(line, pos) + 1),
                    .rule_id = rule_id,
                    .message = msg,
                    .severity = .@"error",
                    .help = null,
                });
            }
        }
    }
}

test "no-new-wrappers flags new String/Number/Boolean in code only" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\/* new String('ignored') */
        \\const msg = 'new Number(1)'
        \\const a = new String('x')
        \\const b = new Boolean(true)
        \\const c = String('ok')
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
    try std.testing.expectEqualStrings("Do not use String as a constructor", issues.items[0].message);
    try std.testing.expectEqual(@as(u32, 4), issues.items[1].line);
}

test "no-new-wrappers handles trailing new at EOL without OOB" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = "const x = new\nString('a')\n", .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 0), issues.items.len);
}
