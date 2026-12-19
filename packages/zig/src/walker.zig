const std = @import("std");
const Allocator = std.mem.Allocator;
const config = @import("config.zig");

// ---------------------------------------------------------------------------

/// Ignore patterns describe project paths, never directories containing it.
pub fn projectPath(allocator: Allocator, project_root: []const u8, path: []const u8) ![]u8 {
    const relative = try std.fs.path.relative(allocator, project_root, null, project_root, path);
    if (@import("builtin").os.tag == .windows) std.mem.replaceScalar(u8, relative, '\\', '/');
    return relative;
}

test "project ignores exclude descendants without excluding host ancestors" {
    const allocator = std.testing.allocator;
    const root = if (@import("builtin").os.tag == .windows) "C:\\tmp\\project" else "/tmp/project";
    const source = try std.fs.path.join(allocator, &.{ root, "src", "entry.ts" });
    defer allocator.free(source);
    const relative = try projectPath(allocator, root, source);
    defer allocator.free(relative);
    try std.testing.expectEqualStrings("src/entry.ts", relative);
    try std.testing.expect(isValidFile(relative, &.{.ts}, &config.default_ignores));
    const ignored = try std.fs.path.join(allocator, &.{ root, "tmp", "ignored.ts" });
    defer allocator.free(ignored);
    const ignored_relative = try projectPath(allocator, root, ignored);
    defer allocator.free(ignored_relative);
    try std.testing.expect(!isValidFile(ignored_relative, &.{.ts}, &config.default_ignores));
}
// Ignore pattern matching & file validation (pure logic, no I/O)
//
// Directory walking (which requires std.Io) lives in main.zig.
// ---------------------------------------------------------------------------

/// Check if a single file should be processed
pub fn isValidFile(path: []const u8, extensions: []const config.Extension, ignores: []const []const u8) bool {
    if (shouldIgnorePath(path, ignores)) return false;
    return config.hasMatchingExtension(path, extensions);
}

/// Fast path: commonly ignored directory names
pub fn isCommonIgnoredDir(name: []const u8) bool {
    const ignored = [_][]const u8{
        "node_modules", ".git",     ".next",       ".nuxt",
        ".output",      ".vercel",  ".netlify",    ".cache",
        ".turbo",       ".vscode",  ".idea",       ".zed",
        ".cursor",      ".claude",  ".github",     "dist",
        "build",        "coverage", ".nyc_output", "tmp",
        "temp",         ".tmp",     ".temp",       "vendor",
        "pantry",       "target",   "zig-cache",   "zig-out",
        "zig-pkg",      ".pnpm",    ".yarn",       "out",
        ".vite",
    };
    for (ignored) |ign| {
        if (std.mem.eql(u8, name, ign)) return true;
    }
    return false;
}

/// Check if a path matches any ignore pattern.
/// Supports simple glob patterns:
///   - `**/name/**` matches any path containing `/name/`
///   - `**/*.ext` matches any file with that extension
///   - `name/**` matches paths starting with name/
pub fn shouldIgnorePath(path: []const u8, patterns: []const []const u8) bool {
    var norm_buf: [4096]u8 = undefined;
    const normalized = normalizePathBuf(path, &norm_buf);

    for (patterns) |pattern| {
        if (matchGlobPattern(normalized, pattern)) return true;
    }
    return false;
}

fn normalizePathBuf(path: []const u8, buf: []u8) []const u8 {
    if (std.mem.indexOfScalar(u8, path, '\\') == null) return path;
    const n = @min(path.len, buf.len);
    for (0..n) |i| {
        buf[i] = if (path[i] == '\\') '/' else path[i];
    }
    return buf[0..n];
}

fn matchGlobPattern(path: []const u8, pattern: []const u8) bool {
    // Handle common patterns directly for performance

    // Pattern: **/name/** — match if path equals name, starts with name/, ends with /name, or contains /name/
    if (pattern.len >= 6 and std.mem.startsWith(u8, pattern, "**/") and std.mem.endsWith(u8, pattern, "/**")) {
        const name = pattern[3 .. pattern.len - 3];
        if (name.len == 0) return false;
        if (std.mem.eql(u8, path, name)) return true;
        if (std.mem.startsWith(u8, path, name) and path.len > name.len and path[name.len] == '/') return true;
        if (std.mem.endsWith(u8, path, name) and path.len > name.len and path[path.len - name.len - 1] == '/') return true;
        var search_buf: [256]u8 = undefined;
        const search = std.fmt.bufPrint(&search_buf, "/{s}/", .{name}) catch return false;
        if (std.mem.indexOf(u8, path, search) != null) return true;
        return false;
    }

    // Pattern: **/*.ext — match if file ends with .ext
    if (std.mem.startsWith(u8, pattern, "**/")) {
        const suffix = pattern[3..];
        if (std.mem.startsWith(u8, suffix, "*")) {
            // **/*.ext — match file extension
            const ext = suffix[1..];
            return std.mem.endsWith(u8, path, ext);
        }
        // **/filename — match if basename equals filename
        const basename = getBasename(path);
        return std.mem.eql(u8, basename, suffix);
    }

    // Pattern: name/** — match path == name or paths starting with name/
    if (std.mem.endsWith(u8, pattern, "/**")) {
        const prefix = pattern[0 .. pattern.len - 3];
        if (prefix.len == 0) return false;
        return std.mem.eql(u8, path, prefix) or
            (std.mem.startsWith(u8, path, prefix) and path.len > prefix.len and path[prefix.len] == '/');
    }

    // Exact match
    return std.mem.eql(u8, path, pattern);
}

fn getBasename(path: []const u8) []const u8 {
    if (std.mem.lastIndexOfScalar(u8, path, '/')) |pos| {
        return path[pos + 1 ..];
    }
    return path;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test "isCommonIgnoredDir" {
    try std.testing.expect(isCommonIgnoredDir("node_modules"));
    try std.testing.expect(isCommonIgnoredDir(".git"));
    try std.testing.expect(isCommonIgnoredDir("dist"));
    try std.testing.expect(isCommonIgnoredDir("zig-cache"));
    try std.testing.expect(!isCommonIgnoredDir("src"));
    try std.testing.expect(!isCommonIgnoredDir("lib"));
}

test "shouldIgnorePath - double star name" {
    const ignores = &[_][]const u8{"**/node_modules/**"};
    try std.testing.expect(shouldIgnorePath("foo/node_modules/bar", ignores));
    try std.testing.expect(shouldIgnorePath("node_modules/bar", ignores));
    try std.testing.expect(!shouldIgnorePath("foo/src/bar", ignores));
}

test "shouldIgnorePath - extension pattern" {
    const ignores = &[_][]const u8{"**/*.test.ts"};
    try std.testing.expect(shouldIgnorePath("foo/bar.test.ts", ignores));
    try std.testing.expect(!shouldIgnorePath("foo/bar.ts", ignores));
}

test "shouldIgnorePath - exact filename" {
    const ignores = &[_][]const u8{"**/package-lock.json"};
    try std.testing.expect(shouldIgnorePath("foo/package-lock.json", ignores));
    try std.testing.expect(!shouldIgnorePath("foo/package.json", ignores));
}

test "matchGlobPattern - prefix pattern" {
    try std.testing.expect(matchGlobPattern("docs/readme.md", "docs/**"));
    try std.testing.expect(matchGlobPattern("docs", "docs/**"));
    try std.testing.expect(!matchGlobPattern("docs-v2/readme.md", "docs/**"));
    try std.testing.expect(!matchGlobPattern("src/readme.md", "docs/**"));
}

test "matchGlobPattern - short double-star and top-level dirs and windows paths" {
    try std.testing.expect(!matchGlobPattern("src/a.ts", "**/**"));
    try std.testing.expect(matchGlobPattern("generated", "**/generated/**"));
    try std.testing.expect(matchGlobPattern("a/generated", "**/generated/**"));
    try std.testing.expect(shouldIgnorePath("foo\\node_modules\\bar.ts", &[_][]const u8{"**/node_modules/**"}));
}

test "isValidFile" {
    const exts = &[_]config.Extension{ .ts, .js };
    const ignores = &[_][]const u8{"**/node_modules/**"};
    try std.testing.expect(isValidFile("src/index.ts", exts, ignores));
    try std.testing.expect(!isValidFile("node_modules/foo/index.ts", exts, ignores));
    try std.testing.expect(!isValidFile("src/index.css", exts, ignores));
}

test "Zig package cache boundaries preserve owned source" {
    const exts = &[_]config.Extension{ .ts, .js };
    for ([_][]const u8{ "zig-pkg/dependency/index.ts", "packages/engine/zig-pkg/dependency/bench.js" }) |path| {
        try std.testing.expect(!isValidFile(path, exts, &config.default_ignores));
        try std.testing.expect(!isValidFile(path, exts, &config.universal_ignores));
    }
    try std.testing.expect(isCommonIgnoredDir("zig-pkg"));
    try std.testing.expect(!isCommonIgnoredDir("zig-pkg-app"));
    try std.testing.expect(isValidFile("src/zig-pkg-app/index.ts", exts, &config.default_ignores));
}
