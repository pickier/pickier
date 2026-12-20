//! `regexp/no-unused-capturing-group` - port of packages/pickier/src/rules/regexp/no-unused-capturing-group.ts
//!
//! A character scan that skips comments and string literals and reads a `/`
//! as a regex literal by the character (or keyword) before it. A literal
//! with capturing groups and no backreference is reported at its first
//! capturing `(` unless the rule's context heuristics say the captures are
//! used: `.exec` on the literal, an argument to `.match`/`.replace`/...,
//! or a `const`/`let`/`var` whose later uses go through such methods.

const std = @import("std");
const types = @import("../types.zig");
const text = @import("../text.zig");
const lexer = @import("../lexer.zig");
const re = @import("re_text.zig");

const rule_id = "regexp/no-unused-capturing-group";
const message = "Unused capturing group in regular expression; use non-capturing group (?:...) instead";

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    const s = ctx.content;
    if (std.mem.indexOfScalar(u8, s, '(') == null or std.mem.indexOfScalar(u8, s, '/') == null) return;
    const lexed = try lexer.lexSource(ctx.allocator, s);
    var lines: re.Lines = .{ .content = s };
    var usages = std.StringHashMap(Usage).init(ctx.allocator);

    for (lexed.regions) |region| {
        if (region.kind != .regex) continue;
        const idx = region.start - 1;
        const pattern = s[region.start..region.end];
        const first_cap = firstCapture(pattern) orelse continue;
        var flag_end = region.end + 1;
        while (flag_end < s.len and isFlag(s[flag_end])) flag_end += 1;
        lines.advance(idx);
        if (!try capturesUsed(s, idx, flag_end, lines.line_start, &usages)) {
            const p = lines.at(region.start + first_cap);
            try out.append(ctx.allocator, .{ .line = p.line, .column = p.column, .rule_id = rule_id, .message = message, .severity = .@"error" });
        }
    }
}

fn isFlag(c: u8) bool {
    return switch (c) {
        'd', 'g', 'i', 'm', 's', 'u', 'v', 'y' => true,
        else => false,
    };
}

/// The offset of the first capturing `(` in `pattern`, or null when there is
/// none or the pattern has a numeric or named backreference (`\1`-`\9` or `\k<name>`).
fn firstCapture(pattern: []const u8) ?usize {
    var k: usize = 0;
    while (std.mem.indexOfScalarPos(u8, pattern, k, '\\')) |b| : (k = b + 1) {
        if (b + 1 < pattern.len and pattern[b + 1] >= '1' and pattern[b + 1] <= '9') return null;
        if (b + 2 < pattern.len and pattern[b + 1] == 'k' and pattern[b + 2] == '<') {
            var e = b + 3;
            while (e < pattern.len and pattern[e] != '>' and !text.isAsciiSpace(pattern[e])) e += 1;
            if (e > b + 3 and e < pattern.len and pattern[e] == '>') return null;
        }
    }
    var in_class = false;
    var j: usize = 0;
    while (j < pattern.len) : (j += 1) {
        const c = pattern[j];
        if (c == '\\') {
            j += 1;
            continue;
        }
        if (c == '[' and !in_class) {
            in_class = true;
            continue;
        }
        if (c == ']' and in_class) {
            in_class = false;
            continue;
        }
        if (in_class) continue;
        if (c == '(') {
            const rest = pattern[j + 1 ..];
            const non_capturing = std.mem.startsWith(u8, rest, "?:") or std.mem.startsWith(u8, rest, "?=") or
                std.mem.startsWith(u8, rest, "?!") or std.mem.startsWith(u8, rest, "?<=") or std.mem.startsWith(u8, rest, "?<!");
            if (!non_capturing) return j;
        }
    }
    return null;
}

/// `areCapturesUsed`: whether the captures of the literal at `start..end`
/// (end past the flags, on the line from `line_start`) look used; true
/// when unsure.
fn capturesUsed(s: []const u8, start: usize, end: usize, line_start: usize, usages: *std.StringHashMap(Usage)) !bool {
    // A method called on the literal: `/re/.test(` or `/re/.exec(`
    var after = end;
    while (after < s.len and (s[after] == ' ' or s[after] == '\t')) after += 1;
    if (after < s.len and s[after] == '.') {
        // `content.slice(afterIdx + 1, afterIdx + 20)`
        const rest = s[after + 1 .. re.unitsAfter(s, after + 1, 19)];
        if (isCall(rest, "test")) return false;
        if (isCall(rest, "exec")) return true;
    }

    // An argument to a method: `str.match(/re/)`
    var before = start;
    while (before > 0 and (s[before - 1] == ' ' or s[before - 1] == '\t')) before -= 1;
    if (before > 0 and s[before - 1] == '(') {
        var method_end = before - 1;
        while (method_end > 0 and (s[method_end - 1] == ' ' or s[method_end - 1] == '\t')) method_end -= 1;
        // `content.slice(Math.max(0, methodStart - 20), methodStart + 1)`
        if (method_end > 0) {
            const window = s[re.unitsBefore(s, method_end, 21)..method_end];
            const t = text.trimEnd(window);
            for ([_][]const u8{ ".match", ".matchAll", ".exec", ".replace", ".replaceAll", ".split" }) |m| {
                if (std.mem.endsWith(u8, t, m)) return true;
            }
            if (std.mem.endsWith(u8, t, ".search") or std.mem.endsWith(u8, t, ".test")) return false;
        }
    }

    // `const re = /.../`: how the variable is used in `content.slice(end)`
    const name = assignedName(text.trim(s[line_start..start])) orelse return true;
    const gop = try usages.getOrPut(name);
    if (!gop.found_existing) gop.value_ptr.* = Usage.of(s, name);
    const u = gop.value_ptr.*;
    // `\b` holds at the start of the slice even after a word character (a
    // flag letter), where it does not in the whole text
    const cut = end > 0 and text.isIdentByte(s[end - 1]);
    const has_exec = startsFrom(u.exec, end) or (cut and methodCallAt(s, end, name, ".exec"));
    if (has_exec or startsFrom(u.match, end) or startsFrom(u.replace, end)) return true;
    if (startsFrom(u.@"test", end) or (cut and methodCallAt(s, end, name, ".test"))) return false;
    return true;
}

/// Where each of the rule's usage patterns for one variable name last
/// starts in the whole text: the pattern matches in `content.slice(end)`
/// when that is at or past `end`. Computed once per name, so a file full
/// of `const re = /(...)/` is not searched again for each.
const Usage = struct {
    exec: ?usize,
    match: ?usize,
    replace: ?usize,
    @"test": ?usize,

    fn of(s: []const u8, name: []const u8) Usage {
        return .{
            .exec = lastMethodCall(s, name, ".exec"),
            .match = lastCallWith(s, name, true),
            .replace = lastCallWith(s, name, false),
            .@"test" = lastMethodCall(s, name, ".test"),
        };
    }
};

fn startsFrom(last: ?usize, end: usize) bool {
    return if (last) |at| at >= end else false;
}

/// `/^name\s*\(/` against `rest`
fn isCall(rest: []const u8, name: []const u8) bool {
    if (!std.mem.startsWith(u8, rest, name)) return false;
    const j = re.skipSpaces(rest, name.len);
    return j < rest.len and rest[j] == '(';
}

/// The `([$A-Z_][\w$]*)` of `/(?:const|let|var)\s+([$A-Z_][\w$]*)(?:\s*:\s*[^=]+)?\s*=\s*$/i`.
fn assignedName(t: []const u8) ?[]const u8 {
    if (t.len == 0 or t[t.len - 1] != '=') return null;
    var head = text.trimEnd(t[0 .. t.len - 1]);
    // Strip optional TS type annotation `: Type` before `=`
    if (std.mem.indexOfScalar(u8, head, ':')) |colon| {
        const before_colon = text.trimEnd(head[0..colon]);
        if (before_colon.len > 0) head = before_colon;
    }
    var w = head.len;
    while (w > 0 and text.isIdentByte(head[w - 1])) w -= 1;
    if (w == head.len) return null;
    const name = head[w..];
    if (name[0] >= '0' and name[0] <= '9') return null;
    const keyword_part = text.trimEnd(head[0..w]);
    if (keyword_part.len == w) return null;
    for ([_][]const u8{ "const", "let", "var" }) |kw| {
        if (std.mem.endsWith(u8, keyword_part, kw)) return name;
    }
    return null;
}

/// The last start of `(?<![$\w])${name}${method}\s*\(` in `s`.
fn lastMethodCall(s: []const u8, name: []const u8, method: []const u8) ?usize {
    var last: ?usize = null;
    var from: usize = 0;
    while (std.mem.indexOfPos(u8, s, from, name)) |at| : (from = at + 1) {
        if (at > 0 and text.isIdentByte(s[at - 1])) continue;
        if (methodCallAt(s, at, name, method)) last = at;
    }
    return last;
}

/// `${name}${method}\s*\(` at `at`.
fn methodCallAt(s: []const u8, at: usize, name: []const u8, method: []const u8) bool {
    if (!std.mem.startsWith(u8, s[at..], name)) return false;
    const m = at + name.len;
    if (!std.mem.startsWith(u8, s[m..], method)) return false;
    const j = re.skipSpaces(s, m + method.len);
    return j < s.len and s[j] == '(';
}

/// The last start in `s` of `/\.match(?:All)?\s*\(\s*name\s*\)/` (with
/// `closed`) or `/\.replace(?:All)?\s*\(\s*name(?![$\w])/` (without).
fn lastCallWith(s: []const u8, name: []const u8, closed: bool) ?usize {
    const method = if (closed) ".match" else ".replace";
    var last: ?usize = null;
    var from: usize = 0;
    while (std.mem.indexOfPos(u8, s, from, method)) |at| : (from = at + 1) {
        var j = at + method.len;
        if (std.mem.startsWith(u8, s[j..], "All")) j += 3;
        j = re.skipSpaces(s, j);
        if (j >= s.len or s[j] != '(') continue;
        j = re.skipSpaces(s, j + 1);
        if (!std.mem.startsWith(u8, s[j..], name)) continue;
        if (closed) {
            j = re.skipSpaces(s, j + name.len);
            if (j >= s.len or s[j] != ')') continue;
        } else {
            const after = j + name.len;
            if (after < s.len and text.isIdentByte(s[after])) continue;
        }
        last = at;
    }
    return last;
}
