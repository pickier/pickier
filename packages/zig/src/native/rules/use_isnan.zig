//! `eslint/use-isnan` & `general/use-isnan` - port of packages/pickier/src/rules/general/use-isnan.ts
//!
//! Requires `isNaN()` when checking for `NaN`.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "eslint/use-isnan";

fn isExprChar(c: u8) bool {
    return text.isWordByte(c) or c == '.' or c == '[' or c == ']';
}

fn skipWs(s: []const u8, start: usize) usize {
    var i = start;
    while (i < s.len) {
        const n = text.whitespaceLenAt(s, i);
        if (n == 0) break;
        i += n;
    }
    return i;
}

fn matchEqOp(s: []const u8, start: usize) usize {
    if (std.mem.startsWith(u8, s[start..], "===") or std.mem.startsWith(u8, s[start..], "!==")) return 3;
    if (std.mem.startsWith(u8, s[start..], "==") or std.mem.startsWith(u8, s[start..], "!=")) return 2;
    return 0;
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (std.mem.indexOf(u8, ctx.content, "NaN") == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);
    const lines = try text.splitLines(a, masked);

    for (lines, 0..) |line, i| {
        if (std.mem.indexOf(u8, line, "NaN") == null) continue;

        var p: usize = 0;
        while (p < line.len) {
            const at_boundary = if (p == 0)
                text.isWordByte(line[0])
            else
                text.isWordByte(line[p]) != text.isWordByte(line[p - 1]);

            if (!at_boundary) {
                p += 1;
                continue;
            }

            // Branch 1: \b([\w.[\]]+)\s*(===|!==|==|!=)\s*NaN\b
            if (isExprChar(line[p])) {
                var expr_end = p + 1;
                while (expr_end < line.len and isExprChar(line[expr_end])) : (expr_end += 1) {}
                const op_start = skipWs(line, expr_end);
                const op_len = matchEqOp(line, op_start);
                if (op_len > 0) {
                    const nan_start = skipWs(line, op_start + op_len);
                    if (std.mem.startsWith(u8, line[nan_start..], "NaN")) {
                        const nan_end = nan_start + 3;
                        if (nan_end == line.len or !text.isWordByte(line[nan_end])) {
                            try out.append(a, .{
                                .line = @intCast(i + 1),
                                .column = @intCast(text.utf16Index(line, p) + 1),
                                .rule_id = rule_id,
                                .message = "Use isNaN() to compare with NaN",
                                .severity = .@"error",
                                .help = null,
                            });
                            p = nan_end;
                            continue;
                        }
                    }
                }
            }

            // Branch 2: \bNaN\s*(===|!==|==|!=)\s*([\w.[\]]+)
            if (std.mem.startsWith(u8, line[p..], "NaN")) {
                const op_start = skipWs(line, p + 3);
                const op_len = matchEqOp(line, op_start);
                if (op_len > 0) {
                    const rhs_start = skipWs(line, op_start + op_len);
                    if (rhs_start < line.len and isExprChar(line[rhs_start])) {
                        var rhs_end = rhs_start + 1;
                        while (rhs_end < line.len and isExprChar(line[rhs_end])) : (rhs_end += 1) {}
                        try out.append(a, .{
                            .line = @intCast(i + 1),
                            .column = @intCast(text.utf16Index(line, p) + 1),
                            .rule_id = rule_id,
                            .message = "Use isNaN() to compare with NaN",
                            .severity = .@"error",
                            .help = null,
                        });
                        p = rhs_end;
                        continue;
                    }
                }
            }

            p += 1;
        }
    }
}

test "use-isnan flags NaN comparisons in code and ignores strings and comments" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\// x === NaN
        \\const s = 'NaN != y'
        \\if (a === NaN || NaN !== b[0]) {}
        \\if (Number.isNaN(a)) {}
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 3), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 5), issues.items[0].column);
    try std.testing.expectEqual(@as(u32, 3), issues.items[1].line);
    try std.testing.expectEqual(@as(u32, 18), issues.items[1].column);
}
