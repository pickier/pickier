//! `style/brace-style` - port of packages/pickier/src/rules/style/brace-style.ts
//!
//! Line-based 1tbs check: a `}` followed on the same line by `else`, `catch`
//! or `finally`, and a `{` alone on a line after a line that could have
//! carried it.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const js = @import("../nuv_js.zig");

const rule_id = "style/brace-style";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    const has_open = std.mem.indexOfScalar(u8, ctx.content, '{') != null;
    const has_close_kw = std.mem.indexOfScalar(u8, ctx.content, '}') != null and
        (js.containsBytes(ctx.content, "else") or js.containsBytes(ctx.content, "catch") or js.containsBytes(ctx.content, "finally"));
    if (!has_open and !has_close_kw) return;
    const a = ctx.allocator;
    const lines = try text.splitLines(a, ctx.content);

    for (lines, 0..) |line, i| {
        const line_has_open = has_open and std.mem.indexOfScalar(u8, line, '{') != null;
        const line_has_close = has_close_kw and std.mem.indexOfScalar(u8, line, '}') != null;
        if (!line_has_open and !line_has_close) continue;

        const trimmed = text.trim(line);

        // Skip comment lines
        if (std.mem.startsWith(u8, trimmed, "//") or std.mem.startsWith(u8, trimmed, "/*")) continue;

        // `/\}\s+(?:else|catch|finally)\b/`
        if (line_has_close and closingBraceWithNext(trimmed)) {
            const brace = std.mem.indexOfScalar(u8, trimmed, '}').?;
            try out.append(a, .{
                .line = @intCast(i + 1),
                .column = @intCast(text.utf16Index(trimmed, brace) + 1),
                .rule_id = rule_id,
                .message = "Closing curly brace appears on the same line as the subsequent block",
                .severity = .@"error",
            });
        }

        // An opening brace alone on its line
        if (line_has_open and std.mem.eql(u8, trimmed, "{") and i > 0) {
            const prev = text.trim(lines[i - 1]);
            if (isBlockHeaderLine(prev)) {
                try out.append(a, .{
                    .line = @intCast(i + 1),
                    .column = 1,
                    .rule_id = rule_id,
                    .message = "Opening curly brace should be on the same line",
                    .severity = .@"error",
                });
            }
        }
    }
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

fn matchWordPrefix(s: []const u8, kw: []const u8) bool {
    return std.mem.startsWith(u8, s, kw) and (s.len == kw.len or !text.isWordByte(s[kw.len]));
}

fn stripLeadingWord(s: []const u8, kw: []const u8) ?[]const u8 {
    if (!std.mem.startsWith(u8, s, kw)) return null;
    const after = skipWs(s, kw.len);
    if (after == kw.len) return null;
    return s[after..];
}

fn isBlockHeaderLine(prev: []const u8) bool {
    if (prev.len == 0 or std.mem.startsWith(u8, prev, "//") or std.mem.startsWith(u8, prev, "/*") or std.mem.endsWith(u8, prev, "*/"))
        return false;
    const last = prev[prev.len - 1];
    if (last == '{' or last == ',' or last == '(' or last == '=' or last == ':' or last == '[' or last == ';')
        return false;
    if (std.mem.endsWith(u8, prev, "=>")) return true;
    for ([_][]const u8{ "else", "try", "finally", "do", "catch", "static" }) |kw| {
        if (std.mem.endsWith(u8, prev, kw)) {
            if (prev.len == kw.len or !text.isWordByte(prev[prev.len - kw.len - 1]))
                return true;
        }
    }
    var cur = prev;
    if (stripLeadingWord(cur, "export")) |r| cur = r;
    if (stripLeadingWord(cur, "default")) |r| cur = r;
    if (stripLeadingWord(cur, "declare")) |r| cur = r;
    if (stripLeadingWord(cur, "abstract")) |r| cur = r;
    if (stripLeadingWord(cur, "async")) |r| cur = r;
    for ([_][]const u8{ "function", "class", "interface", "namespace", "module", "enum", "if", "else", "for", "while", "switch", "catch", "with" }) |kw| {
        if (matchWordPrefix(cur, kw)) return true;
    }
    // Method modifiers: (public|private|protected|static|readonly|override|async|get|set)+ ident (<...>)? (
    var mod = prev;
    var had_mod = false;
    while (true) {
        var matched = false;
        for ([_][]const u8{ "public", "private", "protected", "static", "readonly", "override", "async", "get", "set" }) |m| {
            if (stripLeadingWord(mod, m)) |r| {
                mod = r;
                had_mod = true;
                matched = true;
                break;
            }
        }
        if (!matched) break;
    }
    if (had_mod and mod.len > 0 and (std.ascii.isAlphabetic(mod[0]) or mod[0] == '_' or mod[0] == '$')) {
        var k: usize = 1;
        while (k < mod.len and text.isIdentByte(mod[k])) k += 1;
        k = skipWs(mod, k);
        if (k < mod.len and mod[k] == '<') {
            if (std.mem.indexOfScalarPos(u8, mod, k + 1, '>')) |gt| {
                k = skipWs(mod, gt + 1);
            } else return false;
        }
        if (k < mod.len and mod[k] == '(') return true;
    }
    return false;
}

/// `/\}\s+(?:else|catch|finally)\b/.test(s)`
fn closingBraceWithNext(s: []const u8) bool {
    var from: usize = 0;
    while (std.mem.indexOfScalarPos(u8, s, from, '}')) |brace| {
        var j = brace + 1;
        while (j < s.len) {
            const len = text.whitespaceLenAt(s, j);
            if (len == 0) break;
            j += len;
        }
        if (j > brace + 1) {
            const rest = s[j..];
            for ([_][]const u8{ "else", "catch", "finally" }) |kw| {
                if (std.mem.startsWith(u8, rest, kw) and (rest.len == kw.len or !text.isWordByte(rest[kw.len])))
                    return true;
            }
        }
        from = j;
    }
    return false;
}
