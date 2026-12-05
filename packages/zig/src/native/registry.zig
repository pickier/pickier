//! Plugin rules the native engine can run, by their TypeScript plan id.
//! Each lives in rules/, one file per rule, as a line-for-line port of its
//! TypeScript source checked by scripts/parity.ts.

const std = @import("std");
const types = @import("types.zig");

const Entry = struct { id: []const u8, check: types.CheckFn };

const entries = [_]Entry{
    .{ .id = "general/no-unused-vars", .check = @import("rules/no_unused_vars.zig").check },
    .{ .id = "general/prefer-const", .check = @import("rules/prefer_const.zig").check },
    .{ .id = "general/prefer-template", .check = @import("rules/prefer_template.zig").check },
    .{ .id = "pickier/import-dedupe", .check = @import("rules/import_dedupe.zig").check },
    .{ .id = "pickier/no-unused-imports", .check = @import("rules/no_unused_imports.zig").check },
    .{ .id = "pickier/no-import-dist", .check = @import("rules/no_import_dist.zig").check },
    .{ .id = "pickier/no-import-node-modules-by-path", .check = @import("rules/no_import_node_modules_by_path.zig").check },
    .{ .id = "pickier/sort-tailwind-classes", .check = @import("rules/sort_tailwind_classes.zig").check },
    .{ .id = "style/brace-style", .check = @import("rules/brace_style.zig").check },
    .{ .id = "style/max-statements-per-line", .check = @import("rules/max_statements_per_line.zig").check },
    .{ .id = "regexp/no-super-linear-backtracking", .check = @import("rules/no_super_linear_backtracking.zig").check },
    .{ .id = "regexp/no-unused-capturing-group", .check = @import("rules/no_unused_capturing_group.zig").check },
    .{ .id = "regexp/no-useless-lazy", .check = @import("rules/no_useless_lazy.zig").check },
    .{ .id = "ts/no-top-level-await", .check = @import("rules/no_top_level_await.zig").check },
    .{ .id = "style/no-multi-spaces", .check = @import("rules/no_multi_spaces.zig").check },
    .{ .id = "style/no-multiple-empty-lines", .check = @import("rules/no_multiple_empty_lines.zig").check },
    .{ .id = "style/no-trailing-spaces", .check = @import("rules/no_trailing_spaces.zig").check },
    .{ .id = "style/padded-blocks", .check = @import("rules/padded_blocks.zig").check },
    .{ .id = "style/no-mixed-spaces-and-tabs", .check = @import("rules/no_mixed_spaces_and_tabs.zig").check },
    .{ .id = "style/spaced-comment", .check = @import("rules/spaced_comment.zig").check },
    .{ .id = "style/no-tabs", .check = @import("rules/no_tabs.zig").check },
    .{ .id = "ts/no-ts-export-equal", .check = @import("rules/no_ts_export_equal.zig").check },
    .{ .id = "ts/no-require-imports", .check = @import("rules/no_require_imports.zig").check },
    .{ .id = "ts/no-empty-interface", .check = @import("rules/no_empty_interface.zig").check },
    .{ .id = "ts/no-non-null-assertion", .check = @import("rules/no_non_null_assertion.zig").check },
    .{ .id = "ts/array-type", .check = @import("rules/array_type.zig").check },
    .{ .id = "eslint/no-var", .check = @import("rules/no_var.zig").check },
    .{ .id = "quality/no-var", .check = @import("rules/no_var.zig").check },
    .{ .id = "eslint/no-new-wrappers", .check = @import("rules/no_new_wrappers.zig").check },
    .{ .id = "quality/no-new-wrappers", .check = @import("rules/no_new_wrappers.zig").check },
    .{ .id = "eslint/no-proto", .check = @import("rules/no_proto.zig").check },
    .{ .id = "quality/no-proto", .check = @import("rules/no_proto.zig").check },
    .{ .id = "eslint/use-isnan", .check = @import("rules/use_isnan.zig").check },
    .{ .id = "general/use-isnan", .check = @import("rules/use_isnan.zig").check },
    .{ .id = "eslint/no-alert", .check = @import("rules/no_alert.zig").check },
    .{ .id = "quality/no-alert", .check = @import("rules/no_alert.zig").check },
    .{ .id = "eslint/no-eval", .check = @import("rules/no_eval.zig").check },
    .{ .id = "quality/no-eval", .check = @import("rules/no_eval.zig").check },
    .{ .id = "eslint/no-with", .check = @import("rules/no_with.zig").check },
    .{ .id = "quality/no-with", .check = @import("rules/no_with.zig").check },
    .{ .id = "eslint/no-caller", .check = @import("rules/no_caller.zig").check },
    .{ .id = "quality/no-caller", .check = @import("rules/no_caller.zig").check },
    .{ .id = "general/no-irregular-whitespace", .check = @import("rules/no_irregular_whitespace.zig").check },
    .{ .id = "eslint/no-new", .check = @import("rules/no_new.zig").check },
    .{ .id = "quality/no-new", .check = @import("rules/no_new.zig").check },
    .{ .id = "general/no-new", .check = @import("rules/general_no_new.zig").check },
    .{ .id = "general/no-regex-spaces", .check = @import("rules/no_regex_spaces.zig").check },
    .{ .id = "node/prefer-global/buffer", .check = @import("rules/prefer_global_buffer.zig").check },
    .{ .id = "node/prefer-global/process", .check = @import("rules/prefer_global_process.zig").check },
    .{ .id = "pickier/sort-exports", .check = @import("rules/sort_exports.zig").check },
};

pub fn lookup(id: []const u8) ?types.CheckFn {
    for (entries) |e| {
        if (std.mem.eql(u8, e.id, id)) return e.check;
    }
    return null;
}
