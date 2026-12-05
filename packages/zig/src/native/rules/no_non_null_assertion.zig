//! `ts/no-non-null-assertion` - port of packages/pickier/src/rules/ts/modern-ts-rules.ts
//!
//! Disallows postfix non-null assertions (`!`).

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");

const rule_id = "ts/no-non-null-assertion";

fn isTsExt(file_path: []const u8) bool {
    const dot = std.mem.lastIndexOfScalar(u8, file_path, '.') orelse return false;
    const ext = file_path[dot + 1 ..];
    return std.ascii.eqlIgnoreCase(ext, "ts") or
        std.ascii.eqlIgnoreCase(ext, "tsx") or
        std.ascii.eqlIgnoreCase(ext, "mts") or
        std.ascii.eqlIgnoreCase(ext, "cts");
}

fn isUnaryPrefixKeyword(word: []const u8) bool {
    const keywords = [_][]const u8{
        "return", "throw", "typeof", "void",   "delete",
        "in",     "of",    "yield",  "await",  "case",
        "else",   "do",    "new",    "export", "default",
    };
    for (keywords) |kw| {
        if (std.mem.eql(u8, word, kw)) return true;
    }
    return false;
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (!isTsExt(ctx.file_path)) return;
    if (std.mem.indexOfScalar(u8, ctx.content, '!') == null) return;

    const a = ctx.allocator;
    const masked = try lexer.maskNonCode(a, ctx.content);

    var line: u32 = 1;
    var line_start: usize = 0;

    for (masked, 0..) |ch, i| {
        if (ch == '\n') {
            line += 1;
            line_start = i + 1;
            continue;
        }
        if (ch != '!') continue;

        // Skip !=, !==
        if (i + 1 < masked.len and masked[i + 1] == '=') continue;
        // Skip definite assignment assertion (`prop!: Type`)
        if (i + 1 < masked.len and masked[i + 1] == ':') continue;

        // Look backwards past spaces and tabs for the preceding token char
        var prev: isize = @as(isize, @intCast(i)) - 1;
        while (prev >= 0) {
            const pc = masked[@intCast(prev)];
            if (pc == ' ' or pc == '\t') {
                prev -= 1;
            } else {
                break;
            }
        }
        if (prev < 0) continue;

        const prev_idx: usize = @intCast(prev);
        const prev_ch = masked[prev_idx];
        const is_postfix_target = (prev_ch >= 'A' and prev_ch <= 'Z') or
            (prev_ch >= 'a' and prev_ch <= 'z') or
            (prev_ch >= '0' and prev_ch <= '9') or
            prev_ch == '_' or prev_ch == '$' or
            prev_ch == ')' or prev_ch == ']';
        if (!is_postfix_target) continue;

        if ((prev_ch >= 'A' and prev_ch <= 'Z') or (prev_ch >= 'a' and prev_ch <= 'z')) {
            var word_start = prev_idx;
            while (word_start > 0 and (text.isWordByte(masked[word_start - 1]) or masked[word_start - 1] == '$')) {
                word_start -= 1;
            }
            const word = masked[word_start .. prev_idx + 1];
            if (isUnaryPrefixKeyword(word)) continue;
        }

        const col: u32 = @intCast(text.utf16Index(masked[line_start..], i - line_start) + 1);
        try out.append(a, .{
            .line = line,
            .column = col,
            .rule_id = rule_id,
            .message = "Forbidden non-null assertion (`!`)",
            .severity = .warning,
            .help = "Replace `!` with optional chaining (`?.`), a null check, or a nullish coalescing fallback (`??`).",
        });
    }
}

test "no-non-null-assertion flags postfix ! and ignores unary !, !=, and definite assignment" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};
    const src =
        \\class A { prop!: string }
        \\const a = x!.foo
        \\const b = arr[0]!
        \\const c = !flag
        \\const d = a !== b
        \\function f() { return !ok }
        \\
    ;
    const ctx: types.RuleContext = .{ .file_path = "a.ts", .content = src, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&ctx, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqual(@as(u32, 2), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, 12), issues.items[0].column);
    try std.testing.expectEqual(@as(u32, 3), issues.items[1].line);
    try std.testing.expectEqual(@as(u32, 17), issues.items[1].column);
}
