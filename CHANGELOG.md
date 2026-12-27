[Compare changes](https://github.com/pickier/pickier/compare/v0.4.5...v0.4.6)

## 🐛 Bug Fixes

- **stx**: leave template comments alone ([5639aa0](https://github.com/pickier/pickier/commit/5639aa0)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.4.4...v0.4.5)

## 🐛 Bug Fixes

- **stx**: see @if when it touches the text before it ([915fe4e](https://github.com/pickier/pickier/commit/915fe4e)) _(by Chris)_
- **stx**: see @endif when it touches the text before it ([aa82494](https://github.com/pickier/pickier/commit/aa82494)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.4.3...v0.4.4)

## 🐛 Bug Fixes

- **no-unused-vars**: read past keys in destructured parameters ([36f7db1](https://github.com/pickier/pickier/commit/36f7db1)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.4.2...v0.4.3)

## 🐛 Bug Fixes

- **stx**: leave a Button component out of prefer-button-type ([c701dcf](https://github.com/pickier/pickier/commit/c701dcf)) _(by Chris)_
- **routes**: keep a trimmed import on its own line when extracting handlers ([da9e750](https://github.com/pickier/pickier/commit/da9e750)) _(by Chris)_
- **stx**: allow the same id in separate branches of an @if ([a1eec2c](https://github.com/pickier/pickier/commit/a1eec2c)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.4.1...v0.4.2)

## 🐛 Bug Fixes

- **style**: handle arrow block callbacks inside multi-line if conditions ([32f4b1e](https://github.com/pickier/pickier/commit/32f4b1e)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.4.0...v0.4.1)

## ✨ Features

- **rules**: add URL param, defaults import, and unused type-import auto-fixers to stacks-route-hygiene ([53391d6](https://github.com/pickier/pickier/commit/53391d6)) _(by Chris)_
- **rules**: add route.group prefix awareness, smarter webhook/file naming, and import blank-line preservation to no-inline-route-handlers ([2c7b55d](https://github.com/pickier/pickier/commit/2c7b55d)) _(by Chris)_

## 🐛 Bug Fixes

- **style**: preserve JSDoc blocks, multi-line control headers, and import blank lines in padding-line-between-statements ([a013ade](https://github.com/pickier/pickier/commit/a013ade)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.3.1...v0.4.0)

## ✨ Features

- **rules**: add Stacks route rules and Action auto-extractor ([bfa650a](https://github.com/pickier/pickier/commit/bfa650a)) _(by Chris)_
- **style**: add padding-line-between-statements rule and formatter ([19b1b38](https://github.com/pickier/pickier/commit/19b1b38)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.3.0...v0.3.1)

## 🐛 Bug Fixes

- **stx,json**: treat PascalCase components as non-void and devcontainer.json as JSONC ([9e69016](https://github.com/pickier/pickier/commit/9e69016)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.7...v0.3.0)

## ✨ Features

- **rules**: add pickier/no-handrolled-migrations rule for Stacks ([75cf7fc](https://github.com/pickier/pickier/commit/75cf7fc)) _(by Chris)_

## 🐛 Bug Fixes

- **markdown**: preserve numbering across loose ordered lists in ol-prefix ([4431fca](https://github.com/pickier/pickier/commit/4431fca)) _(by Chris)_
- **vscode**: switch to CJS bundle, fix diagnostics, actions, and security ([4611e91](https://github.com/pickier/pickier/commit/4611e91)) _(by Chris)_
- **plugins**: harden publint, lockfile, css, json, yaml, and spell plugins ([66bcb4f](https://github.com/pickier/pickier/commit/66bcb4f)) _(by Chris)_
- **stx**: fix HTML attribute parsing, CRLF, perf, and script/reactivity fixers ([c17a79e](https://github.com/pickier/pickier/commit/c17a79e)) _(by Chris)_
- **shell**: fix heredoc tracking, corrupting fixers, and false positives ([11c7f1d](https://github.com/pickier/pickier/commit/11c7f1d)) _(by Chris)_
- **markdown**: fix frontmatter, fence tracking, and corrupting fixers ([e65371e](https://github.com/pickier/pickier/commit/e65371e)) _(by Chris)_
- **rules**: harden opt-in JS, TS, style, quality, and security rules ([5fad20b](https://github.com/pickier/pickier/commit/5fad20b)) _(by Chris)_
- **rules**: harden default JS, TS, regexp, import, and sort rules ([617f89c](https://github.com/pickier/pickier/commit/617f89c)) _(by Chris)_
- **linter**: fix directives, plugin resolution, scanners, perf, and CLI ([4fff85c](https://github.com/pickier/pickier/commit/4fff85c)) _(by Chris)_
- **core**: harden cache, workers, native bridge, glob, config, and diff ([8b8205a](https://github.com/pickier/pickier/commit/8b8205a)) _(by Chris)_
- **format**: prevent code, CSS, YAML, JSON, and import corruption ([f71d36f](https://github.com/pickier/pickier/commit/f71d36f)) _(by Chris)_
- **zig**: improve TS parity, UTF-8 decoding, perf, and native tests ([8a74149](https://github.com/pickier/pickier/commit/8a74149)) _(by Chris)_
- **zig**: fix OOB reads, regex DoS, leaks, and format/walker bugs ([5b2a38b](https://github.com/pickier/pickier/commit/5b2a38b)) _(by Chris)_
- **git**: prevent flag injection in --since and raise git maxBuffer ([abc061a](https://github.com/pickier/pickier/commit/abc061a)) _(by Chris)_
- **ci**: harden buddy-bot workflow and close CI/release gaps ([3c3c37d](https://github.com/pickier/pickier/commit/3c3c37d)) _(by Chris)_

## ✅ Tests

- make consumer test offline-safe and add idempotency and rule tests ([ee78314](https://github.com/pickier/pickier/commit/ee78314)) _(by Chris)_

## 🔧 Chores

- rename benchmarks dir, clean repo config, and fix docs ([30dfc46](https://github.com/pickier/pickier/commit/30dfc46)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.6...v0.2.7)

## ✅ Tests

- **sort**: fix double-escaped newline joins in sort rule tests ([69c0878](https://github.com/pickier/pickier/commit/69c0878)) _(by glennmichael123)_

## Contributors

- _glennmichael123_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.5...v0.2.6)

## 🐛 Bug Fixes

- **lint**: report JS/TS syntax errors via Bun.Transpiler (closes #1421) ([b0ff98f](https://github.com/pickier/pickier/commit/b0ff98f)) _(by glennmichael123)_ ([#1421](https://github.com/pickier/pickier/issues/1421))
- **stx**: ignore PascalCase component id props in no-duplicate-id ([3fb893f](https://github.com/pickier/pickier/commit/3fb893f)) _(by glennmichael123)_

## Contributors

- _glennmichael123_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.4...v0.2.5)

## 🐛 Bug Fixes

- **stx**: skip <script component> custom elements and honor stx-strict-ignore in no-inline-dom-access ([3aae07d](https://github.com/pickier/pickier/commit/3aae07d)) _(by glennmichael123)_

## 📝 Documentation

- **stx**: lowercase stx label in bunpress sidebar ([d61788c](https://github.com/pickier/pickier/commit/d61788c)) _(by glennmichael123)_

## Contributors

- _glennmichael123_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.3...v0.2.4)

## ✨ Features

- **stx**: expand reactivity auto-fixes, HTML max-attributes linting, and browserGlobs path resolution ([e047e06](https://github.com/pickier/pickier/commit/e047e06)) _(by glennmichael123)_
- **stx**: lint browser-side .ts modules for inline DOM access ([c778784](https://github.com/pickier/pickier/commit/c778784)) _(by glennmichael123)_
- **stx**: auto-fix chained selector listeners, unique class/data refs, document.title, and preserve multiline attribute lines ([a9ed43d](https://github.com/pickier/pickier/commit/a9ed43d)) _(by glennmichael123)_
- **stx**: format STX reactivity fixes and honor format.maxAttributesPerLine ([635a8d0](https://github.com/pickier/pickier/commit/635a8d0)) _(by glennmichael123)_
- **stx**: auto-fix inline DOM selectors and listeners to STX reactivity ([c56f739](https://github.com/pickier/pickier/commit/c56f739)) _(by glennmichael123)_

## 🐛 Bug Fixes

- **stx**: leave names a script binds itself alone in no-inline-dom-access ([e1175a1](https://github.com/pickier/pickier/commit/e1175a1)) _(by glennmichael123)_
- **stx**: write ref signals the runtime can read, and default to 3 attributes per line ([866122d](https://github.com/pickier/pickier/commit/866122d)) _(by glennmichael123)_

## 📝 Documentation

- **stx**: document stx plugin rules, reactivity auto-fixes, and maxAttributesPerLine ([ae9d61a](https://github.com/pickier/pickier/commit/ae9d61a)) _(by glennmichael123)_

## Contributors

- _glennmichael123_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.2...v0.2.3)

## 🐛 Bug Fixes

- **no-unused-vars**: read a slash after a non-null assertion as division ([4047fc7](https://github.com/pickier/pickier/commit/4047fc7)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.1...v0.2.2)

## 🐛 Bug Fixes

- **no-unused-vars**: read a regex literal in a declaration as one value ([57edb30](https://github.com/pickier/pickier/commit/57edb30)) _(by glennmichael123)_

## Contributors

- _glennmichael123_

[Compare changes](https://github.com/pickier/pickier/compare/v0.2.0...v0.2.1)

## ✨ Features

- **native**: port no-alert, no-eval, no-with, and no-caller to Zig (56 native rule IDs) ([aa4a1fa](https://github.com/pickier/pickier/commit/aa4a1fa)) _(by Chris)_
- **native**: port ts/array-type, no-new-wrappers, no-proto, and use-isnan to Zig ([cbf50b7](https://github.com/pickier/pickier/commit/cbf50b7)) _(by Chris)_
- **native**: port eslint/no-var, general/no-irregular-whitespace, ts/no-empty-interface, and ts/no-non-null-assertion to Zig ([7e940f8](https://github.com/pickier/pickier/commit/7e940f8)) _(by Chris)_
- **native**: port style/no-tabs, ts/no-ts-export-equal, and ts/no-require-imports to Zig ([8157254](https://github.com/pickier/pickier/commit/8157254)) _(by Chris)_
- **cli**: handle --fix, --dry-run, --fix-dry-run, --max-warnings, and --flag=value in fast path ([ba1329a](https://github.com/pickier/pickier/commit/ba1329a)) _(by Chris)_
- **native**: port style/padded-blocks, style/no-mixed-spaces-and-tabs, and style/spaced-comment to Zig ([42e6659](https://github.com/pickier/pickier/commit/42e6659)) _(by Chris)_
- **rules**: add safe auto-fixers for regexp/no-useless-lazy and style/top-level-function ([f999704](https://github.com/pickier/pickier/commit/f999704)) _(by Chris)_
- **cli**: respect NO_COLOR / --no-color and add --output-file (-o) report output ([c40839b](https://github.com/pickier/pickier/commit/c40839b)) _(by Chris)_
- **markdown**: add safe auto-fixers for no-reversed-links and no-space-in-links ([6c9dd34](https://github.com/pickier/pickier/commit/6c9dd34)) _(by Chris)_
- **rules**: add safe auto-fixers for style/no-mixed-spaces-and-tabs, style/brace-style, and general/no-regex-spaces ([2a4f64d](https://github.com/pickier/pickier/commit/2a4f64d)) _(by Chris)_

## 🐛 Bug Fixes

- **no-unused-vars**: read defaults inside destructured parameters as values ([d958479](https://github.com/pickier/pickier/commit/d958479)) _(by Chris)_
- **quality**: make eslint/no-alert, eslint/no-eval, eslint/no-with, and eslint/no-caller lexer-aware ([86fde47](https://github.com/pickier/pickier/commit/86fde47)) _(by Chris)_
- **quality**: make no-new-wrappers, no-proto, and use-isnan lexer-aware and add TS rule pre-filters ([0702aca](https://github.com/pickier/pickier/commit/0702aca)) _(by Chris)_
- **style**: make object-curly, block, keyword, space-before-blocks, function-paren, and space-unary-ops fixers lexer-aware ([8ca0dde](https://github.com/pickier/pickier/commit/8ca0dde)) _(by Chris)_
- **style**: make comma, semi, parens, array-bracket, and space-infix-ops fixers lexer-aware ([99661ab](https://github.com/pickier/pickier/commit/99661ab)) _(by Chris)_
- **style**: make rest-spread, arrow-parens, computed-property, template-curly, and wrap-iife fixers lexer-aware ([a003547](https://github.com/pickier/pickier/commit/a003547)) _(by Chris)_
- **quality**: make eslint/eqeqeq, eslint/no-var, and eslint/no-sparse-arrays lexer-aware ([6f86416](https://github.com/pickier/pickier/commit/6f86416)) _(by Chris)_
- **rules**: add transformCodeRegions and make no-floating-decimal, new-parens, and no-ts-export-equal lexer-aware ([5a90e5b](https://github.com/pickier/pickier/commit/5a90e5b)) _(by Chris)_
- **style**: use lexer in style/spaced-comment fixer so URLs, globs, and strings are never corrupted ([4efe64d](https://github.com/pickier/pickier/commit/4efe64d)) _(by Chris)_
- **parallel**: re-queue dropped worker batch once to surviving sibling workers ([e8b79a2](https://github.com/pickier/pickier/commit/e8b79a2)) _(by Chris)_

## ⚡ Performance Improvements

- **rules**: add whole-file pre-filters to TS prefer-const, prefer-template, no-unused-vars, and STX script rules ([83fea31](https://github.com/pickier/pickier/commit/83fea31)) _(by Chris)_
- **cache**: add stat mtime+size fast-path, dirty-skip saving, and prefix-stripped keys ([f7e4c45](https://github.com/pickier/pickier/commit/f7e4c45)) _(by Chris)_
- **zig**: replace comment_lines HashMap with sorted slice + LineCursor and fast-path no-unused-vars ([5c4538a](https://github.com/pickier/pickier/commit/5c4538a)) _(by Chris)_
- **markdown**: fast-path fence/inline-code tracking and pre-filter top markdown rules ([b684dcf](https://github.com/pickier/pickier/commit/b684dcf)) _(by Chris)_
- **rules**: whole-file builtin scan fast-paths, O(N) json/no-duplicate-keys, and tailwind pre-filters ([041d346](https://github.com/pickier/pickier/commit/041d346)) _(by Chris)_
- **core**: fix fast directory scan regex and eliminate redundant statSync/ignore passes ([2eb5671](https://github.com/pickier/pickier/commit/2eb5671)) _(by Chris)_
- **zig**: pre-resolve batch rule dispatch/help and SIMD-accelerate rule scans ([6fa5980](https://github.com/pickier/pickier/commit/6fa5980)) _(by Chris)_
- **zig**: SIMD-skip comment lines, whole-file builtin pre-filters, and zero-copy unused-imports ([bd92cb5](https://github.com/pickier/pickier/commit/bd92cb5)) _(by Chris)_
- **format**: lazy format-only workers, skip redundant unmasking, and single-pass import usage scan ([26f2688](https://github.com/pickier/pickier/commit/26f2688)) _(by Chris)_
- **config**: fast-path single local config file loading without bunfig startup ([259df82](https://github.com/pickier/pickier/commit/259df82)) _(by Chris)_
- **core**: use dirent walking, fast-path ignore matcher and disable directives, and overlap native + TS linting ([2ac473d](https://github.com/pickier/pickier/commit/2ac473d)) _(by Chris)_
- **zig**: cache per-file UTF-16 and lexer passes across native rules and add SIMD pre-filters ([b14c1e3](https://github.com/pickier/pickier/commit/b14c1e3)) _(by Chris)_
- **zig**: reuse worker arenas, chunk job queue, zero-alloc empty results, and SIMD-skip comments ([599bfb6](https://github.com/pickier/pickier/commit/599bfb6)) _(by Chris)_

## 📝 Documentation

- **benchmarks**: showcase latest benchmark scores across docs, nav, homepage, CLI reference, and README ([ac15ae7](https://github.com/pickier/pickier/commit/ac15ae7)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.102...v0.2.0)

## ✨ Features

- **stx**: add require-lang-on-html, no-accesskey, no-obsolete-attributes, no-duplicate-meta, and prefer-loading-lazy rules ([afbcd33](https://github.com/pickier/pickier/commit/afbcd33)) _(by Chris)_
- **cli**: add --diff unified diff preview mode for --format and --fix ([b9e4954](https://github.com/pickier/pickier/commit/b9e4954)) _(by Chris)_
- **rules**: add auto-fixers for node/prefer-global/buffer, node/prefer-global/process, and style/if-newline ([533c831](https://github.com/pickier/pickier/commit/533c831)) _(by Chris)_
- **format**: improve YAML formatting to preserve block scalars and expand leading tabs ([ce14d92](https://github.com/pickier/pickier/commit/ce14d92)) _(by Chris)_
- **security**: add lazy security plugin and json/sort-keys rule ([9c11064](https://github.com/pickier/pickier/commit/9c11064)) _(by Chris)_
- **stx**: add prefer-shorthand-boolean-attribute, no-script-url, no-deprecated-html-tags, require-iframe-title, no-redundant-roles, no-void-element-children, and no-empty-heading rules ([8a8c068](https://github.com/pickier/pickier/commit/8a8c068)) _(by Chris)_
- **css**: add lazy CSS linting plugin with 8 rules and auto-fixers ([9f721ee](https://github.com/pickier/pickier/commit/9f721ee)) _(by Chris)_
- **style**: add auto-fixers for no-trailing-spaces, no-multiple-empty-lines, and no-multi-spaces ([60e41be](https://github.com/pickier/pickier/commit/60e41be)) _(by Chris)_
- **cli**: add --timing per-rule profiler and --init config scaffolding ([03a69f2](https://github.com/pickier/pickier/commit/03a69f2)) _(by Chris)_
- **cli**: add git-aware --staged, --changed, and --since targeting ([973670c](https://github.com/pickier/pickier/commit/973670c)) _(by Chris)_
- **cli**: add --list-rules, --print-config, --rule overrides, and --report-unused-disable-directives ([99f20b7](https://github.com/pickier/pickier/commit/99f20b7)) _(by Chris)_
- **ts**: add consistent-type-imports, no-non-null-assertion, no-empty-interface, prefer-as-const, and array-type rules ([39e1641](https://github.com/pickier/pickier/commit/39e1641)) _(by Chris)_
- **yaml**: add lazy YAML validation plugin (valid-yaml, no-duplicate-keys, no-tabs, no-trailing-spaces) ([9c83231](https://github.com/pickier/pickier/commit/9c83231)) _(by Chris)_
- **json**: add lazy JSON/JSONC validation plugin (valid-json, no-duplicate-keys, no-trailing-comma, no-comments) ([f2a20f2](https://github.com/pickier/pickier/commit/f2a20f2)) _(by Chris)_
- **imports**: add auto-fixers for import-dedupe and sort-named-imports ([5bdc3c6](https://github.com/pickier/pickier/commit/5bdc3c6)) _(by Chris)_
- **stx**: add consistent-directive-style, valid-else, no-dupe-else-if, no-nested-interactive, no-positive-tabindex, and no-empty-attribute rules ([3344f48](https://github.com/pickier/pickier/commit/3344f48)) _(by Chris)_
- **cli**: add github, sarif, and summary reporters plus --quiet and --stdin support ([46d9347](https://github.com/pickier/pickier/commit/46d9347)) _(by Chris)_
- **format**: add HTML, CSS, and generic JSON formatting to formatCode ([dc42a39](https://github.com/pickier/pickier/commit/dc42a39)) _(by Chris)_
- **stx**: add script-sort-imports, script-quotes, script-no-var, no-inline-dom-access, and template whitespace rules ([bfe2187](https://github.com/pickier/pickier/commit/bfe2187)) _(by Chris)_
- **stx**: add parseStx caching and a11y, security, and template hygiene rules ([438bd3b](https://github.com/pickier/pickier/commit/438bd3b)) _(by Chris)_
- **stx**: add comprehensive STX component linting, formatting, and core Pickier improvements ([f85627c](https://github.com/pickier/pickier/commit/f85627c)) _(by Chris)_

## 🐛 Bug Fixes

- **cli**: flush stdout completely before exit on pipes and add --list-rules filters ([b37974c](https://github.com/pickier/pickier/commit/b37974c)) _(by Chris)_
- **ignore**: implement --ignore-path and automatic .pickierignore loading ([91954af](https://github.com/pickier/pickier/commit/91954af)) _(by Chris)_
- **linter**: recognize HTML comment lines in markup files to avoid false positives ([01d8982](https://github.com/pickier/pickier/commit/01d8982)) _(by Chris)_

## 🔧 Chores

- **release**: add release:minor script and silence format.ts type-signature lint warning ([58e9433](https://github.com/pickier/pickier/commit/58e9433)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.101...v0.1.102)

## 🐛 Bug Fixes

- **markdown/list-marker-space**: ignore code blocks ([0348953](https://github.com/pickier/pickier/commit/0348953)) _(by Chris)_
- **no-unused-vars**: skip parameter names in constructor types ([71edb96](https://github.com/pickier/pickier/commit/71edb96)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.100...v0.1.101)

## 🐛 Bug Fixes

- **no-unused-vars**: find the body after a template literal return type ([84948ca](https://github.com/pickier/pickier/commit/84948ca)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.99...v0.1.100)

## 🐛 Bug Fixes

- **markdown**: pair emphasis markers in order in no-space-in-emphasis ([b6c1b45](https://github.com/pickier/pickier/commit/b6c1b45)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.98...v0.1.99)

## 🐛 Bug Fixes

- **prefer-const**: a later declarator on the same line can reassign an earlier one ([3478ed9](https://github.com/pickier/pickier/commit/3478ed9)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.97...v0.1.98)

## 🐛 Bug Fixes

- **no-unused-vars**: read a one-line body that shifts or compares ([4a57409](https://github.com/pickier/pickier/commit/4a57409)) _(by Chris)_

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.96...v0.1.97)

## 🐛 Bug Fixes

- **lint**: omit scannedFiles list from JSON reporter coverage summary ([6cfd95e](https://github.com/pickier/pickier/commit/6cfd95e)) _(by Chris Breuer)_ ([#1418](https://github.com/pickier/pickier/issues/1418))

## Contributors

- _Chris Breuer_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.95...v0.1.96)

## ✨ Features

- **lint**: expose explicit ignore control and structured scan coverage ([aae5108](https://github.com/pickier/pickier/commit/aae5108)) _(by Chris Breuer)_ ([#1418](https://github.com/pickier/pickier/issues/1418), [stacksjs/stacks#3292](https://github.com/stacksjs/stacks/issues/3292))

## Contributors

- _Chris Breuer_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.94...v0.1.95)

## 🐛 Bug Fixes

- **linter**: a slow synchronous rule warns instead of failing the lint ([2b7a9a8](https://github.com/pickier/pickier/commit/2b7a9a8)) _(by Chris)_

## 🔧 Chores

- **deps**: update all non-major dependencies (updated) (#1405) ([7b8a3af](https://github.com/pickier/pickier/commit/7b8a3af)) _(by [github-actions[bot]](https://github.com/github-actions[bot]))_ ([#1405](https://github.com/pickier/pickier/issues/1405))
- **deps**: update dependency jsdom to 31.0.1 (updated) (#1408) ([a90fb74](https://github.com/pickier/pickier/commit/a90fb74)) _(by [github-actions[bot]](https://github.com/github-actions[bot]))_ ([#1408](https://github.com/pickier/pickier/issues/1408))

## Contributors

- _Chris_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.93...v0.1.94)

## 🐛 Bug Fixes

- **markdown**: preserve wrapped code spans when checking padding ([47ee62e](https://github.com/pickier/pickier/commit/47ee62e)) _(by Chris Breuer <chris@stacksjs.com>)_ ([#1419](https://github.com/pickier/pickier/issues/1419))

## 💚 Continuous Integration

- adopt qualified Pantry 0.11.199 ([6dd2fd3](https://github.com/pickier/pickier/commit/6dd2fd3)) _(by Chris Breuer <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.94 ([b4777a7](https://github.com/pickier/pickier/commit/b4777a7)) _(by Chris Breuer <chris@stacksjs.com>)_

## Contributors

- _Chris Breuer <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.92...v0.1.93)

## 🐛 Bug Fixes

- **native**: match ignores within the selected project ([ed3332c](https://github.com/pickier/pickier/commit/ed3332c)) _(by Chris Breuer <chris@stacksjs.com>)_ ([#1417](https://github.com/pickier/pickier/issues/1417), [#1416](https://github.com/pickier/pickier/issues/1416))
- **cli**: make dry-run and check override write flags ([d000daf](https://github.com/pickier/pickier/commit/d000daf)) _(by Chris Breuer <chris@stacksjs.com>)_ ([#1416](https://github.com/pickier/pickier/issues/1416))

## 💚 Continuous Integration

- adopt qualified Pantry 0.11.198 publisher ([40b864f](https://github.com/pickier/pickier/commit/40b864f)) _(by Chris Breuer <chris@stacksjs.com>)_ ([#1416](https://github.com/pickier/pickier/issues/1416), [#1417](https://github.com/pickier/pickier/issues/1417), [pantry-pm/pantry#320](https://github.com/pantry-pm/pantry/issues/320))

## 🔧 Chores

- release v0.1.93 ([db90fa7](https://github.com/pickier/pickier/commit/db90fa7)) _(by Chris Breuer <chris@stacksjs.com>)_

## Contributors

- _Chris Breuer <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.91...v0.1.92)

## 🐛 Bug Fixes

- **format**: preserve type and value import binding groups ([86928c9](https://github.com/pickier/pickier/commit/86928c9)) _(by Chris <chris@stacksjs.com>)_
- **release**: publish with a pantry that completes an accepted upload ([1834a0f](https://github.com/pickier/pickier/commit/1834a0f)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.92 ([35b1009](https://github.com/pickier/pickier/commit/35b1009)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.90...v0.1.91)

## ✨ Features

- **rules**: add pickier/no-margin-spaced-components for stx templates ([d25a7dd](https://github.com/pickier/pickier/commit/d25a7dd)) _(by Chris Breuer <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.91 ([6e797fb](https://github.com/pickier/pickier/commit/6e797fb)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_
- _Chris Breuer <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.89...v0.1.90)

## 🐛 Bug Fixes

- preserve code spans in Markdown link checks ([59867ea](https://github.com/pickier/pickier/commit/59867ea)) _(by Chris <chris@stacksjs.com>)_ ([#1414](https://github.com/pickier/pickier/issues/1414))

## 🔧 Chores

- release v0.1.90 ([701415b](https://github.com/pickier/pickier/commit/701415b)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.88...v0.1.89)

## 🐛 Bug Fixes

- preserve import statement boundaries in unused binding checks ([fcc40da](https://github.com/pickier/pickier/commit/fcc40da)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.89 ([9eb5c66](https://github.com/pickier/pickier/commit/9eb5c66)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.87...v0.1.88)

## 🐛 Bug Fixes

- preserve used arrow parameters in comparison blocks ([629c5b9](https://github.com/pickier/pickier/commit/629c5b9)) _(by Chris <chris@stacksjs.com>)_ ([pickier/pickier#1412](https://github.com/pickier/pickier/issues/1412), [zig-utils/zig-config#1](https://github.com/zig-utils/zig-config/issues/1), [pantry-pm/pantry#295](https://github.com/pantry-pm/pantry/issues/295))

## 🔧 Chores

- release v0.1.88 ([dd8d445](https://github.com/pickier/pickier/commit/dd8d445)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.86...v0.1.87)

## 🐛 Bug Fixes

- **format**: preserve export resolution and comment boundaries ([ae40bda](https://github.com/pickier/pickier/commit/ae40bda)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.87 ([c08635e](https://github.com/pickier/pickier/commit/c08635e)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.85...v0.1.86)

## 🐛 Bug Fixes

- use qualified release candidate recovery tooling ([23b7b65](https://github.com/pickier/pickier/commit/23b7b65)) _(by Chris <chris@stacksjs.com>)_ ([#1409](https://github.com/pickier/pickier/issues/1409), [stacksjs/bumpx#2018](https://github.com/stacksjs/bumpx/issues/2018))

## 🔧 Chores

- release v0.1.86 ([5870014](https://github.com/pickier/pickier/commit/5870014)) _(by Chris <chris@stacksjs.com>)_
- reconcile Pantry workspace dependency lock ([d7a5e97](https://github.com/pickier/pickier/commit/d7a5e97)) _(by Chris <chris@stacksjs.com>)_ ([#1409](https://github.com/pickier/pickier/issues/1409))

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.84...v0.1.85)

## 🐛 Bug Fixes

- **format**: hang the body of a line that ends at its arrow ([fe7d376](https://github.com/pickier/pickier/commit/fe7d376)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1369](https://github.com/pickier/pickier/issues/1369))
- **format**: indent a case body one level past its label ([81d6943](https://github.com/pickier/pickier/commit/81d6943)) _(by glennmichael123 <gtorregosa@gmail.com>)_

## 🔧 Chores

- release v0.1.85 ([47d5ede](https://github.com/pickier/pickier/commit/47d5ede)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.83...v0.1.84)

## 🐛 Bug Fixes

- preserve function bodies around nested template URLs ([420b077](https://github.com/pickier/pickier/commit/420b077)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.84 ([facad38](https://github.com/pickier/pickier/commit/facad38)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.82...v0.1.83)

## 🐛 Bug Fixes

- honor literal project-relative ignore paths ([fa942a7](https://github.com/pickier/pickier/commit/fa942a7)) _(by Chris <chris@stacksjs.com>)_ ([#1406](https://github.com/pickier/pickier/issues/1406))

## 🔧 Chores

- release v0.1.83 ([3695c95](https://github.com/pickier/pickier/commit/3695c95)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.81...v0.1.82)

## 🐛 Bug Fixes

- build the docs and package the extension again (#1403) ([3c3ed57](https://github.com/pickier/pickier/commit/3c3ed57)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1403](https://github.com/pickier/pickier/issues/1403))
- **lint**: keep --fix off lines a disable directive covers (#1395) ([32e4d88](https://github.com/pickier/pickier/commit/32e4d88)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1394](https://github.com/pickier/pickier/issues/1394), [#1395](https://github.com/pickier/pickier/issues/1395))

## ♻️ Code Refactoring

- **lint**: fix a file one way, not two (#1396) ([3bb2761](https://github.com/pickier/pickier/commit/3bb2761)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1396](https://github.com/pickier/pickier/issues/1396), [#1372](https://github.com/pickier/pickier/issues/1372))

## ✅ Tests

- **vscode**: make the extension's own suite pass, and run it (#1404) ([48d4bf6](https://github.com/pickier/pickier/commit/48d4bf6)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1404](https://github.com/pickier/pickier/issues/1404))

## 🔧 Chores

- release v0.1.82 ([542f781](https://github.com/pickier/pickier/commit/542f781)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **deps**: update dependency @babel/traverse to 8.0.10 (#1399) ([9dfffe7](https://github.com/pickier/pickier/commit/9dfffe7)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1399](https://github.com/pickier/pickier/issues/1399))
- **deps**: update dependency @babel/parser to 8.0.10 (#1398) ([0b36aa1](https://github.com/pickier/pickier/commit/0b36aa1)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1398](https://github.com/pickier/pickier/issues/1398))
- **deps**: update dependency @vscode/vsce to 4.1.0 (#1401) ([d6f4a22](https://github.com/pickier/pickier/commit/d6f4a22)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1401](https://github.com/pickier/pickier/issues/1401))
- **deps**: update dependency @vscode/test-electron to 3.1.0 (#1400) ([2312066](https://github.com/pickier/pickier/commit/2312066)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1400](https://github.com/pickier/pickier/issues/1400))
- **deps**: update all non-major dependencies (#1397) ([677edf2](https://github.com/pickier/pickier/commit/677edf2)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1397](https://github.com/pickier/pickier/issues/1397))
- **deps**: update all non-major dependencies (#1375) ([2cc436e](https://github.com/pickier/pickier/commit/2cc436e)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1375](https://github.com/pickier/pickier/issues/1375))

## Contributors

- _Glenn Michael Torregosa <gtorregosa@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.80...v0.1.81)

## 🐛 Bug Fixes

- retry internal lint failures instead of caching them ([4a9046b](https://github.com/pickier/pickier/commit/4a9046b)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.81 ([ec2bd1d](https://github.com/pickier/pickier/commit/ec2bd1d)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.79...v0.1.80)

## 🐛 Bug Fixes

- measure each synchronous rule's own execution ([c2c782b](https://github.com/pickier/pickier/commit/c2c782b)) _(by Chris <chris@stacksjs.com>)_
- rebuild release artifacts before idempotent publication ([7b440ae](https://github.com/pickier/pickier/commit/7b440ae)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.80 ([9da26bb](https://github.com/pickier/pickier/commit/9da26bb)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.78...v0.1.79)

## 🐛 Bug Fixes

- honor scoped shell directives in reproducible native builds ([3030467](https://github.com/pickier/pickier/commit/3030467)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.79 ([c0b49c3](https://github.com/pickier/pickier/commit/c0b49c3)) _(by Chris <chris@stacksjs.com>)_
- use published bumpx for ignored native caches ([472b244](https://github.com/pickier/pickier/commit/472b244)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.77...v0.1.78)

## 🐛 Bug Fixes

- **shell**: preserve multiline quoted content when linting and formatting ([5a427ff](https://github.com/pickier/pickier/commit/5a427ff)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.78 ([76d07e4](https://github.com/pickier/pickier/commit/76d07e4)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.76...v0.1.77)

## 🐛 Bug Fixes

- publish with the verified Pantry transport recovery ([fb72d17](https://github.com/pickier/pickier/commit/fb72d17)) _(by Chris <chris@stacksjs.com>)_
- keep compiler-managed Zig packages outside source linting ([e1dbcf7](https://github.com/pickier/pickier/commit/e1dbcf7)) _(by Chris <chris@stacksjs.com>)_

## 🔧 Chores

- release v0.1.77 ([a551ceb](https://github.com/pickier/pickier/commit/a551ceb)) _(by Chris <chris@stacksjs.com>)_
- use the qualified release source guard ([196b404](https://github.com/pickier/pickier/commit/196b404)) _(by Chris <chris@stacksjs.com>)_
- **deps**: update dependency jsdom to 30.1.3 (updated) (#1360) ([61a8eba](https://github.com/pickier/pickier/commit/61a8eba)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1360](https://github.com/pickier/pickier/issues/1360), [#1360](https://github.com/pickier/pickier/issues/1360))

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.75...v0.1.76)

## 🐛 Bug Fixes

- **no-unused-vars**: read a callback's own parameters after strings on its line ([a8ef645](https://github.com/pickier/pickier/commit/a8ef645)) _(by Chris <chris@stacksjs.com>)_

## 🧹 Chores

- release v0.1.76 ([7394136](https://github.com/pickier/pickier/commit/7394136)) _(by Chris <chris@stacksjs.com>)_

## Contributors

- _Chris <chris@stacksjs.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.74...v0.1.75)

## 🐛 Bug Fixes

- **lint**: recognize variable references on their declaration line ([4926815](https://github.com/pickier/pickier/commit/4926815)) _(by Chris <chris@stacksjs.com>)_

## 🧹 Chores

- release v0.1.75 ([a444007](https://github.com/pickier/pickier/commit/a444007)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.73...v0.1.74)

## 🚀 Features

- **cache**: --cache-location, with entries a fresh checkout can reuse ([68dad37](https://github.com/pickier/pickier/commit/68dad37)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.74 ([0d77770](https://github.com/pickier/pickier/commit/0d77770)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.71...v0.1.72)

## 🐛 Bug Fixes

- **format**: read a brace-less condition as code, not as text (#1387) ([a38ce82](https://github.com/pickier/pickier/commit/a38ce82)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1387](https://github.com/pickier/pickier/issues/1387), [#1387](https://github.com/pickier/pickier/issues/1387), [#1383](https://github.com/pickier/pickier/issues/1383))
- **format**: keep the direction of an aliased import (#1385) ([47fba99](https://github.com/pickier/pickier/commit/47fba99)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1385](https://github.com/pickier/pickier/issues/1385), [#1385](https://github.com/pickier/pickier/issues/1385))
- **format**: indent a chain's callback from its own line, and keep an import's comment with it (#1384) ([52c8ea3](https://github.com/pickier/pickier/commit/52c8ea3)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1384](https://github.com/pickier/pickier/issues/1384), [#1384](https://github.com/pickier/pickier/issues/1384))
- **format**: a backtick in a regex opens no template, and yaml keeps its comments (#1383) ([de0ab73](https://github.com/pickier/pickier/commit/de0ab73)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1383](https://github.com/pickier/pickier/issues/1383), [#1383](https://github.com/pickier/pickier/issues/1383))
- **cli**: format writes only when asked, and each sub-command reaches its mode (#1382) ([186861b](https://github.com/pickier/pickier/commit/186861b)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1382](https://github.com/pickier/pickier/issues/1382), [#1382](https://github.com/pickier/pickier/issues/1382))
- a lint run that crashes, and two rules reading text as code (#1379, #1380) (#1381) ([bed9356](https://github.com/pickier/pickier/commit/bed9356)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1379](https://github.com/pickier/pickier/issues/1379), [#1380](https://github.com/pickier/pickier/issues/1380), [#1380](https://github.com/pickier/pickier/issues/1380), [#1379](https://github.com/pickier/pickier/issues/1379), [#1380](https://github.com/pickier/pickier/issues/1380), [#1381](https://github.com/pickier/pickier/issues/1381), [#1379](https://github.com/pickier/pickier/issues/1379), [#1380](https://github.com/pickier/pickier/issues/1380), [#1381](https://github.com/pickier/pickier/issues/1381), [#1379](https://github.com/pickier/pickier/issues/1379), [#1380](https://github.com/pickier/pickier/issues/1380), [#1380](https://github.com/pickier/pickier/issues/1380))

## 📚 Documentation

- **zig**: say what the Zig formatter does to real code (#1386) ([c565282](https://github.com/pickier/pickier/commit/c565282)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1386](https://github.com/pickier/pickier/issues/1386), [#1386](https://github.com/pickier/pickier/issues/1386))

## 🧹 Chores

- release v0.1.72 ([6ca9872](https://github.com/pickier/pickier/commit/6ca9872)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **deps**: update dependency happy-dom to 21.0.1 (#1378) ([fc9d918](https://github.com/pickier/pickier/commit/fc9d918)) _(by [github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>](https://github.com/github-actions[bot]))_ ([#1378](https://github.com/pickier/pickier/issues/1378), [#1378](https://github.com/pickier/pickier/issues/1378))

## Contributors

- _Glenn Michael Torregosa <gtorregosa@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.70...v0.1.71)

## 🐛 Bug Fixes

- retain function body positions when checking unused parameters ([5764e68](https://github.com/pickier/pickier/commit/5764e68)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.71 ([2886117](https://github.com/pickier/pickier/commit/2886117)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.69...v0.1.70)

## 🐛 Bug Fixes

- preserve continued shell headers and deferred trap expansion ([bad4480](https://github.com/pickier/pickier/commit/bad4480)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.70 ([2c3a573](https://github.com/pickier/pickier/commit/2c3a573)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.68...v0.1.69)

## 🚀 Features

- **native**: run the ported rules natively alongside TypeScript for the rest ([8663423](https://github.com/pickier/pickier/commit/8663423)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: port pickier/sort-exports to the native engine ([9a2a5cb](https://github.com/pickier/pickier/commit/9a2a5cb)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: port no-new, no-regex-spaces and prefer-global/{buffer,process} to the native engine ([00fd1ad](https://github.com/pickier/pickier/commit/00fd1ad)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: port no-multi-spaces, no-multiple-empty-lines and no-trailing-spaces to the native engine ([eab2193](https://github.com/pickier/pickier/commit/eab2193)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: port the lexer, no-unused-vars, no-unused-imports and no-top-level-await to the native engine ([107b914](https://github.com/pickier/pickier/commit/107b914)) _(by Chris <chrisbreuer93@gmail.com>)_
- **native**: mark prefer-const and prefer-template verified ([ad297e2](https://github.com/pickier/pickier/commit/ad297e2)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: native general/prefer-const and general/prefer-template ([58828aa](https://github.com/pickier/pickier/commit/58828aa)) _(by Chris <chrisbreuer93@gmail.com>)_
- **native**: mark the three regexp rules verified ([3e41af6](https://github.com/pickier/pickier/commit/3e41af6)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: native ports of the three regexp rules ([78cdda9](https://github.com/pickier/pickier/commit/78cdda9)) _(by Chris <chrisbreuer93@gmail.com>)_
- **native**: mark the built-in checks and six plugin rules verified ([8b6069b](https://github.com/pickier/pickier/commit/8b6069b)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: port the built-in checks and disable directives to the native engine ([2f3ba18](https://github.com/pickier/pickier/commit/2f3ba18)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: native brace-style, max-statements-per-line, import and tailwind rules ([d7d843c](https://github.com/pickier/pickier/commit/d7d843c)) _(by Chris <chrisbreuer93@gmail.com>)_
- ship the native lint engine and hand it TS/JS files when it can ([0a80bfd](https://github.com/pickier/pickier/commit/0a80bfd)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: JavaScript string helpers for the native ports; decline shell scripts ([4d8ae00](https://github.com/pickier/pickier/commit/4d8ae00)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: native lint engine scaffold with a TypeScript parity harness ([345abb5](https://github.com/pickier/pickier/commit/345abb5)) _(by Chris <chrisbreuer93@gmail.com>)_
- **lint**: --cache keeps results for files that have not changed ([4c2f9e9](https://github.com/pickier/pickier/commit/4c2f9e9)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🐛 Bug Fixes

- respect lexical boundaries in statement and regex rules ([0821be5](https://github.com/pickier/pickier/commit/0821be5)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: stop --fix and format from rewriting docs ([adb4748](https://github.com/pickier/pickier/commit/adb4748)) _(by Chris <chrisbreuer93@gmail.com>)_
- **build**: clear the previous build's output before building ([b381642](https://github.com/pickier/pickier/commit/b381642)) _(by Chris <chrisbreuer93@gmail.com>)_
- **native**: fall back to TypeScript when the engine cannot start ([8476144](https://github.com/pickier/pickier/commit/8476144)) _(by Chris <chrisbreuer93@gmail.com>)_
- **consistent-list-newline**: flag inconsistent lists, not every multi-line one ([059324d](https://github.com/pickier/pickier/commit/059324d)) _(by Chris <chrisbreuer93@gmail.com>)_
- **directives**: a plugin-prefixed name suppresses a rule that reports a bare id ([ae8b332](https://github.com/pickier/pickier/commit/ae8b332)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: changelog versions are their own sections at every heading level ([06c3582](https://github.com/pickier/pickier/commit/06c3582)) _(by Chris <chrisbreuer93@gmail.com>)_
- **glob**: lint every file named outright, not just the first ([34e4118](https://github.com/pickier/pickier/commit/34e4118)) _(by Chris <chrisbreuer93@gmail.com>)_
- **import-named**: resolve directory imports to their index file ([1ca4801](https://github.com/pickier/pickier/commit/1ca4801)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: count invalid UTF-8 as Bun decodes it, and run every port's unit tests ([d6cba12](https://github.com/pickier/pickier/commit/d6cba12)) _(by Chris <chrisbreuer93@gmail.com>)_
- **config**: only skip bunfig when no name it loads is present ([be96ea4](https://github.com/pickier/pickier/commit/be96ea4)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: detect Debug builds without Zig 0.17's deprecated alias ([17eae9c](https://github.com/pickier/pickier/commit/17eae9c)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: a second format pass never changes the final newlines ([1983f31](https://github.com/pickier/pickier/commit/1983f31)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: match the TS formatter on markdown and non-code files ([6dfe4d8](https://github.com/pickier/pickier/commit/6dfe4d8)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: build with Zig 0.16 and 0.17-dev ([4990860](https://github.com/pickier/pickier/commit/4990860)) _(by Chris <chrisbreuer93@gmail.com>)_
- **cli**: honor --ext on the fast path ([e6265be](https://github.com/pickier/pickier/commit/e6265be)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: leave markdown code blocks and hard line breaks alone ([80d0598](https://github.com/pickier/pickier/commit/80d0598)) _(by Chris <chrisbreuer93@gmail.com>)_

## ⚡ Performance Improvements

- **consistent-list-newline**: stay linear on large files ([5c451e0](https://github.com/pickier/pickier/commit/5c451e0)) _(by Chris <chrisbreuer93@gmail.com>)_
- **build**: load bunfig's crypto, zlib and stream imports on first use ([f7283eb](https://github.com/pickier/pickier/commit/f7283eb)) _(by Chris <chrisbreuer93@gmail.com>)_
- **native**: compact wire format and the full verified rule set ([ee4f6ff](https://github.com/pickier/pickier/commit/ee4f6ff)) _(by Chris <chrisbreuer93@gmail.com>)_
- **lint**: faster cold starts, no quadratic rules, and worker threads ([6e7a483](https://github.com/pickier/pickier/commit/6e7a483)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: run the TypeScript pass on one array, without indentation ([9492e17](https://github.com/pickier/pickier/commit/9492e17)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: split markdown lines without copying CRLF documents ([1b08f75](https://github.com/pickier/pickier/commit/1b08f75)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: cut per-line work in the code formatter ([3f6fc33](https://github.com/pickier/pickier/commit/3f6fc33)) _(by Chris <chrisbreuer93@gmail.com>)_
- **config**: skip bunfig when there is no config to find ([386d1bc](https://github.com/pickier/pickier/commit/386d1bc)) _(by Chris <chrisbreuer93@gmail.com>)_

## 📚 Documentation

- undo the formatter damage, and set CI up with pantry ([1b336cb](https://github.com/pickier/pickier/commit/1b336cb)) _(by Chris <chrisbreuer93@gmail.com>)_
- the native lint engine and its environment variables ([182b93f](https://github.com/pickier/pickier/commit/182b93f)) _(by Chris <chrisbreuer93@gmail.com>)_
- **bench**: numbers from the native lint engine, Bun 1.4.2 and Node 26 ([5be9c3d](https://github.com/pickier/pickier/commit/5be9c3d)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🤖 Continuous Integration

- pantry action v0.11.74 ([8fb52ad](https://github.com/pickier/pickier/commit/8fb52ad)) _(by Chris <chrisbreuer93@gmail.com>)_
- pantry action that only runs the JS install on a cache hit ([03bdae8](https://github.com/pickier/pickier/commit/03bdae8)) _(by Chris <chrisbreuer93@gmail.com>)_
- pantry action that installs each toolchain once ([9ab2722](https://github.com/pickier/pickier/commit/9ab2722)) _(by Chris <chrisbreuer93@gmail.com>)_
- Bun ^1.4.2, and the pantry action with its cache-hit fix ([30d9878](https://github.com/pickier/pickier/commit/30d9878)) _(by Chris <chrisbreuer93@gmail.com>)_
- set up every job with pantry ([7136f7d](https://github.com/pickier/pickier/commit/7136f7d)) _(by Chris <chrisbreuer93@gmail.com>)_
- build and check the native engine on every push ([8e3c0f7](https://github.com/pickier/pickier/commit/8e3c0f7)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.69 ([fe43e29](https://github.com/pickier/pickier/commit/fe43e29)) _(by Chris <chrisbreuer93@gmail.com>)_
- **lint**: explain why the reference-link regex cannot backtrack ([d1f44f2](https://github.com/pickier/pickier/commit/d1f44f2)) _(by Chris <chrisbreuer93@gmail.com>)_
- **bench**: time Pickier on one thread against oxfmt --threads=1 on mdn/content ([a2393da](https://github.com/pickier/pickier/commit/a2393da)) _(by Chris <chrisbreuer93@gmail.com>)_
- **zig**: parity --rule switches on a rule that is off by default ([5efc32d](https://github.com/pickier/pickier/commit/5efc32d)) _(by Chris <chrisbreuer93@gmail.com>)_
- **bench**: pinned competitor versions, verified CLIs and a whole-project lint group ([61bb5cc](https://github.com/pickier/pickier/commit/61bb5cc)) _(by Chris <chrisbreuer93@gmail.com>)_

## bench

- markdown vs oxfmt and Prettier, and fair formatter comparisons ([302e022](https://github.com/pickier/pickier/commit/302e022)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.67...v0.1.68)

## 🐛 Bug Fixes

- **prefer-const**: count a reassignment written before the declaration ([465c540](https://github.com/pickier/pickier/commit/465c540)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.68 ([2bdeb89](https://github.com/pickier/pickier/commit/2bdeb89)) _(by Chris <chrisbreuer93@gmail.com>)_
- release with @stacksjs/bumpx by name, not whatever npm calls bumpx ([f09e7f5](https://github.com/pickier/pickier/commit/f09e7f5)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.66...v0.1.67)

## 🐛 Bug Fixes

- one shared lexer, so prose in a comment is never read as code ([a17bd8d](https://github.com/pickier/pickier/commit/a17bd8d)) _(by Chris <chrisbreuer93@gmail.com>)_ ([#1377](https://github.com/pickier/pickier/issues/1377))

## 🧹 Chores

- release v0.1.67 ([8694d4a](https://github.com/pickier/pickier/commit/8694d4a)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.65...v0.1.66)

## 🚀 Features

- fixText, the fixes `--fix` writes, for text in memory ([1262ecc](https://github.com/pickier/pickier/commit/1262ecc)) _(by Chris <chrisbreuer93@gmail.com>)_ ([#2020](https://github.com/pickier/pickier/issues/2020))

## 🧹 Chores

- release v0.1.66 ([ae5d3c8](https://github.com/pickier/pickier/commit/ae5d3c8)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.64...v0.1.65)

## 🐛 Bug Fixes

- **no-unused-imports**: do not read `imports.push(…)` as an import statement ([2291418](https://github.com/pickier/pickier/commit/2291418)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.65 ([c46708b](https://github.com/pickier/pickier/commit/c46708b)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.63...v0.1.64)

## 🚀 Features

- **no-unused-imports**: report imports nothing uses ([360ee7e](https://github.com/pickier/pickier/commit/360ee7e)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.64 ([90bfd47](https://github.com/pickier/pickier/commit/90bfd47)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.62...v0.1.63)

## 🐛 Bug Fixes

- **no-unused-vars**: stop reporting parameters of overload signatures ([1a34991](https://github.com/pickier/pickier/commit/1a34991)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.63 ([9a0b386](https://github.com/pickier/pickier/commit/9a0b386)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.61...v0.1.62)

## 🧪 Tests

- stop the suite loading the repo's own pickier config ([3a1d091](https://github.com/pickier/pickier/commit/3a1d091)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.62 ([f80d5b1](https://github.com/pickier/pickier/commit/f80d5b1)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.60...v0.1.61)

## 🐛 Bug Fixes

- **config**: a rule turned off in `rules` was never actually turned off ([897e0a5](https://github.com/pickier/pickier/commit/897e0a5)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.61 ([3851ac7](https://github.com/pickier/pickier/commit/3851ac7)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.59...v0.1.60)

## 🐛 Bug Fixes

- **prefer-const**: `??=` reassigns, and --fix was breaking code that did ([0c2dee1](https://github.com/pickier/pickier/commit/0c2dee1)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.60 ([58e8ac2](https://github.com/pickier/pickier/commit/58e8ac2)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.58...v0.1.59)

## 🐛 Bug Fixes

- **regexp**: an escaped asterisk is a character, not a quantifier ([d0b24e8](https://github.com/pickier/pickier/commit/d0b24e8)) _(by Chris <chrisbreuer93@gmail.com>)_
- **pkg**: point types at the declaration the build emits ([9ccb29a](https://github.com/pickier/pickier/commit/9ccb29a)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.59 ([99f33c8](https://github.com/pickier/pickier/commit/99f33c8)) _(by Chris <chrisbreuer93@gmail.com>)_
- **deps**: dtsx 0.11.10 ([eb86671](https://github.com/pickier/pickier/commit/eb86671)) _(by Chris <chrisbreuer93@gmail.com>)_
- **deps**: dtsx 0.11.8, for declarations that parse ([3458e8f](https://github.com/pickier/pickier/commit/3458e8f)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.57...v0.1.58)

## 🐛 Bug Fixes

- **no-unused-vars**: a function type wrapped in its own parentheses ([424a736](https://github.com/pickier/pickier/commit/424a736)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.58 ([b4b5072](https://github.com/pickier/pickier/commit/b4b5072)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.56...v0.1.57)

## 🐛 Bug Fixes

- **no-unused-vars**: a template literal nested inside another one ([c88d61b](https://github.com/pickier/pickier/commit/c88d61b)) _(by Chris <chrisbreuer93@gmail.com>)_
- **no-unused-vars**: a union written across lines inside a generic ([f58840d](https://github.com/pickier/pickier/commit/f58840d)) _(by Chris <chrisbreuer93@gmail.com>)_

## 🧹 Chores

- release v0.1.57 ([567454a](https://github.com/pickier/pickier/commit/567454a)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.55...v0.1.56)

## 🐛 Bug Fixes

- **lint**: gate --fix rewrites on the same conditions as the scan (#1372, #1373) ([ffbd0e1](https://github.com/pickier/pickier/commit/ffbd0e1)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1372](https://github.com/pickier/pickier/issues/1372), [#1373](https://github.com/pickier/pickier/issues/1373), [#1372](https://github.com/pickier/pickier/issues/1372), [#1373](https://github.com/pickier/pickier/issues/1373), [#1372](https://github.com/pickier/pickier/issues/1372), [#1373](https://github.com/pickier/pickier/issues/1373))

## 🧹 Chores

- release v0.1.56 ([e3b801c](https://github.com/pickier/pickier/commit/e3b801c)) _(by glennmichael123 <gtorregosa@gmail.com>)_

## Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.54...v0.1.55)

## 🧹 Chores

- release v0.1.55 ([98322dc](https://github.com/pickier/pickier/commit/98322dc)) _(by Chris <chrisbreuer93@gmail.com>)_
- clear the repository's own lint findings ([1a1d0da](https://github.com/pickier/pickier/commit/1a1d0da)) _(by Chris <chrisbreuer93@gmail.com>)_

## Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.53...v0.1.54)

### 🐛 Bug Fixes

- **markdown**: exclude whitespace-flanked asterisks from emphasis-style ([e85679a](https://github.com/pickier/pickier/commit/e85679a)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.54 ([14fc58e](https://github.com/pickier/pickier/commit/14fc58e)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.52...v0.1.53)

### 🐛 Bug Fixes

- **lint**: respect regex and template literal boundaries ([c5564ad](https://github.com/pickier/pickier/commit/c5564ad)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.53 ([03629ce](https://github.com/pickier/pickier/commit/03629ce)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.51...v0.1.52)

### 🐛 Bug Fixes

- never lint node_modules, whatever the config says ([b20b466](https://github.com/pickier/pickier/commit/b20b466)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.52 ([6e3b7e6](https://github.com/pickier/pickier/commit/6e3b7e6)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.50...v0.1.51)

### 🐛 Bug Fixes

- **no-unused-vars**: a regex may follow an arrow ([8a0b9dd](https://github.com/pickier/pickier/commit/8a0b9dd)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: three false positives that fire on ordinary prose ([a223bef](https://github.com/pickier/pickier/commit/a223bef)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.51 ([426a7ed](https://github.com/pickier/pickier/commit/426a7ed)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.49...v0.1.50)

### 🐛 Bug Fixes

- **markdown**: match GitHub's slug when punctuation leaves double spaces ([abc6348](https://github.com/pickier/pickier/commit/abc6348)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.50 ([e942511](https://github.com/pickier/pickier/commit/e942511)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.48...v0.1.49)

### 🐛 Bug Fixes

- **no-unused-vars**: a regex literal is not a comment ([445361e](https://github.com/pickier/pickier/commit/445361e)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: strong-style read inside inline code spans ([f541260](https://github.com/pickier/pickier/commit/f541260)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.49 ([4292d54](https://github.com/pickier/pickier/commit/4292d54)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.47...v0.1.48)

### 🐛 Bug Fixes

- **no-unused-vars**: a type predicate is a return type, not a parameter ([571c55f](https://github.com/pickier/pickier/commit/571c55f)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.48 ([efb4ee7](https://github.com/pickier/pickier/commit/efb4ee7)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.46...v0.1.47)

### 🐛 Bug Fixes

- **no-unused-vars**: a declaration can be used above where it is written ([5c504c3](https://github.com/pickier/pickier/commit/5c504c3)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.47 ([068da62](https://github.com/pickier/pickier/commit/068da62)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.45...v0.1.46)

### 🐛 Bug Fixes

- **no-unused-vars**: a multi-line generic return type is still the return type ([fb87c7a](https://github.com/pickier/pickier/commit/fb87c7a)) _(by Chris <chrisbreuer93@gmail.com>)_
- **no-unused-vars**: an apostrophe in a comment is prose, not a quote ([93faded](https://github.com/pickier/pickier/commit/93faded)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.46 ([256a2ad](https://github.com/pickier/pickier/commit/256a2ad)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.44...v0.1.45)

### 🐛 Bug Fixes

- **no-unused-vars**: find the body past a union of object return types ([8b73712](https://github.com/pickier/pickier/commit/8b73712)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.45 ([099c43c](https://github.com/pickier/pickier/commit/099c43c)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.43...v0.1.44)

### 🐛 Bug Fixes

- **config**: ignore storage/cloud, the deploy's machine-local state ([5021d22](https://github.com/pickier/pickier/commit/5021d22)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.44 ([50f607d](https://github.com/pickier/pickier/commit/50f607d)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.42...v0.1.43)

### 🐛 Bug Fixes

- **fix**: never rewrite JavaScript syntax inside a template literal ([39a6c80](https://github.com/pickier/pickier/commit/39a6c80)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.43 ([ddebea6](https://github.com/pickier/pickier/commit/ddebea6)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.41...v0.1.42)

### 🐛 Bug Fixes

- **prefer-const**: stop rewriting code inside template literals ([47fa74b](https://github.com/pickier/pickier/commit/47fa74b)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.42 ([c8cf173](https://github.com/pickier/pickier/commit/c8cf173)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.40...v0.1.41)

### 🚀 Features

- **format**: preserve established code indentation ([fbbacce](https://github.com/pickier/pickier/commit/fbbacce)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🐛 Bug Fixes

- **config**: ignore Stacks' machine-local build state ([99de5ea](https://github.com/pickier/pickier/commit/99de5ea)) _(by Chris <chrisbreuer93@gmail.com>)_
- **package**: declare cli runtime dependencies ([95de532](https://github.com/pickier/pickier/commit/95de532)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: retain indented template prefixes ([33557a5](https://github.com/pickier/pickier/commit/33557a5)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: trim transformed code lines ([5d03dd7](https://github.com/pickier/pickier/commit/5d03dd7)) _(by Chris <chrisbreuer93@gmail.com>)_

### 📚 Documentation

- link the community as stacksjs.com/discord ([d583436](https://github.com/pickier/pickier/commit/d583436)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.41 ([afc68f4](https://github.com/pickier/pickier/commit/afc68f4)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.39...v0.1.40)

### 🐛 Bug Fixes

- **sort-tailwind-classes**: never autofix concatenated class attributes ([2cf413f](https://github.com/pickier/pickier/commit/2cf413f)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.40 ([9417487](https://github.com/pickier/pickier/commit/9417487)) _(by Chris <chrisbreuer93@gmail.com>)_
- **deps**: declare bun ^1.3.14 in deps.yaml ([c416245](https://github.com/pickier/pickier/commit/c416245)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.37...v0.1.38)

### 🚀 Features

- **format**: report unformatted files in check mode ([1f20ba0](https://github.com/pickier/pickier/commit/1f20ba0)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🐛 Bug Fixes

- **node**: make prefer-global/process match its name and docs ([b69e1c9](https://github.com/pickier/pickier/commit/b69e1c9)) _(by Chris <chrisbreuer93@gmail.com>)_
- **node**: make prefer-global/buffer match its name and docs ([24cddf7](https://github.com/pickier/pickier/commit/24cddf7)) _(by Chris <chrisbreuer93@gmail.com>)_
- **publint**: flag local deps in optional and peer dependencies too ([bb73a2f](https://github.com/pickier/pickier/commit/bb73a2f)) _(by Chris <chrisbreuer93@gmail.com>)_
- **ts**: report the correct column for later || in prefer-nullish-coalescing ([660883f](https://github.com/pickier/pickier/commit/660883f)) _(by Chris)_
- **markdown**: use CommonMark fence tracking in no-bare-urls ([f9789b6](https://github.com/pickier/pickier/commit/f9789b6)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: use CommonMark fence tracking in no-space-in-emphasis ([e124f02](https://github.com/pickier/pickier/commit/e124f02)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: use CommonMark fence tracking in no-space-in-code ([e8b74da](https://github.com/pickier/pickier/commit/e8b74da)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: use CommonMark fence tracking in ul-style ([ce7a79b](https://github.com/pickier/pickier/commit/ce7a79b)) _(by Chris <chrisbreuer93@gmail.com>)_
- **regexp**: recognize the ES2024 v flag in no-unused-capturing-group ([de0275f](https://github.com/pickier/pickier/commit/de0275f)) _(by Chris <chrisbreuer93@gmail.com>)_
- **style**: stop arrow-spacing fixer corrupting => inside strings and comments ([b3066e5](https://github.com/pickier/pickier/commit/b3066e5)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: CommonMark fence tracking in emphasis-style check ([faad93b](https://github.com/pickier/pickier/commit/faad93b)) _(by Chris <chrisbreuer93@gmail.com>)_
- **shell**: heredoc-indent no longer matches << in strings or here-strings ([ae39d81](https://github.com/pickier/pickier/commit/ae39d81)) _(by Chris <chrisbreuer93@gmail.com>)_
- **shell**: string-aware heredoc tracking in quote-variables ([e736da4](https://github.com/pickier/pickier/commit/e736da4)) _(by Chris <chrisbreuer93@gmail.com>)_
- **shell**: make no-broken-redirect string-aware ([2ade4b2](https://github.com/pickier/pickier/commit/2ade4b2)) _(by Chris <chrisbreuer93@gmail.com>)_
- **shell**: no-trailing-whitespace heredoc handling in check and fix ([ecf30ad](https://github.com/pickier/pickier/commit/ecf30ad)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: stop << inside strings freezing shell formatting ([fb01d20](https://github.com/pickier/pickier/commit/fb01d20)) _(by Chris <chrisbreuer93@gmail.com>)_
- **shell**: recognize quoted heredoc delimiters in heredocDelimiter ([1d8f467](https://github.com/pickier/pickier/commit/1d8f467)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: stop code-fence-style treating fence content as fences ([c6e73cd](https://github.com/pickier/pickier/commit/c6e73cd)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: keep no-hard-tabs fixer out of fenced code ([15b84c0](https://github.com/pickier/pickier/commit/15b84c0)) _(by Chris <chrisbreuer93@gmail.com>)_
- **style**: stop dot-location rewriting multi-line template literals ([5f9740d](https://github.com/pickier/pickier/commit/5f9740d)) _(by Chris <chrisbreuer93@gmail.com>)_
- **quality**: detect empty blocks that contain only blank lines ([da33995](https://github.com/pickier/pickier/commit/da33995)) _(by Chris <chrisbreuer93@gmail.com>)_
- **general**: report prefer-const column at the declared identifier ([222207a](https://github.com/pickier/pickier/commit/222207a)) _(by Chris <chrisbreuer93@gmail.com>)_
- **lint**: report no-cond-assign at the condition paren ([56e8a0d](https://github.com/pickier/pickier/commit/56e8a0d)) _(by Chris <chrisbreuer93@gmail.com>)_
- **lint**: handle escaped backslashes when tracking string state ([23646e9](https://github.com/pickier/pickier/commit/23646e9)) _(by Chris <chrisbreuer93@gmail.com>)_
- **lint**: require a path separator in project-root prefix checks ([c9b373e](https://github.com/pickier/pickier/commit/c9b373e)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: keep no-trailing-punctuation fixer out of fenced code ([c642276](https://github.com/pickier/pickier/commit/c642276)) _(by Chris <chrisbreuer93@gmail.com>)_
- **spell**: honor minWordLength values below 3 ([8d2dd3f](https://github.com/pickier/pickier/commit/8d2dd3f)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: treat leading ] in regex character class as literal ([384b824](https://github.com/pickier/pickier/commit/384b824)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: stop // inside strings from masking later quote issues ([7e6403d](https://github.com/pickier/pickier/commit/7e6403d)) _(by Chris <chrisbreuer93@gmail.com>)_
- **format**: never rewrite string contents when converting quote style ([29e98b5](https://github.com/pickier/pickier/commit/29e98b5)) _(by Chris <chrisbreuer93@gmail.com>)_

### ⚡ Performance Improvements

- **publint**: strip block comments with a linear character class ([918f117](https://github.com/pickier/pickier/commit/918f117)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.38 ([27fd2f9](https://github.com/pickier/pickier/commit/27fd2f9)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.36...v0.1.37)

### 🐛 Bug Fixes

- **markdown**: don't treat fenced code lines as ATX headings/blockquotes ([7b55704](https://github.com/pickier/pickier/commit/7b55704)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.37 ([afe39cf](https://github.com/pickier/pickier/commit/afe39cf)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.35...v0.1.36)

### 🚀 Features

- **markdown**: add inline-code-aware text helpers ([3fe0d17](https://github.com/pickier/pickier/commit/3fe0d17)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🐛 Bug Fixes

- **markdown**: keep list items attached to indented continuation lines ([4a40cad](https://github.com/pickier/pickier/commit/4a40cad)) _(by Chris <chrisbreuer93@gmail.com>)_
- **markdown**: stop emphasis fixers corrupting code spans and adjacent spans ([62b7ead](https://github.com/pickier/pickier/commit/62b7ead)) _(by Chris <chrisbreuer93@gmail.com>)_
- eliminate comment false-positives (template interpolation + decl comment strip) ([41f9a38](https://github.com/pickier/pickier/commit/41f9a38)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧪 Tests

- **markdown**: cover inline-code helpers and autofix corruption regressions ([5c3a3d5](https://github.com/pickier/pickier/commit/5c3a3d5)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.36 ([46cbcf3](https://github.com/pickier/pickier/commit/46cbcf3)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.34...v0.1.35)

### 🐛 Bug Fixes

- **format**: stop corrupting regexes, generics, compound assignments, comments, and imports (#1369) ([df07ad2](https://github.com/pickier/pickier/commit/df07ad2)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1369](https://github.com/pickier/pickier/issues/1369), [#1369](https://github.com/pickier/pickier/issues/1369))

### 🧹 Chores

- release v0.1.35 ([fc520db](https://github.com/pickier/pickier/commit/fc520db)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.33...v0.1.34)

### 🐛 Bug Fixes

- **format**: mask nested templates inside ${...} interpolations (#1365) ([3a99b94](https://github.com/pickier/pickier/commit/3a99b94)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1365](https://github.com/pickier/pickier/issues/1365), [#1365](https://github.com/pickier/pickier/issues/1365))

### 🧪 Tests

- **format**: lock in #1366 nested-interpolation example as regression (#1367) ([074c71b](https://github.com/pickier/pickier/commit/074c71b)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1366](https://github.com/pickier/pickier/issues/1366), [#1367](https://github.com/pickier/pickier/issues/1367), [#1366](https://github.com/pickier/pickier/issues/1366), [#1367](https://github.com/pickier/pickier/issues/1367))

### 🧹 Chores

- release v0.1.34 ([d7987af](https://github.com/pickier/pickier/commit/d7987af)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Glenn Michael Torregosa <gtorregosa@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.32...v0.1.33)

### 🐛 Bug Fixes

- **format**: preserve trailing whitespace on template opening line (#1361) (#1364) ([077e0e5](https://github.com/pickier/pickier/commit/077e0e5)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1361](https://github.com/pickier/pickier/issues/1361), [#1364](https://github.com/pickier/pickier/issues/1364), [#1361](https://github.com/pickier/pickier/issues/1361), [#1364](https://github.com/pickier/pickier/issues/1364))
- **format**: preserve multi-line template literal contents (#1361) (#1363) ([63a7a46](https://github.com/pickier/pickier/commit/63a7a46)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_ ([#1361](https://github.com/pickier/pickier/issues/1361), [#1363](https://github.com/pickier/pickier/issues/1363), [#1361](https://github.com/pickier/pickier/issues/1361), [#1363](https://github.com/pickier/pickier/issues/1363))
- **scripts**: stop double-generating CHANGELOG on release ([fc0e6a9](https://github.com/pickier/pickier/commit/fc0e6a9)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_

### 🤖 Continuous Integration

- **buddy-bot**: add daily cleanup cron to workflow ([d813ea9](https://github.com/pickier/pickier/commit/d813ea9)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_

### 🧹 Chores

- release v0.1.33 ([5c2e908](https://github.com/pickier/pickier/commit/5c2e908)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **deps**: refresh bun.lock to pick up buddy-bot 0.9.20 ([fd34acb](https://github.com/pickier/pickier/commit/fd34acb)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Glenn Michael Torregosa <gtorregosa@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.31...v0.1.32)

### 🐛 Bug Fixes

- **release**: publish pickier from package directory ([30907c9](https://github.com/pickier/pickier/commit/30907c9)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.32 ([7ccefe0](https://github.com/pickier/pickier/commit/7ccefe0)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.31...HEAD)

### 🐛 Bug Fixes

- **release**: publish pickier from package directory ([30907c9](https://github.com/pickier/pickier/commit/30907c9)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.30...v0.1.31)

### 🐛 Bug Fixes

- **no-unused-vars**: handle regexes in template expressions ([9edeb86](https://github.com/pickier/pickier/commit/9edeb86)) _(by Chris <chrisbreuer93@gmail.com>)_
- **release**: publish pickier package workspace ([5ffd457](https://github.com/pickier/pickier/commit/5ffd457)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.31 ([d5dd891](https://github.com/pickier/pickier/commit/d5dd891)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.30...HEAD)

### 🐛 Bug Fixes

- **no-unused-vars**: handle regexes in template expressions ([9edeb86](https://github.com/pickier/pickier/commit/9edeb86)) _(by Chris <chrisbreuer93@gmail.com>)_
- **release**: publish pickier package workspace ([5ffd457](https://github.com/pickier/pickier/commit/5ffd457)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.29...v0.1.30)

### 🐛 Bug Fixes

- **no-unused-vars**: track typed arrow expression bodies ([9a2db06](https://github.com/pickier/pickier/commit/9a2db06)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🤖 Continuous Integration

- **buddy-bot**: regenerate workflow from current template ([28c1d85](https://github.com/pickier/pickier/commit/28c1d85)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🧹 Chores

- release v0.1.30 ([d03dd17](https://github.com/pickier/pickier/commit/d03dd17)) _(by Chris <chrisbreuer93@gmail.com>)_
- use released gitlint ([2cdec76](https://github.com/pickier/pickier/commit/2cdec76)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.29...HEAD)

### 🐛 Bug Fixes

- **no-unused-vars**: track typed arrow expression bodies ([9a2db06](https://github.com/pickier/pickier/commit/9a2db06)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🤖 Continuous Integration

- **buddy-bot**: regenerate workflow from current template ([28c1d85](https://github.com/pickier/pickier/commit/28c1d85)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🧹 Chores

- use released gitlint ([2cdec76](https://github.com/pickier/pickier/commit/2cdec76)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.28...v0.1.29)

### 🐛 Bug Fixes

- **deps**: relax @stacksjs/clapp override to ^0.2.6 ([ed4a3a0](https://github.com/pickier/pickier/commit/ed4a3a0)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **prefer-const**: detect destructuring reassignment + respect disable comments (#1357) ([8bcbfc9](https://github.com/pickier/pickier/commit/8bcbfc9)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1357](https://github.com/pickier/pickier/issues/1357), [#1357](https://github.com/pickier/pickier/issues/1357))
- **deps**: pin @stacksjs/clapp to 0.2.0 via overrides ([2dd78c9](https://github.com/pickier/pickier/commit/2dd78c9)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### ⚡ Performance Improvements

- streamline lint and format hot paths ([afc5111](https://github.com/pickier/pickier/commit/afc5111)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.29 ([e094f78](https://github.com/pickier/pickier/commit/e094f78)) _(by Chris <chrisbreuer93@gmail.com>)_
- use released bunfig declarations ([05ce3af](https://github.com/pickier/pickier/commit/05ce3af)) _(by Chris <chrisbreuer93@gmail.com>)_
- keep generated dependency types out of typecheck ([55a11aa](https://github.com/pickier/pickier/commit/55a11aa)) _(by Chris <chrisbreuer93@gmail.com>)_
- switch lint scripts from eslint to pickier (bechmarks) + drop unnecessary clapp override ([a75dc37](https://github.com/pickier/pickier/commit/a75dc37)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **ci**: bump actions/checkout to v6, actions/cache to v5 ([45f47e9](https://github.com/pickier/pickier/commit/45f47e9)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- refresh bun.lock to pick up bun-plugin-dtsx@0.9.18 ([6514867](https://github.com/pickier/pickier/commit/6514867)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **tsconfig**: drop deprecated baseUrl ([a3fbfea](https://github.com/pickier/pickier/commit/a3fbfea)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.28...HEAD)

### 🐛 Bug Fixes

- **deps**: relax @stacksjs/clapp override to ^0.2.6 ([ed4a3a0](https://github.com/pickier/pickier/commit/ed4a3a0)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **prefer-const**: detect destructuring reassignment + respect disable comments (#1357) ([8bcbfc9](https://github.com/pickier/pickier/commit/8bcbfc9)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1357](https://github.com/pickier/pickier/issues/1357), [#1357](https://github.com/pickier/pickier/issues/1357))
- **deps**: pin @stacksjs/clapp to 0.2.0 via overrides ([2dd78c9](https://github.com/pickier/pickier/commit/2dd78c9)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### ⚡ Performance Improvements

- streamline lint and format hot paths ([afc5111](https://github.com/pickier/pickier/commit/afc5111)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- use released bunfig declarations ([05ce3af](https://github.com/pickier/pickier/commit/05ce3af)) _(by Chris <chrisbreuer93@gmail.com>)_
- keep generated dependency types out of typecheck ([55a11aa](https://github.com/pickier/pickier/commit/55a11aa)) _(by Chris <chrisbreuer93@gmail.com>)_
- switch lint scripts from eslint to pickier (bechmarks) + drop unnecessary clapp override ([a75dc37](https://github.com/pickier/pickier/commit/a75dc37)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **ci**: bump actions/checkout to v6, actions/cache to v5 ([45f47e9](https://github.com/pickier/pickier/commit/45f47e9)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- refresh bun.lock to pick up bun-plugin-dtsx@0.9.18 ([6514867](https://github.com/pickier/pickier/commit/6514867)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **tsconfig**: drop deprecated baseUrl ([a3fbfea](https://github.com/pickier/pickier/commit/a3fbfea)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.27...v0.1.28)

### 🐛 Bug Fixes

- publish valid utility declarations ([6f1392c](https://github.com/pickier/pickier/commit/6f1392c)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.28 ([0cd81f4](https://github.com/pickier/pickier/commit/0cd81f4)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.27...HEAD)

### 🐛 Bug Fixes

- publish valid utility declarations ([6f1392c](https://github.com/pickier/pickier/commit/6f1392c)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.26...v0.1.27)

### 🐛 Bug Fixes

- use scoped spell check package ([dcaa530](https://github.com/pickier/pickier/commit/dcaa530)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.27 ([9893ee1](https://github.com/pickier/pickier/commit/9893ee1)) _(by Chris <chrisbreuer93@gmail.com>)_
- add cloud patch publish script ([26ca8b1](https://github.com/pickier/pickier/commit/26ca8b1)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.26...HEAD)

### 🐛 Bug Fixes

- use scoped spell check package ([dcaa530](https://github.com/pickier/pickier/commit/dcaa530)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- add cloud patch publish script ([26ca8b1](https://github.com/pickier/pickier/commit/26ca8b1)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.25...v0.1.26)

### 🧹 Chores

- release v0.1.26 ([0572368](https://github.com/pickier/pickier/commit/0572368)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor improvements ([c601985](https://github.com/pickier/pickier/commit/c601985)) _(by Chris <chrisbreuer93@gmail.com>)_
- refresh bun.lock and apply pickier --fix ([bd16f43](https://github.com/pickier/pickier/commit/bd16f43)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.25...HEAD)

### 🧹 Chores

- minor improvements ([c601985](https://github.com/pickier/pickier/commit/c601985)) _(by Chris <chrisbreuer93@gmail.com>)_
- refresh bun.lock and apply pickier --fix ([bd16f43](https://github.com/pickier/pickier/commit/bd16f43)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.24...v0.1.25)

### 🚀 Features

- **markdown**: auto-fix MD025/MD053/MD054 + majority style detection ([9c5bc33](https://github.com/pickier/pickier/commit/9c5bc33)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🐛 Bug Fixes

- **no-unused-vars**: skip TypeScript function-type signatures ([4889798](https://github.com/pickier/pickier/commit/4889798)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🧹 Chores

- release v0.1.25 ([391c254](https://github.com/pickier/pickier/commit/391c254)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- refresh bun.lock ([764979b](https://github.com/pickier/pickier/commit/764979b)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.24...HEAD)

### 🚀 Features

- **markdown**: auto-fix MD025/MD053/MD054 + majority style detection ([9c5bc33](https://github.com/pickier/pickier/commit/9c5bc33)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🐛 Bug Fixes

- **no-unused-vars**: skip TypeScript function-type signatures ([4889798](https://github.com/pickier/pickier/commit/4889798)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🧹 Chores

- refresh bun.lock ([764979b](https://github.com/pickier/pickier/commit/764979b)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.23...v0.1.24)

### 🐛 Bug Fixes

- **rules**: heading-increment auto-fix + publint pre-build skip ([220e2ed](https://github.com/pickier/pickier/commit/220e2ed)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🧹 Chores

- release v0.1.24 ([f0e8a92](https://github.com/pickier/pickier/commit/f0e8a92)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.23...HEAD)

### 🐛 Bug Fixes

- **rules**: heading-increment auto-fix + publint pre-build skip ([220e2ed](https://github.com/pickier/pickier/commit/220e2ed)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.22...v0.1.23)

### 🐛 Bug Fixes

- **markdown**: skip code blocks in content-pattern rules (#1355) ([5e75021](https://github.com/pickier/pickier/commit/5e75021)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1355](https://github.com/pickier/pickier/issues/1355), [#1355](https://github.com/pickier/pickier/issues/1355))

### 🧪 Tests

- **markdown**: regression tests for single-trailing-newline --fix (#1356) ([cbde30c](https://github.com/pickier/pickier/commit/cbde30c)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1356](https://github.com/pickier/pickier/issues/1356), [#1356](https://github.com/pickier/pickier/issues/1356))

### 🧹 Chores

- release v0.1.23 ([8f61afc](https://github.com/pickier/pickier/commit/8f61afc)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.22...HEAD)

### 🐛 Bug Fixes

- **markdown**: skip code blocks in content-pattern rules (#1355) ([5e75021](https://github.com/pickier/pickier/commit/5e75021)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1355](https://github.com/pickier/pickier/issues/1355), [#1355](https://github.com/pickier/pickier/issues/1355))

### 🧪 Tests

- **markdown**: regression tests for single-trailing-newline --fix (#1356) ([cbde30c](https://github.com/pickier/pickier/commit/cbde30c)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1356](https://github.com/pickier/pickier/issues/1356), [#1356](https://github.com/pickier/pickier/issues/1356))

### Contributors

- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.21...v0.1.22)

### 🚀 Features

- **markdown**: proper fence tracking + auto-fix MD003/MD036/MD058 ([ecd50d6](https://github.com/pickier/pickier/commit/ecd50d6)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **markdown**: auto-fix MD028 (no-blanks-blockquote) ([a000926](https://github.com/pickier/pickier/commit/a000926)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **rules**: auto-fix prefer-const & no-unused-vars params; skip template literals ([b5d0fbb](https://github.com/pickier/pickier/commit/b5d0fbb)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **lint**: auto-fix indent on --fix via line-local rewrite ([53407be](https://github.com/pickier/pickier/commit/53407be)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🐛 Bug Fixes

- **cli**: bare `pickier .` must not silently auto-fix ([a979185](https://github.com/pickier/pickier/commit/a979185)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **cli**: use cli.parse() instead of nonexistent cli.run() ([1aeb6ce](https://github.com/pickier/pickier/commit/1aeb6ce)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **markdown**: preserve body content when fixing files with frontmatter ([36aad83](https://github.com/pickier/pickier/commit/36aad83)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 📚 Documentation

- fix double-space list marker in auto-generated CHANGELOG ([1578401](https://github.com/pickier/pickier/commit/1578401)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 📦 Build System

- auto-fix CHANGELOG after logsmith generates it during release ([3db7dbd](https://github.com/pickier/pickier/commit/3db7dbd)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🧹 Chores

- release v0.1.22 ([a375f55](https://github.com/pickier/pickier/commit/a375f55)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- fresh install to pick up dtsx 0.9.14 and bunfig 0.15.9 ([e6406a0](https://github.com/pickier/pickier/commit/e6406a0)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([8117fd4](https://github.com/pickier/pickier/commit/8117fd4)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([a1af526](https://github.com/pickier/pickier/commit/a1af526)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.21...HEAD)

### 🚀 Features

- **markdown**: proper fence tracking + auto-fix MD003/MD036/MD058 ([ecd50d6](https://github.com/pickier/pickier/commit/ecd50d6)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **markdown**: auto-fix MD028 (no-blanks-blockquote) ([a000926](https://github.com/pickier/pickier/commit/a000926)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **rules**: auto-fix prefer-const & no-unused-vars params; skip template literals ([b5d0fbb](https://github.com/pickier/pickier/commit/b5d0fbb)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **lint**: auto-fix indent on --fix via line-local rewrite ([53407be](https://github.com/pickier/pickier/commit/53407be)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🐛 Bug Fixes

- **cli**: bare `pickier .` must not silently auto-fix ([a979185](https://github.com/pickier/pickier/commit/a979185)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **cli**: use cli.parse() instead of nonexistent cli.run() ([1aeb6ce](https://github.com/pickier/pickier/commit/1aeb6ce)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **markdown**: preserve body content when fixing files with frontmatter ([36aad83](https://github.com/pickier/pickier/commit/36aad83)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 📚 Documentation

- fix double-space list marker in auto-generated CHANGELOG ([1578401](https://github.com/pickier/pickier/commit/1578401)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 📦 Build System

- auto-fix CHANGELOG after logsmith generates it during release ([3db7dbd](https://github.com/pickier/pickier/commit/3db7dbd)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🧹 Chores

- fresh install to pick up dtsx 0.9.14 and bunfig 0.15.9 ([e6406a0](https://github.com/pickier/pickier/commit/e6406a0)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([8117fd4](https://github.com/pickier/pickier/commit/8117fd4)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([a1af526](https://github.com/pickier/pickier/commit/a1af526)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.20...v0.1.21)

### 🚀 Features

- add spell check ([834cbd9](https://github.com/pickier/pickier/commit/834cbd9)) _(by Chris <chrisbreuer93@gmail.com>)_
- add shell linting & formatting ([54ee0be](https://github.com/pickier/pickier/commit/54ee0be)) _(by Chris <chrisbreuer93@gmail.com>)_
- add classname ordering ([4ba5368](https://github.com/pickier/pickier/commit/4ba5368)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🐛 Bug Fixes

- **sort-tailwind-classes**: narrow dynamic-binding detection ([da30162](https://github.com/pickier/pickier/commit/da30162)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- **shell**: stop corrupting valid bash and eliminate false positives (#1351) ([0c583fa](https://github.com/pickier/pickier/commit/0c583fa)) _(by glennmichael123 <gtorregosa@gmail.com>)_ ([#1351](https://github.com/pickier/pickier/issues/1351), [#1351](https://github.com/pickier/pickier/issues/1351))
- **markdown**: align rules with standard markdownlint behavior ([f345aee](https://github.com/pickier/pickier/commit/f345aee)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- formatter ignoring files in /tmp/ on Linux CI ([23f0250](https://github.com/pickier/pickier/commit/23f0250)) _(by Chris <chrisbreuer93@gmail.com>)_
- restore test fixtures broken by brace-style script ([dd86308](https://github.com/pickier/pickier/commit/dd86308)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 📦 Build System

- drop --bytecode from compile scripts ([07a310f](https://github.com/pickier/pickier/commit/07a310f)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 🤖 Continuous Integration

- remove auto publish-commit step from main push ([f997be9](https://github.com/pickier/pickier/commit/f997be9)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- trigger rebuild to verify PANTRY_TOKEN publish-commit ([789657d](https://github.com/pickier/pickier/commit/789657d)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores

- release v0.1.21 ([55a08bf](https://github.com/pickier/pickier/commit/55a08bf)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([6a171b8](https://github.com/pickier/pickier/commit/6a171b8)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- gitignore pantry directory ([13f653b](https://github.com/pickier/pickier/commit/13f653b)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- minor adjustments ([595b8f7](https://github.com/pickier/pickier/commit/595b8f7)) _(by Chris <chrisbreuer93@gmail.com>)_
- repo cleanup and modernization ([67e6515](https://github.com/pickier/pickier/commit/67e6515)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- use Pantry action for publish-commit and add job dependencies ([1c533e9](https://github.com/pickier/pickier/commit/1c533e9)) _(by Chris <chrisbreuer93@gmail.com>)_
- update bun-plugin-dtsx to 0.9.13 ([58ae200](https://github.com/pickier/pickier/commit/58ae200)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- fix remaining lint warnings and test failures ([8dab312](https://github.com/pickier/pickier/commit/8dab312)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- fix remaining lint warnings ([6b5f4db](https://github.com/pickier/pickier/commit/6b5f4db)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- fix lint warnings ([c8080b4](https://github.com/pickier/pickier/commit/c8080b4)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- fix lint warnings ([78073cc](https://github.com/pickier/pickier/commit/78073cc)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- fix lint warnings ([fc7ed4b](https://github.com/pickier/pickier/commit/fc7ed4b)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- remove .pickierignore ([8a2a11c](https://github.com/pickier/pickier/commit/8a2a11c)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- update CLAUDE.md with project context and crosswind details ([cc221bc](https://github.com/pickier/pickier/commit/cc221bc)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- add proper claude code guidelines ([9513f3f](https://github.com/pickier/pickier/commit/9513f3f)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- use pantry monorepo action instead of pantry-setup ([85fad20](https://github.com/pickier/pickier/commit/85fad20)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- ignore claude config in linter ([dfd0865](https://github.com/pickier/pickier/commit/dfd0865)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- add co-author guideline to claude config ([dd422c9](https://github.com/pickier/pickier/commit/dd422c9)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- add claude code guidelines ([ed18de6](https://github.com/pickier/pickier/commit/ed18de6)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([875ee87](https://github.com/pickier/pickier/commit/875ee87)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([a4214c4](https://github.com/pickier/pickier/commit/a4214c4)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- add code-style alias and improve missing config error handling ([2b12e6d](https://github.com/pickier/pickier/commit/2b12e6d)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([2d70c26](https://github.com/pickier/pickier/commit/2d70c26)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([2897ff3](https://github.com/pickier/pickier/commit/2897ff3)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([e4b4ab5](https://github.com/pickier/pickier/commit/e4b4ab5)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([10e6508](https://github.com/pickier/pickier/commit/10e6508)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([761dd85](https://github.com/pickier/pickier/commit/761dd85)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([04176d4](https://github.com/pickier/pickier/commit/04176d4)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- minor adjustments ([0c66b1d](https://github.com/pickier/pickier/commit/0c66b1d)) _(by Chris <chrisbreuer93@gmail.com>)_
- increase test coverage ([6c6631d](https://github.com/pickier/pickier/commit/6c6631d)) _(by Chris <chrisbreuer93@gmail.com>)_
- yaml adjustments ([b6fbdf4](https://github.com/pickier/pickier/commit/b6fbdf4)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor updates ([f53cc9d](https://github.com/pickier/pickier/commit/f53cc9d)) _(by Chris <chrisbreuer93@gmail.com>)_
- update cover image ([423cffa](https://github.com/pickier/pickier/commit/423cffa)) _(by Chris <chrisbreuer93@gmail.com>)_
- updated benchmarks ([5992093](https://github.com/pickier/pickier/commit/5992093)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([f7e4dff](https://github.com/pickier/pickier/commit/f7e4dff)) _(by Chris <chrisbreuer93@gmail.com>)_
- increase test coverage ([a068db0](https://github.com/pickier/pickier/commit/a068db0)) _(by Chris <chrisbreuer93@gmail.com>)_
- use Bun Glob when available ([7673fe7](https://github.com/pickier/pickier/commit/7673fe7)) _(by Chris <chrisbreuer93@gmail.com>)_
- remove `p-limit` dep ([419f46d](https://github.com/pickier/pickier/commit/419f46d)) _(by Chris <chrisbreuer93@gmail.com>)_
- ensure default options are properly typed ([db9a0a3](https://github.com/pickier/pickier/commit/db9a0a3)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([ac9b474](https://github.com/pickier/pickier/commit/ac9b474)) _(by Chris <chrisbreuer93@gmail.com>)_

### lint

- eliminate all warnings ([bb71ce1](https://github.com/pickier/pickier/commit/bb71ce1)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### 📄 Miscellaneous

- Revert "chore: add claude code guidelines" ([ae365ca](https://github.com/pickier/pickier/commit/ae365ca)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- chore: update lockfile ([f426dde](https://github.com/pickier/pickier/commit/f426dde)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

## v0.1.20 (#1)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.19...v0.1.20)

### 🧹 Chores

- release v0.1.20 ([4048cb0](https://github.com/pickier/pickier/commit/4048cb0)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([381fc1a](https://github.com/pickier/pickier/commit/381fc1a)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([f99a37a](https://github.com/pickier/pickier/commit/f99a37a)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

## v0.1.19... (#2)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.19...HEAD)

### 🧹 Chores - v0.1.19... (#2)

- wip ([381fc1a](https://github.com/pickier/pickier/commit/381fc1a)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([f99a37a](https://github.com/pickier/pickier/commit/f99a37a)) _(by glennmichael123 <gtorregosa@gmail.com>)_

### Contributors - v0.1.19... (#2)

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

## v0.1.19 (#3)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.18...v0.1.19)

### 🚀 Features

- implement logical package.json linting ([4d12814](https://github.com/pickier/pickier/commit/4d12814)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores - v0.1.19 (#3)

- release v0.1.19 ([e0faeb2](https://github.com/pickier/pickier/commit/e0faeb2)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([88114ac](https://github.com/pickier/pickier/commit/88114ac)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([2831560](https://github.com/pickier/pickier/commit/2831560)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([77e720f](https://github.com/pickier/pickier/commit/77e720f)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([8908983](https://github.com/pickier/pickier/commit/8908983)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([9d8d841](https://github.com/pickier/pickier/commit/9d8d841)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([8b1dd54](https://github.com/pickier/pickier/commit/8b1dd54)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([dd687e8](https://github.com/pickier/pickier/commit/dd687e8)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([4289c30](https://github.com/pickier/pickier/commit/4289c30)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([17c13a4](https://github.com/pickier/pickier/commit/17c13a4)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([0424352](https://github.com/pickier/pickier/commit/0424352)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([0a1fedd](https://github.com/pickier/pickier/commit/0a1fedd)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([13eaa62](https://github.com/pickier/pickier/commit/13eaa62)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([11deb10](https://github.com/pickier/pickier/commit/11deb10)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([a9d41d9](https://github.com/pickier/pickier/commit/a9d41d9)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([de94d12](https://github.com/pickier/pickier/commit/de94d12)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([5406199](https://github.com/pickier/pickier/commit/5406199)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([e21e730](https://github.com/pickier/pickier/commit/e21e730)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.19 (#3)

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

## v0.1.18... (#4)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.18...HEAD)

### 🚀 Features - v0.1.18... (#4)

- implement logical package.json linting ([4d12814](https://github.com/pickier/pickier/commit/4d12814)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores - v0.1.18... (#4)

- wip ([88114ac](https://github.com/pickier/pickier/commit/88114ac)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([2831560](https://github.com/pickier/pickier/commit/2831560)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([77e720f](https://github.com/pickier/pickier/commit/77e720f)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([8908983](https://github.com/pickier/pickier/commit/8908983)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([9d8d841](https://github.com/pickier/pickier/commit/9d8d841)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([8b1dd54](https://github.com/pickier/pickier/commit/8b1dd54)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([dd687e8](https://github.com/pickier/pickier/commit/dd687e8)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([4289c30](https://github.com/pickier/pickier/commit/4289c30)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([17c13a4](https://github.com/pickier/pickier/commit/17c13a4)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([0424352](https://github.com/pickier/pickier/commit/0424352)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([0a1fedd](https://github.com/pickier/pickier/commit/0a1fedd)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([13eaa62](https://github.com/pickier/pickier/commit/13eaa62)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([11deb10](https://github.com/pickier/pickier/commit/11deb10)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([a9d41d9](https://github.com/pickier/pickier/commit/a9d41d9)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([de94d12](https://github.com/pickier/pickier/commit/de94d12)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([5406199](https://github.com/pickier/pickier/commit/5406199)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([e21e730](https://github.com/pickier/pickier/commit/e21e730)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.18... (#4)

- _Chris <chrisbreuer93@gmail.com>_
- _glennmichael123 <gtorregosa@gmail.com>_

## v0.1.18 (#5)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.17...v0.1.18)

### 🐛 Bug Fixes

- ensure all config paths are loaded ([a01633a](https://github.com/pickier/pickier/commit/a01633a)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores - v0.1.18 (#5)

- release v0.1.18 ([1531e1a](https://github.com/pickier/pickier/commit/1531e1a)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.18 (#5)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.17... (#6)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.17...HEAD)

### 🐛 Bug Fixes - v0.1.17... (#6)

- ensure all config paths are loaded ([a01633a](https://github.com/pickier/pickier/commit/a01633a)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.17... (#6)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.17 (#7)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.16...v0.1.17)

### 🧹 Chores - v0.1.17 (#7)

- release v0.1.17 ([10245f6](https://github.com/pickier/pickier/commit/10245f6)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([eccf6de](https://github.com/pickier/pickier/commit/eccf6de)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.17 (#7)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.16... (#8)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.16...HEAD)

### 🧹 Chores - v0.1.16... (#8)

- wip ([eccf6de](https://github.com/pickier/pickier/commit/eccf6de)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.16... (#8)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.16 (#9)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.15...v0.1.16)

### 🧹 Chores - v0.1.16 (#9)

- release v0.1.16 ([271e84a](https://github.com/pickier/pickier/commit/271e84a)) _(by Chris <chrisbreuer93@gmail.com>)_
- fix undefined tableStartLine variable in blanks-around-tables rule ([9c8f36a](https://github.com/pickier/pickier/commit/9c8f36a)) _(by Chris <chrisbreuer93@gmail.com>)_
- several markdown improvements ([4da91bc](https://github.com/pickier/pickier/commit/4da91bc)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor logic adjustments ([db1cf7b](https://github.com/pickier/pickier/commit/db1cf7b)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.16 (#9)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.15... (#10)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.15...HEAD)

### 🧹 Chores - v0.1.15... (#10)

- fix undefined tableStartLine variable in blanks-around-tables rule ([9c8f36a](https://github.com/pickier/pickier/commit/9c8f36a)) _(by Chris <chrisbreuer93@gmail.com>)_
- several markdown improvements ([4da91bc](https://github.com/pickier/pickier/commit/4da91bc)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor logic adjustments ([db1cf7b](https://github.com/pickier/pickier/commit/db1cf7b)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.15... (#10)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.15 (#11)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.14...v0.1.15)

### 🧹 Chores - v0.1.15 (#11)

- release v0.1.15 ([ec5fbd5](https://github.com/pickier/pickier/commit/ec5fbd5)) _(by Chris <chrisbreuer93@gmail.com>)_
- ensure to release bins ([1902201](https://github.com/pickier/pickier/commit/1902201)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor lint improvements ([aa62acc](https://github.com/pickier/pickier/commit/aa62acc)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.15 (#11)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.14... (#12)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.14...HEAD)

### 🧹 Chores - v0.1.14... (#12)

- ensure to release bins ([1902201](https://github.com/pickier/pickier/commit/1902201)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor lint improvements ([aa62acc](https://github.com/pickier/pickier/commit/aa62acc)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.14... (#12)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.14 (#13)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.13...v0.1.14)

### 🚀 Features - v0.1.14 (#13)

- add several new rules & improvements ([c0114a4](https://github.com/pickier/pickier/commit/c0114a4)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores - v0.1.14 (#13)

- release v0.1.14 ([6ad561c](https://github.com/pickier/pickier/commit/6ad561c)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([af87ee9](https://github.com/pickier/pickier/commit/af87ee9)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor adjustments ([aaabc3a](https://github.com/pickier/pickier/commit/aaabc3a)) _(by Chris <chrisbreuer93@gmail.com>)_
- add more tests ([d232711](https://github.com/pickier/pickier/commit/d232711)) _(by Chris <chrisbreuer93@gmail.com>)_
- additional perf improvements ([9da797a](https://github.com/pickier/pickier/commit/9da797a)) _(by Chris <chrisbreuer93@gmail.com>)_
- perf improvements ([dc7bf53](https://github.com/pickier/pickier/commit/dc7bf53)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([02d2f04](https://github.com/pickier/pickier/commit/02d2f04)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([4d2c1f7](https://github.com/pickier/pickier/commit/4d2c1f7)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([0c1cae6](https://github.com/pickier/pickier/commit/0c1cae6)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([2b10031](https://github.com/pickier/pickier/commit/2b10031)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([a58922a](https://github.com/pickier/pickier/commit/a58922a)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.14 (#13)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.13... (#14)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.13...HEAD)

### 🚀 Features - v0.1.13... (#14)

- add several new rules & improvements ([c0114a4](https://github.com/pickier/pickier/commit/c0114a4)) _(by Chris <chrisbreuer93@gmail.com>)_

### 🧹 Chores - v0.1.13... (#14)

- wip ([af87ee9](https://github.com/pickier/pickier/commit/af87ee9)) _(by Chris <chrisbreuer93@gmail.com>)_
- minor adjustments ([aaabc3a](https://github.com/pickier/pickier/commit/aaabc3a)) _(by Chris <chrisbreuer93@gmail.com>)_
- add more tests ([d232711](https://github.com/pickier/pickier/commit/d232711)) _(by Chris <chrisbreuer93@gmail.com>)_
- additional perf improvements ([9da797a](https://github.com/pickier/pickier/commit/9da797a)) _(by Chris <chrisbreuer93@gmail.com>)_
- perf improvements ([dc7bf53](https://github.com/pickier/pickier/commit/dc7bf53)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([02d2f04](https://github.com/pickier/pickier/commit/02d2f04)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([4d2c1f7](https://github.com/pickier/pickier/commit/4d2c1f7)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([0c1cae6](https://github.com/pickier/pickier/commit/0c1cae6)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([2b10031](https://github.com/pickier/pickier/commit/2b10031)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([a58922a](https://github.com/pickier/pickier/commit/a58922a)) _(by Chris <chrisbreuer93@gmail.com>)_

### Contributors - v0.1.13... (#14)

- _Chris <chrisbreuer93@gmail.com>_

## v0.1.11 (#15)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.10...v0.1.11)

### 🧹 Chores - v0.1.11 (#15)

- release v0.1.11 ([ead8561](https://github.com/pickier/pickier/commit/ead8561)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([864522f](https://github.com/pickier/pickier/commit/864522f)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([7185a5a](https://github.com/pickier/pickier/commit/7185a5a)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([ecb502f](https://github.com/pickier/pickier/commit/ecb502f)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([b360b12](https://github.com/pickier/pickier/commit/b360b12)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_
- wip ([1419487](https://github.com/pickier/pickier/commit/1419487)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([9508d37](https://github.com/pickier/pickier/commit/9508d37)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([87a3671](https://github.com/pickier/pickier/commit/87a3671)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([2a86b43](https://github.com/pickier/pickier/commit/2a86b43)) _(by Chris <chrisbreuer93@gmail.com>)_
- **deps**: update dependency prettier to ^3.7.4 (#1319) ([1f8d434](https://github.com/pickier/pickier/commit/1f8d434)) _(by [renovate-bot <29139614+renovate-bot@users.noreply.github.com>](https://github.com/renovate-bot))_ ([#1319](https://github.com/pickier/pickier/issues/1319), [#1319](https://github.com/pickier/pickier/issues/1319))
- **deps**: update all non-major dependencies (#489) ([3f37a1e](https://github.com/pickier/pickier/commit/3f37a1e)) _(by [renovate-bot <29139614+renovate-bot@users.noreply.github.com>](https://github.com/renovate-bot))_ ([#489](https://github.com/pickier/pickier/issues/489), [#489](https://github.com/pickier/pickier/issues/489))

### Contributors - v0.1.11 (#15)

- _Chris <chrisbreuer93@gmail.com>_
- _Glenn Michael Torregosa <gtorregosa@gmail.com>_
- _[renovate-bot <29139614+renovate-bot@users.noreply.github.com>](https://github.com/renovate-bot)_
- _glennmichael123 <gtorregosa@gmail.com>_

## v0.1.10... (#16)

[Compare changes](https://github.com/pickier/pickier/compare/v0.1.10...HEAD)

### 🧹 Chores - v0.1.10... (#16)

- wip ([864522f](https://github.com/pickier/pickier/commit/864522f)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([7185a5a](https://github.com/pickier/pickier/commit/7185a5a)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([ecb502f](https://github.com/pickier/pickier/commit/ecb502f)) _(by glennmichael123 <gtorregosa@gmail.com>)_
- wip ([b360b12](https://github.com/pickier/pickier/commit/b360b12)) _(by Glenn Michael Torregosa <gtorregosa@gmail.com>)_
- wip ([1419487](https://github.com/pickier/pickier/commit/1419487)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([9508d37](https://github.com/pickier/pickier/commit/9508d37)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([87a3671](https://github.com/pickier/pickier/commit/87a3671)) _(by Chris <chrisbreuer93@gmail.com>)_
- wip ([2a86b43](https://github.com/pickier/pickier/commit/2a86b43)) _(by Chris <chrisbreuer93@gmail.com>)_
- **deps**: update dependency prettier to ^3.7.4 (#1319) ([1f8d434](https://github.com/pickier/pickier/commit/1f8d434)) _(by [renovate-bot <29139614+renovate-bot@users.noreply.github.com>](https://github.com/renovate-bot))_ ([#1319](https://github.com/pickier/pickier/issues/1319), [#1319](https://github.com/pickier/pickier/issues/1319))
- **deps**: update all non-major dependencies (#489) ([3f37a1e](https://github.com/pickier/pickier/commit/3f37a1e)) _(by [renovate-bot <29139614+renovate-bot@users.noreply.github.com>](https://github.com/renovate-bot))_ ([#489](https://github.com/pickier/pickier/issues/489), [#489](https://github.com/pickier/pickier/issues/489))

### Contributors - v0.1.10... (#16)

- _Chris <chrisbreuer93@gmail.com>_
- _Glenn Michael Torregosa <gtorregosa@gmail.com>_
- _[renovate-bot <29139614+renovate-bot@users.noreply.github.com>](https://github.com/renovate-bot)_
- _glennmichael123 <gtorregosa@gmail.com>_

## v0.1.10 (#17)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.9...v0.1.10)

### 🚀 Features - v0.1.10 (#17)

- Improves file discovery and ignore patterns ([6c8e874](https://github.com/stacksjs/pickier/commit/6c8e874))

### 🧹 Chores - v0.1.10 (#17)

- release v0.1.10 ([bb24f75](https://github.com/stacksjs/pickier/commit/bb24f75))
- fix type checks ([4ae480a](https://github.com/stacksjs/pickier/commit/4ae480a))
- lint code ([0da3a73](https://github.com/stacksjs/pickier/commit/0da3a73))
- wip ([d3ac0a5](https://github.com/stacksjs/pickier/commit/d3ac0a5))
- update benchmarks and docs ([18e7c48](https://github.com/stacksjs/pickier/commit/18e7c48))
- update implementations ([f3086d9](https://github.com/stacksjs/pickier/commit/f3086d9))
- remove vscode publish script ([e183afa](https://github.com/stacksjs/pickier/commit/e183afa))

### 📄 Miscellaneous

- chore : update documentation ([5109545](https://github.com/stacksjs/pickier/commit/5109545))

### Contributors - v0.1.10 (#17)

- Adelino Ngomacha <adelinob335@gmail.com>

## v0.1.9... (#18)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.9...HEAD)

### 🚀 Features - v0.1.9... (#18)

- Improves file discovery and ignore patterns ([6c8e874](https://github.com/stacksjs/pickier/commit/6c8e874))

### 🧹 Chores - v0.1.9... (#18)

- fix type checks ([4ae480a](https://github.com/stacksjs/pickier/commit/4ae480a))
- lint code ([0da3a73](https://github.com/stacksjs/pickier/commit/0da3a73))
- wip ([d3ac0a5](https://github.com/stacksjs/pickier/commit/d3ac0a5))
- update benchmarks and docs ([18e7c48](https://github.com/stacksjs/pickier/commit/18e7c48))
- update implementations ([f3086d9](https://github.com/stacksjs/pickier/commit/f3086d9))
- remove vscode publish script ([e183afa](https://github.com/stacksjs/pickier/commit/e183afa))

### 📄 Miscellaneous - v0.1.9... (#18)

- chore : update documentation ([5109545](https://github.com/stacksjs/pickier/commit/5109545))

### Contributors - v0.1.9... (#18)

- Adelino Ngomacha <adelinob335@gmail.com>

## v0.1.9 (#19)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.8...v0.1.9)

### 🐛 Bug Fixes - v0.1.9 (#19)

- update vscode package and publish scripts ([b5476fc](https://github.com/stacksjs/pickier/commit/b5476fc))

### 🧹 Chores - v0.1.9 (#19)

- release v0.1.9 ([195fc9e](https://github.com/stacksjs/pickier/commit/195fc9e))

### Contributors - v0.1.9 (#19)

- Adelino Ngomacha <adelinob335@gmail.com>

## v0.1.8... (#20)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.8...HEAD)

### 🐛 Bug Fixes - v0.1.8... (#20)

- update vscode package and publish scripts ([b5476fc](https://github.com/stacksjs/pickier/commit/b5476fc))

### Contributors - v0.1.8... (#20)

- Adelino Ngomacha <adelinob335@gmail.com>

## v0.1.8 (#21)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.7...v0.1.8)

### 🚀 Features - v0.1.8 (#21)

- add helper message on all rules ([b042cf7](https://github.com/stacksjs/pickier/commit/b042cf7))
- make verbose default true and configurable ([ddf32b3](https://github.com/stacksjs/pickier/commit/ddf32b3))

### 🐛 Bug Fixes - v0.1.8 (#21)

- prevent spacing transformations in comment-only lines ([768af07](https://github.com/stacksjs/pickier/commit/768af07))

### 🧹 Chores - v0.1.8 (#21)

- release v0.1.8 ([3775dff](https://github.com/stacksjs/pickier/commit/3775dff))
- wip ([b4b1e9d](https://github.com/stacksjs/pickier/commit/b4b1e9d))
- update docs to reflect new rules ([31046eb](https://github.com/stacksjs/pickier/commit/31046eb))
- fix tests and typecheck ([16edb5e](https://github.com/stacksjs/pickier/commit/16edb5e))
- wip ([ce24c88](https://github.com/stacksjs/pickier/commit/ce24c88))
- wip ([6c4fee6](https://github.com/stacksjs/pickier/commit/6c4fee6))
- improve benchmarks ([63abf29](https://github.com/stacksjs/pickier/commit/63abf29))
- wip ([bf9680a](https://github.com/stacksjs/pickier/commit/bf9680a))
- wip ([0ed6afc](https://github.com/stacksjs/pickier/commit/0ed6afc))
- wip ([a931e5c](https://github.com/stacksjs/pickier/commit/a931e5c))
- update docs ([03e1628](https://github.com/stacksjs/pickier/commit/03e1628))
- update vscode extension ([0e169d0](https://github.com/stacksjs/pickier/commit/0e169d0))
- improve vscode extension capabilities ([2b78f70](https://github.com/stacksjs/pickier/commit/2b78f70))
- wip ([fb6a6ae](https://github.com/stacksjs/pickier/commit/fb6a6ae))
- wip ([d7764ee](https://github.com/stacksjs/pickier/commit/d7764ee))
- wip ([2676627](https://github.com/stacksjs/pickier/commit/2676627))
- wip ([ac663c9](https://github.com/stacksjs/pickier/commit/ac663c9))
- wip ([4526abc](https://github.com/stacksjs/pickier/commit/4526abc))
- wip ([bb221e7](https://github.com/stacksjs/pickier/commit/bb221e7))
- wip ([2eccede](https://github.com/stacksjs/pickier/commit/2eccede))
- wip ([ca71944](https://github.com/stacksjs/pickier/commit/ca71944))
- wip ([aa9356f](https://github.com/stacksjs/pickier/commit/aa9356f))
- wip ([310911d](https://github.com/stacksjs/pickier/commit/310911d))
- add markdown tests ([18fafc6](https://github.com/stacksjs/pickier/commit/18fafc6))
- update tests ([e0986c7](https://github.com/stacksjs/pickier/commit/e0986c7))
- wip ([3bd2d13](https://github.com/stacksjs/pickier/commit/3bd2d13))
- wip ([82eac86](https://github.com/stacksjs/pickier/commit/82eac86))
- wip ([bb75ba6](https://github.com/stacksjs/pickier/commit/bb75ba6))
- wip ([783063c](https://github.com/stacksjs/pickier/commit/783063c))
- wip ([bd39d6c](https://github.com/stacksjs/pickier/commit/bd39d6c))
- wip ([0316320](https://github.com/stacksjs/pickier/commit/0316320))
- wip ([52565f1](https://github.com/stacksjs/pickier/commit/52565f1))
- wip ([61b9d4d](https://github.com/stacksjs/pickier/commit/61b9d4d))
- wip ([6961374](https://github.com/stacksjs/pickier/commit/6961374))
- wip ([c179314](https://github.com/stacksjs/pickier/commit/c179314))
- wip ([a4e47ef](https://github.com/stacksjs/pickier/commit/a4e47ef))
- wip ([210e266](https://github.com/stacksjs/pickier/commit/210e266))
- wip ([c6d3267](https://github.com/stacksjs/pickier/commit/c6d3267))
- wip ([59477d6](https://github.com/stacksjs/pickier/commit/59477d6))
- wip ([5905dd4](https://github.com/stacksjs/pickier/commit/5905dd4))
- wip ([ed8b2c5](https://github.com/stacksjs/pickier/commit/ed8b2c5))
- wip ([924ebea](https://github.com/stacksjs/pickier/commit/924ebea))
- wip ([27c7294](https://github.com/stacksjs/pickier/commit/27c7294))
- wip ([55094a3](https://github.com/stacksjs/pickier/commit/55094a3))
- wip ([4ec56b2](https://github.com/stacksjs/pickier/commit/4ec56b2))
- wip ([bbd6381](https://github.com/stacksjs/pickier/commit/bbd6381))
- wip ([f32a0d7](https://github.com/stacksjs/pickier/commit/f32a0d7))
- wip ([b8105ed](https://github.com/stacksjs/pickier/commit/b8105ed))
- wip ([f156634](https://github.com/stacksjs/pickier/commit/f156634))
- wip ([802ebaf](https://github.com/stacksjs/pickier/commit/802ebaf))
- wip ([ca352fe](https://github.com/stacksjs/pickier/commit/ca352fe))
- wip ([e6daa99](https://github.com/stacksjs/pickier/commit/e6daa99))
- wip ([3a245a4](https://github.com/stacksjs/pickier/commit/3a245a4))
- wip ([6c0c33b](https://github.com/stacksjs/pickier/commit/6c0c33b))
- wip ([dfc4ed1](https://github.com/stacksjs/pickier/commit/dfc4ed1))
- wip ([7e3d7e3](https://github.com/stacksjs/pickier/commit/7e3d7e3))
- add clarity and improve logging ([567e754](https://github.com/stacksjs/pickier/commit/567e754))
- update tooling ([beb8b06](https://github.com/stacksjs/pickier/commit/beb8b06))
- wip ([ee10acf](https://github.com/stacksjs/pickier/commit/ee10acf))
- wip ([bf6b29b](https://github.com/stacksjs/pickier/commit/bf6b29b))
- wip ([230f1a1](https://github.com/stacksjs/pickier/commit/230f1a1))
- wip ([4ab0f40](https://github.com/stacksjs/pickier/commit/4ab0f40))
- wip ([63a7d40](https://github.com/stacksjs/pickier/commit/63a7d40))
- wip ([b7df839](https://github.com/stacksjs/pickier/commit/b7df839))

### Contributors - v0.1.8 (#21)

- Adelino Ngomacha <adelinob335@gmail.com>
- Chris <chrisbreuer93@gmail.com>
- cab-mikee <mike.cabz32@gmail.com>

## v0.1.7... (#22)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.7...HEAD)

### 🚀 Features - v0.1.7... (#22)

- add helper message on all rules ([b042cf7](https://github.com/stacksjs/pickier/commit/b042cf7))
- make verbose default true and configurable ([ddf32b3](https://github.com/stacksjs/pickier/commit/ddf32b3))

### 🐛 Bug Fixes - v0.1.7... (#22)

- prevent spacing transformations in comment-only lines ([768af07](https://github.com/stacksjs/pickier/commit/768af07))

### 🧹 Chores - v0.1.7... (#22)

- wip ([b4b1e9d](https://github.com/stacksjs/pickier/commit/b4b1e9d))
- update docs to reflect new rules ([31046eb](https://github.com/stacksjs/pickier/commit/31046eb))
- fix tests and typecheck ([16edb5e](https://github.com/stacksjs/pickier/commit/16edb5e))
- wip ([ce24c88](https://github.com/stacksjs/pickier/commit/ce24c88))
- wip ([6c4fee6](https://github.com/stacksjs/pickier/commit/6c4fee6))
- improve benchmarks ([63abf29](https://github.com/stacksjs/pickier/commit/63abf29))
- wip ([bf9680a](https://github.com/stacksjs/pickier/commit/bf9680a))
- wip ([0ed6afc](https://github.com/stacksjs/pickier/commit/0ed6afc))
- wip ([a931e5c](https://github.com/stacksjs/pickier/commit/a931e5c))
- update docs ([03e1628](https://github.com/stacksjs/pickier/commit/03e1628))
- update vscode extension ([0e169d0](https://github.com/stacksjs/pickier/commit/0e169d0))
- improve vscode extension capabilities ([2b78f70](https://github.com/stacksjs/pickier/commit/2b78f70))
- wip ([fb6a6ae](https://github.com/stacksjs/pickier/commit/fb6a6ae))
- wip ([d7764ee](https://github.com/stacksjs/pickier/commit/d7764ee))
- wip ([2676627](https://github.com/stacksjs/pickier/commit/2676627))
- wip ([ac663c9](https://github.com/stacksjs/pickier/commit/ac663c9))
- wip ([4526abc](https://github.com/stacksjs/pickier/commit/4526abc))
- wip ([bb221e7](https://github.com/stacksjs/pickier/commit/bb221e7))
- wip ([2eccede](https://github.com/stacksjs/pickier/commit/2eccede))
- wip ([ca71944](https://github.com/stacksjs/pickier/commit/ca71944))
- wip ([aa9356f](https://github.com/stacksjs/pickier/commit/aa9356f))
- wip ([310911d](https://github.com/stacksjs/pickier/commit/310911d))
- add markdown tests ([18fafc6](https://github.com/stacksjs/pickier/commit/18fafc6))
- update tests ([e0986c7](https://github.com/stacksjs/pickier/commit/e0986c7))
- wip ([3bd2d13](https://github.com/stacksjs/pickier/commit/3bd2d13))
- wip ([82eac86](https://github.com/stacksjs/pickier/commit/82eac86))
- wip ([bb75ba6](https://github.com/stacksjs/pickier/commit/bb75ba6))
- wip ([783063c](https://github.com/stacksjs/pickier/commit/783063c))
- wip ([bd39d6c](https://github.com/stacksjs/pickier/commit/bd39d6c))
- wip ([0316320](https://github.com/stacksjs/pickier/commit/0316320))
- wip ([52565f1](https://github.com/stacksjs/pickier/commit/52565f1))
- wip ([61b9d4d](https://github.com/stacksjs/pickier/commit/61b9d4d))
- wip ([6961374](https://github.com/stacksjs/pickier/commit/6961374))
- wip ([c179314](https://github.com/stacksjs/pickier/commit/c179314))
- wip ([a4e47ef](https://github.com/stacksjs/pickier/commit/a4e47ef))
- wip ([210e266](https://github.com/stacksjs/pickier/commit/210e266))
- wip ([c6d3267](https://github.com/stacksjs/pickier/commit/c6d3267))
- wip ([59477d6](https://github.com/stacksjs/pickier/commit/59477d6))
- wip ([5905dd4](https://github.com/stacksjs/pickier/commit/5905dd4))
- wip ([ed8b2c5](https://github.com/stacksjs/pickier/commit/ed8b2c5))
- wip ([924ebea](https://github.com/stacksjs/pickier/commit/924ebea))
- wip ([27c7294](https://github.com/stacksjs/pickier/commit/27c7294))
- wip ([55094a3](https://github.com/stacksjs/pickier/commit/55094a3))
- wip ([4ec56b2](https://github.com/stacksjs/pickier/commit/4ec56b2))
- wip ([bbd6381](https://github.com/stacksjs/pickier/commit/bbd6381))
- wip ([f32a0d7](https://github.com/stacksjs/pickier/commit/f32a0d7))
- wip ([b8105ed](https://github.com/stacksjs/pickier/commit/b8105ed))
- wip ([f156634](https://github.com/stacksjs/pickier/commit/f156634))
- wip ([802ebaf](https://github.com/stacksjs/pickier/commit/802ebaf))
- wip ([ca352fe](https://github.com/stacksjs/pickier/commit/ca352fe))
- wip ([e6daa99](https://github.com/stacksjs/pickier/commit/e6daa99))
- wip ([3a245a4](https://github.com/stacksjs/pickier/commit/3a245a4))
- wip ([6c0c33b](https://github.com/stacksjs/pickier/commit/6c0c33b))
- wip ([dfc4ed1](https://github.com/stacksjs/pickier/commit/dfc4ed1))
- wip ([7e3d7e3](https://github.com/stacksjs/pickier/commit/7e3d7e3))
- add clarity and improve logging ([567e754](https://github.com/stacksjs/pickier/commit/567e754))
- update tooling ([beb8b06](https://github.com/stacksjs/pickier/commit/beb8b06))
- wip ([ee10acf](https://github.com/stacksjs/pickier/commit/ee10acf))
- wip ([bf6b29b](https://github.com/stacksjs/pickier/commit/bf6b29b))
- wip ([230f1a1](https://github.com/stacksjs/pickier/commit/230f1a1))
- wip ([4ab0f40](https://github.com/stacksjs/pickier/commit/4ab0f40))
- wip ([63a7d40](https://github.com/stacksjs/pickier/commit/63a7d40))
- wip ([b7df839](https://github.com/stacksjs/pickier/commit/b7df839))

### Contributors - v0.1.7... (#22)

- Adelino Ngomacha <adelinob335@gmail.com>
- Chris <chrisbreuer93@gmail.com>
- cab-mikee <mike.cabz32@gmail.com>

## v0.1.4... (#23)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.4...HEAD)

### Contributors - v0.1.4... (#23)

- Adelino Ngomacha <Adelinob335@gmail.com>
- Adelino Ngomacha <adelinob335@gmail.com>
- Chris <chrisbreuer93@gmail.com>

## v0.1.0... (#24)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.0...HEAD)

### Contributors - v0.1.0... (#24)

- Chris <chrisbreuer93@gmail.com>

## v0.1.0... (#25)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.1.0...HEAD)

### Contributors - v0.1.0... (#25)

- Chris <chrisbreuer93@gmail.com>

## v0.0.1... (#26)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.0.1...HEAD)

### Contributors - v0.0.1... (#26)

- Adelino Ngomacha <Adelinob335@gmail.com>

## v0.0.1... (#27)

[Compare changes](https://github.com/stacksjs/pickier/compare/v0.0.1...HEAD)

### Contributors - v0.0.1... (#27)

- Adelino Ngomacha <Adelinob335@gmail.com>

## v0.3.1...main

[compare changes](https://github.com/stacksjs/ts-starter/compare/v0.3.1...main)

### 🚀 Enhancements

- Add `bun-plugin-dts-auto`([c0c487b](https://github.com/stacksjs/ts-starter/commit/c0c487b))

### ❤️ Contributors

- Chris <chrisbreuer93@gmail.com>

## v0.3.0...main

[compare changes](https://github.com/stacksjs/ts-starter/compare/v0.3.0...main)

### 🏡 Chore

- Fix isolatedDeclarations setting ([b87b6b1](https://github.com/stacksjs/ts-starter/commit/b87b6b1))
- Adjust urls ([0a40b72](https://github.com/stacksjs/ts-starter/commit/0a40b72))

### ❤️ Contributors - v0.3.0...main

- Chris <chrisbreuer93@gmail.com>

## v0.2.1...main

[compare changes](https://github.com/stacksjs/ts-starter/compare/v0.2.1...main)

### 🚀 Enhancements - v0.2.1...main

- Add `noFallthroughCasesInSwitch` ([b9cfa30](https://github.com/stacksjs/ts-starter/commit/b9cfa30))
- Add `verbatimModuleSyntax` ([c495d17](https://github.com/stacksjs/ts-starter/commit/c495d17))
- Several updates ([f703179](https://github.com/stacksjs/ts-starter/commit/f703179))

### 🩹 Fixes

- Properly use bun types ([7144221](https://github.com/stacksjs/ts-starter/commit/7144221))

### 🏡 Chore - v0.2.1...main

- Adjust badge links ([432aff7](https://github.com/stacksjs/ts-starter/commit/432aff7))
- Add `runs-on` options ([9a5b97f](https://github.com/stacksjs/ts-starter/commit/9a5b97f))
- Cache node_modules ([ba2f6ce](https://github.com/stacksjs/ts-starter/commit/ba2f6ce))
- Use `ubuntu-latest` for now ([1add684](https://github.com/stacksjs/ts-starter/commit/1add684))
- Minor updates ([1007cff](https://github.com/stacksjs/ts-starter/commit/1007cff))
- Lint ([d531bdc](https://github.com/stacksjs/ts-starter/commit/d531bdc))
- Remove bunx usage ([e1a5575](https://github.com/stacksjs/ts-starter/commit/e1a5575))
- Pass bun flag ([960976f](https://github.com/stacksjs/ts-starter/commit/960976f))
- Use defaults ([157455b](https://github.com/stacksjs/ts-starter/commit/157455b))
- Run typecheck using bun flag ([f22f3b1](https://github.com/stacksjs/ts-starter/commit/f22f3b1))
- Test ([0b3c3a1](https://github.com/stacksjs/ts-starter/commit/0b3c3a1))
- Use modern js for commitlint ([4bd6978](https://github.com/stacksjs/ts-starter/commit/4bd6978))
- Update worklows readme ([f54aae9](https://github.com/stacksjs/ts-starter/commit/f54aae9))
- Adjust readme ([92d7ff1](https://github.com/stacksjs/ts-starter/commit/92d7ff1))
- More updates ([0225587](https://github.com/stacksjs/ts-starter/commit/0225587))
- Add .zed settings for biome ([1688024](https://github.com/stacksjs/ts-starter/commit/1688024))
- Extend via alias ([b108d30](https://github.com/stacksjs/ts-starter/commit/b108d30))
- Lint ([d961b2a](https://github.com/stacksjs/ts-starter/commit/d961b2a))
- Minor updates ([e66d44a](https://github.com/stacksjs/ts-starter/commit/e66d44a))

### ❤️ Contributors - v0.2.1...main

- Chris <chrisbreuer93@gmail.com>

## v0.2.0...main

[compare changes](https://github.com/stacksjs/ts-starter/compare/v0.2.0...main)

### 🏡 Chore - v0.2.0...main

- Remove unused action ([066f85a](https://github.com/stacksjs/ts-starter/commit/066f85a))
- Housekeeping ([fc4e24d](https://github.com/stacksjs/ts-starter/commit/fc4e24d))

### ❤️ Contributors - v0.2.0...main

- Chris <chrisbreuer93@gmail.com>

## v0.1.1...main

[compare changes](https://github.com/stacksjs/ts-starter/compare/v0.1.1...main)

### 🏡 Chore - v0.1.1...main

- Adjust eslint config name ([53c2aa6](https://github.com/stacksjs/ts-starter/commit/53c2aa6))
- Set type module ([22dde14](https://github.com/stacksjs/ts-starter/commit/22dde14))

### ❤️ Contributors - v0.1.1...main

- Chris <chrisbreuer93@gmail.com>

## v0.1.0...main

[compare changes](https://github.com/stacksjs/ts-starter/compare/v0.1.0...main)

### 🏡 Chore - v0.1.0...main

- Use correct cover image ([75bd3ae](https://github.com/stacksjs/ts-starter/commit/75bd3ae))

### ❤️ Contributors - v0.1.0...main

- Chris <chrisbreuer93@gmail.com>

## v0.0.5...main

[compare changes](https://github.com/stacksjs/ts-starter/compare/v0.0.5...main)

### 🚀 Enhancements - v0.0.5...main

- Add pkgx deps ([319c066](https://github.com/stacksjs/ts-starter/commit/319c066))
- Use flat eslint config ([cdb0093](https://github.com/stacksjs/ts-starter/commit/cdb0093))

### 🏡 Chore - v0.0.5...main

- Fix badge ([bc3b000](https://github.com/stacksjs/ts-starter/commit/bc3b000))
- Minor updates ([78dc522](https://github.com/stacksjs/ts-starter/commit/78dc522))
- Housekeeping ([e1cba3b](https://github.com/stacksjs/ts-starter/commit/e1cba3b))
- Additional housekeeping ([f5dc625](https://github.com/stacksjs/ts-starter/commit/f5dc625))
- Add `.gitattributes` ([7080f8c](https://github.com/stacksjs/ts-starter/commit/7080f8c))
- Adjust deps ([cc71b42](https://github.com/stacksjs/ts-starter/commit/cc71b42))
- Adjust wording ([3bc54b3](https://github.com/stacksjs/ts-starter/commit/3bc54b3))
- Adjust readme cover ([e6acbb2](https://github.com/stacksjs/ts-starter/commit/e6acbb2))

### ❤️ Contributors - v0.0.5...main

- Chris <chrisbreuer93@gmail.com>
