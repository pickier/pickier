//! `pickier/no-unused-imports` - port of packages/pickier/src/rules/imports/no-unused-imports.ts
//!
//! The local names each `import` statement binds, reported when none of them
//! appears as a whole identifier anywhere outside the import statements, with
//! comments masked. Positions are UTF-16, as in TypeScript.

const std = @import("std");
const types = @import("../types.zig");
const lexer = @import("../lexer.zig");
const js = @import("../nuv_js.zig");

const Str = js.Str;
const Allocator = std.mem.Allocator;

const Binding = struct {
    name: Str,
    /// UTF-16 offset of the binding token start (line/column computed lazily only if unused)
    start: usize,
    type_only: bool,
};

fn lineAndCol(text: Str, offset: usize) struct { line: u32, column: usize } {
    var line: u32 = 1;
    var column: usize = 0;
    for (text[0..offset]) |unit| {
        if (unit == '\n') {
            line += 1;
            column = 0;
        } else column += 1;
    }
    return .{ .line = line, .column = column };
}

pub fn check(ctx: *const types.RuleContext, out: *std.ArrayList(types.Issue)) anyerror!void {
    // Every statement this rule reads starts with `import`
    if (!js.containsBytes(ctx.content, "import")) return;
    const allocator = ctx.allocator;
    const text = try js.toUtf16(allocator, ctx.content);
    const lexed = try lexer.lexSource(allocator, text);
    const declarations = try parseImportDeclarations(allocator, text, lexed);
    const bindings = declarations.bindings;
    if (bindings.items.len == 0) return;

    // `(?<![\w$])name(?![\w$])` matches exactly where a maximal `[\w$]` run
    // equals the name: one zero-copy pass over `text` skipping comments and
    // import declaration spans, stopping as soon as every binding is seen.
    var seen: std.HashMapUnmanaged(Str, bool, js.StrContext, 80) = .empty;
    var lengths: u64 = 0;
    var remaining: usize = 0;
    for (bindings.items) |b| {
        const gop = try seen.getOrPut(allocator, b.name);
        if (!gop.found_existing) {
            gop.value_ptr.* = false;
            remaining += 1;
            lengths |= @as(u64, 1) << @intCast(@min(b.name.len, 63));
        }
    }

    const regions = lexed.regions;
    const spans = declarations.spans.items;
    var r_idx: usize = 0;
    var s_idx: usize = 0;
    var i: usize = 0;
    while (i < text.len and remaining > 0) {
        // Advance cursors past already-passed regions/spans
        while (r_idx < regions.len and (regions[r_idx].kind != .comment or regions[r_idx].end <= i)) r_idx += 1;
        while (s_idx < spans.len and spans[s_idx].end <= i) s_idx += 1;

        if (r_idx < regions.len and regions[r_idx].start <= i) {
            i = regions[r_idx].end;
            continue;
        }
        if (s_idx < spans.len and spans[s_idx].start <= i) {
            i = spans[s_idx].end;
            continue;
        }

        // Next stop: either next comment start, next span start, or EOF
        var limit = text.len;
        if (r_idx < regions.len and regions[r_idx].start < limit) limit = regions[r_idx].start;
        if (s_idx < spans.len and spans[s_idx].start < limit) limit = spans[s_idx].start;

        while (i < limit) {
            if (!js.isIdent(text[i])) {
                i += 1;
                continue;
            }
            const start = i;
            i += 1;
            while (i < limit and js.isIdent(text[i])) i += 1;
            const len = i - start;
            if (lengths & (@as(u64, 1) << @intCast(@min(len, 63))) != 0) {
                if (seen.getPtr(text[start..i])) |v| {
                    if (!v.*) {
                        v.* = true;
                        remaining -= 1;
                        if (remaining == 0) break;
                    }
                }
            }
        }
    }

    if (remaining == 0) return;

    for (bindings.items) |b| {
        if (seen.get(b.name).?) continue;
        const pos = lineAndCol(text, b.start);
        const name = try js.asciiToUtf8(allocator, b.name);
        try out.append(allocator, .{
            .line = pos.line,
            .column = @intCast(pos.column + 1),
            .rule_id = "pickier/no-unused-imports",
            .message = if (b.type_only)
                try std.fmt.allocPrint(allocator, "'{s}' is imported as a type but never used", .{name})
            else
                try std.fmt.allocPrint(allocator, "'{s}' is imported but never used", .{name}),
            .severity = .@"error",
        });
    }
}

const Token = struct {
    kind: enum { word, string, punct },
    start: usize,
    end: usize,
};

const Span = struct { start: usize, end: usize };
const Declarations = struct {
    bindings: std.ArrayList(Binding) = .empty,
    spans: std.ArrayList(Span) = .empty,
};

/// On-demand token cursor over `text` using the shared `lexed` opaque regions.
/// Lets us parse only candidate `import` statements without allocating a token
/// array for the entire file.
const TokenCursor = struct {
    text: Str,
    lexed: lexer.LexResult,
    at: usize,
    region_index: usize,
    template_index: usize,

    fn init(text: Str, lexed: lexer.LexResult, start_at: usize, region_index: usize, template_index: usize) TokenCursor {
        return .{
            .text = text,
            .lexed = lexed,
            .at = start_at,
            .region_index = region_index,
            .template_index = template_index,
        };
    }

    fn next(self: *TokenCursor) ?Token {
        while (self.at < self.text.len) {
            while (self.template_index < self.lexed.templates.len and self.lexed.templates[self.template_index][1] < self.at) self.template_index += 1;
            if (self.template_index < self.lexed.templates.len and self.lexed.templates[self.template_index][0] == self.at) {
                self.at = @min(self.text.len, self.lexed.templates[self.template_index][1] + 1);
                self.template_index += 1;
                continue;
            }
            while (self.region_index < self.lexed.regions.len and self.lexed.regions[self.region_index].end <= self.at) self.region_index += 1;
            if (self.region_index < self.lexed.regions.len) {
                const region = self.lexed.regions[self.region_index];
                const opening = region.start -| (if (region.kind == .comment) @as(usize, 2) else 1);
                if (opening == self.at and region.kind != .template) {
                    const start = self.at;
                    self.at = @min(self.text.len, region.end + @as(usize, if (region.kind == .comment and self.text[start + 1] == '*') 2 else if (region.kind == .comment) 0 else 1));
                    self.region_index += 1;
                    if (region.kind == .string and region.end < self.text.len and self.text[region.end] == self.text[start]) {
                        return .{ .kind = .string, .start = start, .end = self.at };
                    }
                    if (region.kind == .regex) while (self.at < self.text.len and js.isWord(self.text[self.at])) : (self.at += 1) {};
                    continue;
                }
            }
            if (self.text[self.at] <= 0x20 or js.isWs(self.text[self.at])) {
                self.at += 1;
                continue;
            }
            const start = self.at;
            if (importWordPart(self.text[self.at])) {
                self.at += 1;
                while (self.at < self.text.len and importWordPart(self.text[self.at])) self.at += 1;
                return .{ .kind = .word, .start = start, .end = self.at };
            } else {
                self.at += 1;
                return .{ .kind = .punct, .start = start, .end = self.at };
            }
        }
        return null;
    }
};

fn importWordPart(unit: u16) bool {
    if (unit <= 0x20 or js.isWs(unit)) return false;
    return switch (unit) {
        '(', ')', '{', '}', '[', ']', ';', ':', ',', '.', '<', '>', '+', '-', '*', '%', '&', '|', '^', '!', '?', '=', '~', '\'', '"', '`', '/' => false,
        else => true,
    };
}

fn tokIs(text: Str, tok: ?Token, comptime value: []const u8) bool {
    const t = tok orelse return false;
    return js.eql(text[t.start..t.end], value);
}

fn tokKind(tok: ?Token, kind: @FieldType(Token, "kind")) bool {
    const t = tok orelse return false;
    return t.kind == kind;
}

fn recordBinding(allocator: Allocator, text: Str, tok: ?Token, type_only: bool, bindings: *std.ArrayList(Binding)) !void {
    const t = tok orelse return;
    if (t.kind != .word) return;
    const name = text[t.start..t.end];
    if (name.len == 0 or !js.isIdentStart(name[0])) return;
    for (name[1..]) |unit| if (!js.isIdent(unit)) return;
    try bindings.append(allocator, .{ .name = name, .start = t.start, .type_only = type_only });
}

/// True when the token immediately preceding `pos` (ignoring whitespace and comments) is `.`.
fn precededByDot(text: Str, lexed: lexer.LexResult, pos: usize, region_hint: usize) bool {
    var k = pos;
    var r = region_hint;
    while (k > 0) {
        while (k > 0 and (text[k - 1] <= 0x20 or js.isWs(text[k - 1]))) k -= 1;
        if (k == 0) return false;
        // Skip over a comment ending right at `k`
        while (r > 0 and lexed.regions[r - 1].start >= k) r -= 1;
        if (r > 0) {
            const reg = lexed.regions[r - 1];
            if (reg.kind == .comment) {
                const opening = reg.start -| 2;
                const closing = @min(text.len, reg.end + @as(usize, if (opening + 1 < text.len and text[opening + 1] == '*') 2 else 0));
                if (closing == k) {
                    k = opening;
                    r -= 1;
                    continue;
                }
            }
        }
        return text[k - 1] == '.';
    }
    return false;
}

fn parseImportDeclarations(allocator: Allocator, text: Str, lexed: lexer.LexResult) !Declarations {
    var declarations: Declarations = .{};
    var bindings: std.ArrayList(Binding) = .empty;
    var at: usize = 0;
    var r_idx: usize = 0;
    var t_idx: usize = 0;

    while (js.indexOfLit(text, at, "import")) |found| {
        // Advance template/region cursors up to `found`
        while (t_idx < lexed.templates.len and lexed.templates[t_idx][1] < found) t_idx += 1;
        if (t_idx < lexed.templates.len and lexed.templates[t_idx][0] <= found) {
            at = @min(text.len, lexed.templates[t_idx][1] + 1);
            t_idx += 1;
            continue;
        }
        while (r_idx < lexed.regions.len and lexed.regions[r_idx].end <= found) r_idx += 1;
        if (r_idx < lexed.regions.len) {
            const reg = lexed.regions[r_idx];
            const opening = reg.start -| (if (reg.kind == .comment) @as(usize, 2) else 1);
            if (reg.kind != .template and opening <= found) {
                const closing = @min(text.len, reg.end + @as(usize, if (reg.kind == .comment and opening + 1 < text.len and text[opening + 1] == '*') 2 else if (reg.kind == .comment) 0 else 1));
                at = @max(found + 1, closing);
                r_idx += 1;
                continue;
            }
        }

        // Must be a whole `import` word token, not preceded by `.`
        if ((found > 0 and importWordPart(text[found - 1])) or (found + 6 < text.len and importWordPart(text[found + 6]))) {
            at = found + 6;
            continue;
        }
        if (precededByDot(text, lexed, found, r_idx)) {
            at = found + 6;
            continue;
        }

        // Parse the import statement starting right after `import`
        var cur = TokenCursor.init(text, lexed, found + 6, r_idx, t_idx);
        var tok = cur.next();
        var type_only = false;
        bindings.clearRetainingCapacity();

        if (tokIs(text, tok, "type")) {
            var peek_cur = cur;
            const nxt = peek_cur.next();
            if (tokIs(text, nxt, "{") or tokIs(text, nxt, "*") or (tokKind(nxt, .word) and !tokIs(text, nxt, "from"))) {
                type_only = true;
                tok = nxt;
                cur = peek_cur;
            }
        }
        if (!tokKind(tok, .string)) {
            if (tokKind(tok, .word)) {
                try recordBinding(allocator, text, tok, type_only, &bindings);
                tok = cur.next();
                if (tokIs(text, tok, ",")) tok = cur.next();
            }
            if (tokIs(text, tok, "*")) {
                tok = cur.next();
                if (!tokIs(text, tok, "as")) {
                    at = found + 6;
                    continue;
                }
                tok = cur.next();
                if (!tokKind(tok, .word)) {
                    at = found + 6;
                    continue;
                }
                try recordBinding(allocator, text, tok, type_only, &bindings);
                tok = cur.next();
            } else if (tokIs(text, tok, "{")) {
                tok = cur.next();
                var valid = true;
                while (tok != null and !tokIs(text, tok, "}")) {
                    var specifier_type = type_only;
                    if (tokIs(text, tok, "type")) {
                        var peek_cur = cur;
                        const nxt = peek_cur.next();
                        if (!tokIs(text, nxt, ",") and !tokIs(text, nxt, "}") and !tokIs(text, nxt, "as")) {
                            specifier_type = true;
                            tok = nxt;
                            cur = peek_cur;
                        }
                    }
                    var local = tok;
                    tok = cur.next();
                    if (!tokKind(local, .word) and !tokKind(local, .string)) {
                        valid = false;
                        break;
                    }
                    if (tokIs(text, tok, "as")) {
                        local = cur.next();
                        tok = cur.next();
                    }
                    try recordBinding(allocator, text, local, specifier_type, &bindings);
                    if (!tokIs(text, tok, ",")) break;
                    tok = cur.next();
                }
                if (!valid or !tokIs(text, tok, "}")) {
                    at = found + 6;
                    continue;
                }
                tok = cur.next();
            }
            if (!tokIs(text, tok, "from")) {
                at = found + 6;
                continue;
            }
            tok = cur.next();
        }
        if (!tokKind(tok, .string)) {
            at = found + 6;
            continue;
        }
        var end = tok.?.end;
        var next_cur = cur;
        var after = next_cur.next();
        if (tokIs(text, after, "with") or tokIs(text, after, "assert")) {
            var attr_cur = next_cur;
            const brace = attr_cur.next();
            if (tokIs(text, brace, "{")) {
                var depth: usize = 1;
                var attr_tok = attr_cur.next();
                while (attr_tok != null and depth > 0) : (attr_tok = attr_cur.next()) {
                    if (tokIs(text, attr_tok, "{")) depth += 1;
                    if (tokIs(text, attr_tok, "}")) depth -= 1;
                    end = attr_tok.?.end;
                }
                if (depth != 0) {
                    at = found + 6;
                    continue;
                }
                next_cur = attr_cur;
                after = attr_tok;
            }
        }
        if (tokIs(text, after, ";")) {
            end = after.?.end;
        }
        try declarations.bindings.appendSlice(allocator, bindings.items);
        try declarations.spans.append(allocator, .{ .start = found, .end = end });
        at = end;
    }
    return declarations;
}

test "unused import statement boundaries retain same-line uses" {
    for ([_][]const u8{
        "import{readFileSync as read}from'node:fs';import path from'node:path';console.log(read(path.resolve('x')))\n",
        "import { readFileSync as read } from 'node:fs'; import path from 'node:path'; console.log(read(path.resolve('x')))\n",
        "import * as paths from 'node:path';console.log(paths.resolve('x'))\n",
        "import 'setup';import { used } from 'pkg';console.log(used)\n",
        "import {\n  used,\n} from 'pkg';console.log(used)\n",
        "import type { Value } from 'pkg';export const value:Value={}\n",
        "import/*from 'fake'*/{used/*, unused*/}from'pkg';console.log(used)\n",
        "import type from 'pkg';console.log(type)\n",
        "import from from 'pkg';console.log(from)\n",
        "import { type as value } from 'pkg';console.log(value)\n",
        "import { 'original' as local } from 'pkg';console.log(local)\n",
        "import value from 'pkg' with { type: 'json' };console.log(value)\n",
        "import { used } from 'pkg'\nconst text = `${'}' + `import { fake } from 'other'`}`\nconsole.log(text,used)\n",
    }) |source| {
        var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
        defer arena.deinit();
        const settings: types.Settings = .{};
        const context: types.RuleContext = .{ .file_path = "subject.ts", .content = source, .options = null, .settings = &settings, .allocator = arena.allocator() };
        var issues: std.ArrayList(types.Issue) = .empty;
        try check(&context, &issues);
        try std.testing.expectEqual(@as(usize, 0), issues.items.len);
    }
}

test "unused import statement boundaries report each binding position" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const source = "import unused from 'a';import{other as unusedToo}from'b';console.log('done')\n";
    const settings: types.Settings = .{};
    const context: types.RuleContext = .{ .file_path = "subject.ts", .content = source, .options = null, .settings = &settings, .allocator = arena.allocator() };
    var issues: std.ArrayList(types.Issue) = .empty;
    try check(&context, &issues);
    try std.testing.expectEqual(@as(usize, 2), issues.items.len);
    try std.testing.expectEqualStrings("'unused' is imported but never used", issues.items[0].message);
    try std.testing.expectEqual(@as(u32, 1), issues.items[0].line);
    try std.testing.expectEqual(@as(u32, @intCast(std.mem.indexOf(u8, source, "unused").? + 1)), issues.items[0].column);
    try std.testing.expectEqualStrings("'unusedToo' is imported but never used", issues.items[1].message);
    try std.testing.expectEqual(@as(u32, 1), issues.items[1].line);
    try std.testing.expectEqual(@as(u32, @intCast(std.mem.indexOf(u8, source, "unusedToo").? + 1)), issues.items[1].column);
}

test "unused import statement boundaries exclude other clauses and prose" {
    for ([_]struct { source: []const u8, expected: usize }{
        .{ .source = "import { shared } from 'a';import { shared as alias } from 'b'\n", .expected = 2 },
        .{ .source = "import from from 'pkg';\n", .expected = 1 },
        .{ .source = "import type,{unused}from'pkg';console.log(type)\n", .expected = 1 },
        .{ .source = "/* 🟢 */import { λ, unused } from 'pkg';\n", .expected = 1 },
        .{ .source = "import type from 'pkg' with { type: 'json' };\n", .expected = 1 },
        .{ .source = "import missing from 'unfinished\n", .expected = 0 },
        .{ .source = "const text=\"import { missing } from 'pkg';\";\n// import { commented } from 'pkg'\nimport('pkg').then(mod=>console.log(mod,text))\n", .expected = 0 },
    }) |case| {
        var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
        defer arena.deinit();
        const settings: types.Settings = .{};
        const context: types.RuleContext = .{ .file_path = "subject.ts", .content = case.source, .options = null, .settings = &settings, .allocator = arena.allocator() };
        var issues: std.ArrayList(types.Issue) = .empty;
        try check(&context, &issues);
        try std.testing.expectEqual(case.expected, issues.items.len);
        if (case.expected == 1) {
            const subject = try js.toUtf16(arena.allocator(), case.source);
            if (js.indexOfLit(subject, 0, "unused")) |position| {
                try std.testing.expectEqualStrings("'unused' is imported but never used", issues.items[0].message);
                try std.testing.expectEqual(@as(u32, @intCast(position + 1)), issues.items[0].column);
            }
        }
        if (case.expected == 2) {
            try std.testing.expectEqualStrings("'shared' is imported but never used", issues.items[0].message);
            try std.testing.expectEqualStrings("'alias' is imported but never used", issues.items[1].message);
        }
    }
}
