//! `general/no-irregular-whitespace` - port of packages/pickier/src/rules/general/no-irregular-whitespace.ts
//!
//! Disallows irregular Unicode whitespace characters.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");

const rule_id = "no-irregular-whitespace";

fn hasNonAscii(s: []const u8) bool {
    for (s) |b| {
        if (b >= 0x80) return true;
    }
    return false;
}

fn irregularMessage(cp: u21) ?[]const u8 {
    return switch (cp) {
        0x00A0 => "Irregular whitespace detected: NO-BREAK SPACE (U+00A0)",
        0x1680 => "Irregular whitespace detected: OGHAM SPACE MARK (U+1680)",
        0x180E => "Irregular whitespace detected: MONGOLIAN VOWEL SEPARATOR (U+180E)",
        0x2000 => "Irregular whitespace detected: EN QUAD (U+2000)",
        0x2001 => "Irregular whitespace detected: EM QUAD (U+2001)",
        0x2002 => "Irregular whitespace detected: EN SPACE (U+2002)",
        0x2003 => "Irregular whitespace detected: EM SPACE (U+2003)",
        0x2004 => "Irregular whitespace detected: THREE-PER-EM SPACE (U+2004)",
        0x2005 => "Irregular whitespace detected: FOUR-PER-EM SPACE (U+2005)",
        0x2006 => "Irregular whitespace detected: SIX-PER-EM SPACE (U+2006)",
        0x2007 => "Irregular whitespace detected: FIGURE SPACE (U+2007)",
        0x2008 => "Irregular whitespace detected: PUNCTUATION SPACE (U+2008)",
        0x2009 => "Irregular whitespace detected: THIN SPACE (U+2009)",
        0x200A => "Irregular whitespace detected: HAIR SPACE (U+200A)",
        0x2028 => "Irregular whitespace detected: LINE SEPARATOR (U+2028)",
        0x2029 => "Irregular whitespace detected: PARAGRAPH SEPARATOR (U+2029)",
        0x202F => "Irregular whitespace detected: NARROW NO-BREAK SPACE (U+202F)",
        0x205F => "Irregular whitespace detected: MEDIUM MATHEMATICAL SPACE (U+205F)",
        0x3000 => "Irregular whitespace detected: IDEOGRAPHIC SPACE (U+3000)",
        0xFEFF => "Irregular whitespace detected: ZERO WIDTH NO-BREAK SPACE (U+FEFF)",
        else => null,
    };
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    if (!hasNonAscii(ctx.content)) return;

    const a = ctx.allocator;
    const lines = try text.splitLines(a, ctx.content);

    for (lines, 0..) |line, i| {
        if (!hasNonAscii(line)) continue;

        var idx: usize = 0;
        var col: usize = 1;
        while (idx < line.len) {
            const b = line[idx];
            if (b < 0x80) {
                idx += 1;
                col += 1;
                continue;
            }
            const len = std.unicode.utf8ByteSequenceLength(b) catch {
                idx += 1;
                col += 1;
                continue;
            };
            if (idx + len > line.len) {
                idx += 1;
                col += 1;
                continue;
            }
            const cp = std.unicode.utf8Decode(line[idx .. idx + len]) catch {
                idx += 1;
                col += 1;
                continue;
            };
            if (irregularMessage(cp)) |msg| {
                try out.append(a, .{
                    .line = @intCast(i + 1),
                    .column = @intCast(col),
                    .rule_id = rule_id,
                    .message = msg,
                    .severity = .@"error",
                    .help = "Replace irregular whitespace with regular spaces or tabs",
                });
            }
            idx += len;
            col += if (cp > 0xFFFF) 2 else 1;
        }
    }
}

test "no-irregular-whitespace detects NBSP and BOM and skips pure ASCII" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const settings: types.Settings = .{};

    const ascii = "const x = 1\nconst y = 2\n";
    const ctx1: types.RuleContext = .{ .file_path = "a.ts", .content = ascii, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues1: std.ArrayList(types.Issue) = .empty;
    try check(&ctx1, &issues1);
    try std.testing.expectEqual(@as(usize, 0), issues1.items.len);

    const bad = "const x =\u{00A0}1\n\u{FEFF}const y = 2\n";
    const ctx2: types.RuleContext = .{ .file_path = "b.ts", .content = bad, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues2: std.ArrayList(types.Issue) = .empty;
    try check(&ctx2, &issues2);
    try std.testing.expectEqual(@as(usize, 2), issues2.items.len);
    try std.testing.expectEqual(@as(u32, 1), issues2.items[0].line);
    try std.testing.expectEqual(@as(u32, 10), issues2.items[0].column);
    try std.testing.expectEqual(@as(u32, 2), issues2.items[1].line);
    try std.testing.expectEqual(@as(u32, 1), issues2.items[1].column);
}
