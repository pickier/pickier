//! `ts/no-top-level-await` - port of packages/pickier/src/rules/ts/no-top-level-await.ts
//!
//! `await` at brace depth 0 of the lexer's code-only view, as a whole word
//! and not after `for`. Positions are UTF-16, as in TypeScript.

const std = @import("std");
const types = @import("../types.zig");
const lexer = @import("../lexer.zig");
const js = @import("../nuv_js.zig");

/// The next `{`, `}` or `aw` at or after `from`.
/// Newlines are counted lazily only when an issue is actually reported.
fn nextInteresting(code: []const u16, from: usize) ?usize {
    const lanes = 16;
    const V = @Vector(lanes, u16);
    var i = from;
    while (i + lanes + 1 <= code.len) : (i += lanes) {
        const v: V = code[i..][0..lanes].*;
        const w: V = code[i + 1 ..][0..lanes].*;
        const open: u16 = @bitCast(v == @as(V, @splat('{')));
        const close: u16 = @bitCast(v == @as(V, @splat('}')));
        const a: u16 = @bitCast(v == @as(V, @splat('a')));
        const aw: u16 = a & @as(u16, @bitCast(w == @as(V, @splat('w'))));
        const hit = open | close | aw;
        if (hit != 0) return i + @ctz(hit);
    }
    while (i < code.len) : (i += 1) {
        switch (code[i]) {
            '{', '}' => return i,
            'a' => if (i + 1 < code.len and code[i + 1] == 'w') return i,
            else => {},
        }
    }
    return null;
}

fn isInsideExpressionAsyncArrow(code: []const u16, await_pos: usize) bool {
    var p_depth: usize = 0;
    var b_depth: usize = 0;
    var k = await_pos;
    while (k > 1) {
        k -= 1;
        const ch = code[k];
        if (ch == ';' or ch == '{' or ch == '}') return false;
        if (ch == ')') {
            p_depth += 1;
        } else if (ch == '(') {
            if (p_depth > 0) p_depth -= 1;
        } else if (ch == ']') {
            b_depth += 1;
        } else if (ch == '[') {
            if (b_depth > 0) b_depth -= 1;
        } else if (ch == '>' and code[k - 1] == '=' and p_depth == 0 and b_depth == 0) {
            var h_paren: usize = 0;
            var h_angle: usize = 0;
            var j = k - 1;
            while (j > 0) {
                j -= 1;
                const hc = code[j];
                if (hc == ';' or hc == '{' or hc == '}') return false;
                if (hc == ')') {
                    h_paren += 1;
                } else if (hc == '(') {
                    if (h_paren > 0) h_paren -= 1 else return false;
                } else if (hc == '>') {
                    h_angle += 1;
                } else if (hc == '<') {
                    if (h_angle > 0) h_angle -= 1;
                } else if (h_paren == 0 and h_angle == 0 and hc == 'c' and j >= 4 and
                    code[j - 4] == 'a' and code[j - 3] == 's' and code[j - 2] == 'y' and code[j - 1] == 'n')
                {
                    const before_ok = j - 4 == 0 or !js.isIdent(code[j - 5]);
                    const after_ok = j + 1 >= code.len or !js.isIdent(code[j + 1]);
                    if (before_ok and after_ok) return true;
                }
            }
            return false;
        }
    }
    return false;
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    // `ctx.filePath.split('.').pop()`: the text after the last dot
    const path = ctx.file_path;
    const ext = if (std.mem.lastIndexOfScalar(u8, path, '.')) |dot| path[dot + 1 ..] else path;
    const exts = [_][]const u8{ "ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs" };
    for (exts) |e| {
        if (std.mem.eql(u8, ext, e)) break;
    } else return;

    // Only `await` and braces matter, both ASCII: a file without the word has
    // nothing to report.
    if (!js.containsBytes(ctx.content, "await")) return;

    const text = try js.toUtf16(ctx.allocator, ctx.content);
    const code = try lexer.maskNonCode(ctx.allocator, @as([]const u16, text));

    // Track brace depth via SIMD jumps over `{`, `}`, `aw` only; count newlines
    // incrementally only when a top-level await is actually reported.
    var depth: usize = 0;
    var line: u32 = 1;
    var line_start: usize = 0;
    var counted_to: usize = 0;
    var i: usize = 0;
    while (nextInteresting(code, i)) |at| {
        i = at + 1;
        switch (code[at]) {
            '{' => depth += 1,
            '}' => depth -|= 1,
            else => {
                if (!js.startsWith(code[at..], "await")) continue;
                i = at + 5;
                if (depth != 0) continue;
                const boundary_before = at == 0 or !js.isIdent(code[at - 1]);
                const boundary_after = at + 5 >= code.len or !js.isIdent(code[at + 5]);
                if (boundary_before and boundary_after) {
                    var prev = at;
                    while (prev > 0 and js.isWs(code[prev - 1])) prev -= 1;
                    const is_property = prev > 0 and code[prev - 1] == '.';
                    const is_for_await = prev < at and prev >= 3 and
                        code[prev - 3] == 'f' and code[prev - 2] == 'o' and code[prev - 1] == 'r' and
                        (prev == 3 or !js.isIdent(code[prev - 4]));
                    if (!is_property and !is_for_await and !isInsideExpressionAsyncArrow(code, at)) {
                        var k = counted_to;
                        while (js.indexOfScalarFrom(code[0..at], k, '\n')) |nl| {
                            line += 1;
                            line_start = nl + 1;
                            k = nl + 1;
                        }
                        counted_to = at;
                        try out.append(ctx.allocator, .{
                            .line = line,
                            .column = @intCast(at - line_start + 1),
                            .rule_id = "ts/no-top-level-await",
                            .message = "Do not use top-level await",
                            .severity = .@"error",
                        });
                    }
                }
            },
        }
    }
}
