//! `regexp/no-useless-lazy` - port of packages/pickier/src/rules/regexp/no-useless-lazy.ts
//!
//! Checks lexed regex literals whose pattern ends in an unescaped lazy
//! quantifier, or in an unescaped lazy quantifier followed by `$`.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");
const re = @import("re_text.zig");

const rule_id = "regexp/no-useless-lazy";

fn isEscaped(pattern: []const u8, idx: usize) bool {
    var backslashes: usize = 0;
    var i = idx;
    while (i > 0 and pattern[i - 1] == '\\') {
        backslashes += 1;
        i -= 1;
    }
    return (backslashes & 1) == 1;
}

fn isQuantifier(c: u8) bool {
    return c == '+' or c == '*' or c == '?';
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    const s = ctx.content;
    if (std.mem.indexOfScalar(u8, s, '?') == null) return;
    const a = ctx.allocator;
    const lexed = try lexer.lexSource(a, s);
    var lines: re.Lines = .{ .content = s };

    for (lexed.regions) |region| {
        if (region.kind != .regex) continue;
        const pattern = s[region.start..region.end];
        const p = pattern.len;

        if (p >= 3 and pattern[p - 1] == '$' and pattern[p - 2] == '?' and !isEscaped(pattern, p - 2) and isQuantifier(pattern[p - 3]) and !isEscaped(pattern, p - 3)) {
            const loc = lines.at(region.start - 1);
            const units = text.utf16Len(pattern);
            try out.append(a, .{
                .line = loc.line,
                .column = @intCast((loc.column - 1) + units - 1),
                .rule_id = rule_id,
                .message = "Lazy quantifier is useless before end-of-string anchor",
                .severity = .@"error",
            });
        }
        if (p >= 2 and pattern[p - 1] == '?' and !isEscaped(pattern, p - 1) and isQuantifier(pattern[p - 2]) and !isEscaped(pattern, p - 2)) {
            const loc = lines.at(region.start - 1);
            const units = text.utf16Len(pattern);
            try out.append(a, .{
                .line = loc.line,
                .column = @intCast((loc.column - 1) + units - 1),
                .rule_id = rule_id,
                .message = "Lazy quantifier is useless at the end of the pattern",
                .severity = .@"error",
            });
        }
    }
}
