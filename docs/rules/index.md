# Rules Reference

Pickier includes a comprehensive set of linting rules organized into plugins. All rules support both `// eslint-disable-next-line` and `// pickier-disable-next-line` directives for compatibility.

## Table of Contents

- [Core Rules](#core-rules) - Built-in rules always available
- [ESLint Plugin](#eslint-plugin) - Legacy compatibility layer
- [General Plugin](#general-plugin) - Error detection and possible problems
- [Quality Plugin](#quality-plugin) - Best practices and code quality
- [Pickier Plugin](#pickier-plugin) - Sorting and import organization
- [Style Plugin](#style-plugin) - Code style enforcement
- [TypeScript Plugin](#typescript-plugin) - TypeScript-specific rules
- [RegExp Plugin](#regexp-plugin) - Regular expression safety
- [Markdown Plugin](#markdown-plugin) - Markdown documentation linting
- [Shell Plugin](#shell-plugin) - Shell script linting and formatting
- [STX Plugin](#stx-plugin) - STX template reactivity, component formatting, and accessibility
- [Spell Plugin](#spell-plugin) - Optional spell checking

## Quick Reference

| Rule ID | Category | Auto-fix | Default | Description |
|---------|----------|----------|---------|-------------|
| `quotes` | Core | ✅ | warn | Enforce consistent quote style |
| `indent` | Core | ✅ | warn | Enforce consistent indentation |
| `no-debugger` | Core | ✅ | error | Disallow debugger statements |
| `no-console` | Core | ❌ | warn | Disallow console statements |
| `no-template-curly-in-string` | Core | ❌ | error | Disallow template literal placeholder syntax in regular strings |
| `no-cond-assign` | Core | ❌ | error | Disallow assignment in conditional expressions |
| `pickier/no-unused-vars` | General | ❌ | error | Disallow unused variables |
| `pickier/prefer-const` | General | ✅ | error | Require const declarations for variables that are never reassigned |
| `pickier/prefer-template` | General | ✅ | warn | Require template literals instead of string concatenation |
| `pickier/sort-imports` | Sort | ✅ | off | Enforce sorted import declarations |
| `pickier/sort-named-imports` | Sort | ✅ | off | Enforce sorted named imports |
| `pickier/sort-exports` | Sort | ✅ | off | Enforce sorted export declarations |
| `pickier/sort-objects` | Sort | ✅ | off | Enforce sorted object properties |
| `pickier/sort-keys` | Sort | ✅ | off | Enforce sorted object keys |
| `pickier/sort-classes` | Sort | ✅ | off | Enforce sorted class members |
| `pickier/sort-enums` | Sort | ✅ | off | Enforce sorted enum members |
| `pickier/sort-heritage-clauses` | Sort | ✅ | off | Enforce sorted heritage clauses |
| `pickier/sort-tailwind-classes` | Sort | ✅ | off | Enforce canonical Tailwind CSS class order |
| `pickier/no-margin-spaced-components` | stx | ❌ | warn | Disallow `space-*`/`divide-*` on the parent of an stx component |
| `regexp/no-super-linear-backtracking` | RegExp | ❌ | error | Disallow exponential backtracking in regexes |
| `regexp/no-unused-capturing-group` | RegExp | ❌ | warn | Disallow unused capturing groups |
| `regexp/no-useless-lazy` | RegExp | ✅ | warn | Disallow useless lazy quantifiers |
| `style/keyword-spacing` | Style | Yes | off | Require space before/after keywords |
| `style/arrow-spacing` | Style | Yes | off | Require space before/after `=>` |
| `style/space-infix-ops` | Style | Yes | off | Require spacing around operators |
| `style/object-curly-spacing` | Style | Yes | off | Require spaces inside `{ }` |
| `style/comma-dangle` | Style | Yes | off | Require trailing commas in multiline |
| `style/comma-spacing` | Style | Yes | off | Require space after commas |
| `style/arrow-parens` | Style | Yes | off | Require parens around arrow params |
| `style/no-floating-decimal` | Style | Yes | off | Disallow `.5` and `2.` |
| `style/new-parens` | Style | Yes | off | Require `new Foo()` not `new Foo` |
| `style/no-mixed-operators` | Style | No | off | No mixing `&&`/`||`/`??` without parens |
| `style/*` | Style | varies | varies | 50 total style rules ([see full list](/rules/style)) |
| `ts/member-delimiter-style` | TypeScript | Yes | off | Consistent delimiters in interfaces |
| `ts/type-annotation-spacing` | TypeScript | Yes | off | Spacing around type annotation `:` |
| `ts/type-generic-spacing` | TypeScript | Yes | off | No spaces inside generic brackets |
| `ts/type-named-tuple-spacing` | TypeScript | Yes | off | Space after `:` in named tuples |
| `markdown/*` | Markdown | Yes | varies | Various markdown formatting rules |
| `shell/command-substitution` | Shell | Yes | error | Use `$()` instead of backticks |
| `shell/no-eval` | Shell | No | error | Disallow eval in shell scripts |
| `shell/no-broken-redirect` | Shell | No | error | Detect incorrect redirect ordering |
| `shell/indent` | Shell | Yes | warn | Consistent shell indentation |
| `shell/function-style` | Shell | Yes | warn | POSIX-compatible function style |
| `shell/prefer-double-brackets` | Shell | Yes | warn | `[[ ]]` over `[ ]` for bash/zsh |
| `shell/*` | Shell | varies | varies | 21 total shell rules ([see full list](/rules/shell)) |
| `stx/no-inline-dom-access` | STX | Yes | warn | Prefer STX reactive primitives (`onMount`, `useEventListener`, ref signals, `navigate`, `refresh`) over DOM selectors/listeners |
| `stx/max-attributes-per-line` | STX | Yes | warn | Enforce maximum attributes per line on components and HTML tags (default: 3) |
| `stx/*` | STX | varies | varies | 60 total STX template & component rules ([see full list](/rules/stx)) |
| `spell/check` | Spell | No | off | Check spelling in all text (requires `ts-spell-check`) |
| `spell/check-comments` | Spell | No | off | Check spelling in comments only |
| `spell/check-markdown` | Spell | No | off | Check spelling in markdown files |

## Core Rules

Core rules are built-in and always available. These catch common code quality issues.

### quotes
- **Default:** `warn`
- **Auto-fix:** ✅
- **Config:** `format.quotes` (default: `'single'`)

Enforces consistent use of single or double quotes.

```ts
// ❌ Bad (when format.quotes: 'single')
const msg = "Hello"

// ✅ Good
const msg = 'Hello'
```

[Full documentation →](./no-debugger.md)

### indent
- **Default:** `warn`
- **Auto-fix:** ✅
- **Config:** `format.indent`, `format.indentStyle`

Enforces consistent indentation (spaces or tabs).

```ts
// ❌ Bad (when format.indent: 2, format.indentStyle: 'spaces')
function test() {
    return true  // 4 spaces
}

// ✅ Good
function test() {
  return true  // 2 spaces
}
```

### no-debugger
- **Default:** `error`
- **Auto-fix:** ✅
- **Config:** `rules.noDebugger`

Disallows debugger statements to prevent them from being committed.

```ts
// ❌ Bad
function debug() {
  debugger
  return value
}

// ✅ Good
function debug() {
  return value
}
```

[Full documentation →](./no-debugger.md)

### no-console
- **Default:** `warn`
- **Auto-fix:** ❌
- **Config:** `rules.noConsole`

Warns about console statements that should be removed before production.

```ts
// ❌ Bad
console.log('Debug info')
console.warn('Warning')

// ✅ Good
logger.info('Info')  // Use proper logging library
```

[Full documentation →](./no-console.md)

### no-template-curly-in-string
- **Default:** `error`
- **Auto-fix:** ❌
- **Config:** `rules.noTemplateCurlyInString`

Disallows template literal placeholder syntax in regular strings (likely a mistake).

```ts
// ❌ Bad
const message = "Hello ${name}"  // Won't interpolate!

// ✅ Good
const message = `Hello ${name}`  // Will interpolate
```

[Full documentation →](./no-template-curly-in-string.md)

### no-cond-assign
- **Default:** `error`
- **Auto-fix:** ❌
- **Config:** `rules.noCondAssign`

Disallows assignment operators in conditional expressions (likely a typo for `===`).

```ts
// ❌ Bad
if (user = getUser()) {  // Assignment instead of comparison!
  // ...
}

// ✅ Good
if (user === getUser()) {
  // ...
}

// ✅ Also good (intentional assignment wrapped in parens)
if ((user = getUser())) {
  // ...
}
```

[Full documentation →](./no-cond-assign.md)

## ESLint Plugin

The `eslint/` plugin provides a legacy compatibility layer for ESLint rule names. These rules are duplicates of the `general/` and `quality/` plugins, allowing for a smooth migration from ESLint.

**Note:** It's recommended to use the `general/` or `quality/` prefixes for new configurations, as the `eslint/` prefix is maintained only for backward compatibility.

[See General Plugin](#general-plugin) and [Quality Plugin](#quality-plugin) for the actual rule implementations.

## General Plugin

The `general/` plugin contains error detection and possible problems rules. These rules catch common programming errors and potential bugs.

### Available Rules

All rules in this plugin can be referenced with either `general/rule-name` or `eslint/rule-name` (for compatibility).

**Error Detection:**
- `array-callback-return` - Enforce return statements in array callbacks
- `constructor-super` - Require super() calls in constructors
- `for-direction` - Enforce "for" loop update clause moving counter in the right direction
- `getter-return` - Enforce return statements in getters
- `no-async-promise-executor` - Disallow async promise executor
- `no-compare-neg-zero` - Disallow comparing against -0
- `no-cond-assign` - Disallow assignment in conditional expressions
- `no-const-assign` - Disallow reassigning const variables
- `no-constant-condition` - Disallow constant expressions in conditions
- `no-constructor-return` - Disallow returning value from constructor
- `no-dupe-class-members` - Disallow duplicate class members
- `no-dupe-keys` - Disallow duplicate keys in object literals
- `no-duplicate-case` - Disallow duplicate case labels
- `no-empty-pattern` - Disallow empty destructuring patterns
- `no-fallthrough` - Disallow fallthrough of case statements
- `no-irregular-whitespace` - Disallow irregular whitespace
- `no-loss-of-precision` - Disallow number literals that lose precision
- `no-promise-executor-return` - Disallow returning values from Promise executor
- `no-redeclare` - Disallow variable redeclaration
- `no-self-assign` - Disallow assignments where both sides are exactly the same
- `no-self-compare` - Disallow comparisons where both sides are exactly the same
- `no-sparse-arrays` - Disallow sparse arrays
- `no-undef` - Disallow undeclared variables
- `no-unsafe-negation` - Disallow negating the left operand of relational operators
- `no-unreachable` - Disallow unreachable code after return, throw, continue, and break
- `no-unused-vars` - Disallow unused variables
- `no-useless-catch` - Disallow unnecessary catch clauses
- `prefer-const` - Require const declarations for variables that are never reassigned
- `prefer-object-spread` - Prefer object spread over Object.assign
- `prefer-template` - Require template literals instead of string concatenation
- `use-isnan` - Require calls to isNaN() when checking for NaN
- `valid-typeof` - Enforce comparing typeof expressions against valid strings

## Quality Plugin

The `quality/` plugin contains best practices and code quality rules. These rules enforce coding standards and prevent common antipatterns.

### Available Rules

All rules in this plugin can be referenced with either `quality/rule-name` or `eslint/rule-name` (for compatibility).

**Best Practices:**
- `default-case` - Require default cases in switch statements
- `eqeqeq` - Require === and !==
- `no-alert` - Disallow the use of alert, confirm, and prompt
- `no-await-in-loop` - Disallow await inside of loops
- `no-caller` - Disallow use of caller/callee
- `no-case-declarations` - Disallow lexical declarations in case clauses
- `no-else-return` - Disallow else blocks after return statements
- `no-empty` - Disallow empty block statements
- `no-empty-function` - Disallow empty functions
- `no-eval` - Disallow eval()
- `no-extend-native` - Disallow extending native types
- `no-global-assign` - Disallow assignment to native objects
- `no-implied-eval` - Disallow implied eval()
- `no-iterator` - Disallow the `__iterator__` property
- `no-new` - Disallow new operators outside of assignments
- `no-new-func` - Disallow new operators with Function object
- `no-new-wrappers` - Disallow new operators with String, Number, and Boolean
- `no-octal` - Disallow octal literals
- `no-param-reassign` - Disallow reassignment of function parameters
- `no-proto` - Disallow the `__proto__` property
- `no-return-assign` - Disallow assignment in return statement
- `no-shadow` - Disallow variable declarations from shadowing outer scope
- `no-throw-literal` - Disallow throwing literals as exceptions
- `no-use-before-define` - Disallow use of variables before they are defined
- `no-useless-call` - Disallow unnecessary .call() and .apply()
- `no-with` - Disallow with statements
- `require-await` - Disallow async functions which have no await expression

**Code Quality & Complexity:**
- `complexity` - Enforce a maximum cyclomatic complexity
- `max-depth` - Enforce a maximum depth that blocks can be nested
- `max-lines-per-function` - Enforce a maximum number of lines per function
- `no-extra-boolean-cast` - Disallow unnecessary boolean casts
- `no-lonely-if` - Disallow if statements as the only statement in else blocks
- `no-sequences` - Disallow comma operators
- `no-useless-concat` - Disallow unnecessary concatenation of strings
- `no-useless-escape` - Disallow unnecessary escape characters
- `no-useless-rename` - Disallow renaming import, export, and destructured assignments
- `no-useless-return` - Disallow redundant return statements
- `no-var` - Require let or const instead of var
- `prefer-arrow-callback` - Require arrow functions as callbacks

## Pickier Plugin

The `pickier/` plugin contains sorting and import organization rules specific to Pickier.

### Available Rules

**Sort Rules:**
- `sort-exports` - Enforce sorted export declarations
- `sort-objects` - Enforce sorted object properties
- `sort-imports` - Enforce sorted import declarations
- `sort-named-imports` - Enforce sorted named imports
- `sort-heritage-clauses` - Enforce sorted heritage clauses (extends/implements)
- `sort-keys` - Enforce sorted object keys
- `sort-tailwind-classes` - Enforce canonical Tailwind CSS class order ([docs](./sort-tailwind-classes.md))

**Import Rules:**
- `import-dedupe` - Remove duplicate imports
- `import-first` - Ensure imports come first
- `import-named` - Ensure named imports exist in the module
- `import-no-cycle` - Prevent import cycles
- `import-no-unresolved` - Ensure imports point to valid files
- `no-import-dist` - Disallow importing from dist folders
- `no-import-node-modules-by-path` - Disallow importing node_modules by path
- `no-duplicate-imports` - Disallow duplicate imports

**Style Rules:**
- `top-level-function` - Enforce top-level function declarations

**stx Rules:**
- `no-margin-spaced-components` - Disallow `space-*`/`divide-*` on the parent of an stx component ([docs](./no-margin-spaced-components.md))

## Style Plugin

The `style/` plugin enforces code style and formatting conventions. **50 rules** (34 with auto-fix).

### Available Rules

**Spacing:**

- `keyword-spacing` - Require space before/after keywords
- `arrow-spacing` - Require space before/after `=>`
- `space-infix-ops` - Require spacing around infix operators
- `object-curly-spacing` - Require spaces inside `{ }` in objects
- `block-spacing` - Require spaces inside single-line blocks
- `space-before-blocks` - Require space before opening brace
- `comma-spacing` - Require space after commas
- `semi-spacing` - No space before `;`, space after
- `rest-spread-spacing` - No space after `...`
- `key-spacing` - Require space after `:` in object properties
- `computed-property-spacing` - No spaces inside `[expr]`
- `array-bracket-spacing` - No spaces inside `[ ]`
- `space-in-parens` - No spaces inside `( )`
- `template-curly-spacing` - No spaces inside `${ }`
- `space-unary-ops` - Space after word unary ops, none after symbol ops
- `switch-colon-spacing` - Spacing around `:` in case/default
- `generator-star-spacing` - Enforce `function* foo()` spacing
- `yield-star-spacing` - Enforce `yield* expr` spacing
- `function-call-spacing` - No space between function name and `(`
- `template-tag-spacing` - No space between tag and template literal
- `no-whitespace-before-property` - No whitespace before `.` or `?.`
- `spaced-comment` - Require space after `//` and `/*`

**Punctuation & Parens:**

- `comma-dangle` - Require trailing commas in multiline
- `arrow-parens` - Require parentheses around arrow params
- `space-before-function-paren` - Control spacing before `(` in functions
- `quote-props` - Remove unnecessary quotes from object keys
- `no-floating-decimal` - Disallow `.5` and `2.`
- `new-parens` - Require `new Foo()` not `new Foo`
- `no-extra-parens` - Remove redundant parens in `return (x)`
- `wrap-iife` - Require parens around IIFEs

**Line Breaks & Blocks:**

- `comma-style` - Enforce comma-last style
- `dot-location` - Dot on property line in chained calls
- `operator-linebreak` - Operators at start of continued lines
- `multiline-ternary` - Consistent multiline ternary expressions
- `padded-blocks` - No empty lines after `{` / before `}`
- `lines-between-class-members` - Blank line between class members
- `brace-style` - Consistent brace style
- `curly` - Consistent use of curly braces
- `max-statements-per-line` - Limit statements per line
- `if-newline` - Newline after `if` without braces
- `consistent-chaining` - Consistent line breaks in method chains
- `consistent-list-newline` - Consistent newlines in arrays/objects/imports
- `indent-unindent` - Consistent indentation in tagged templates

**Expression Rules:**

- `no-mixed-operators` - No mixing `&&`/`||`/`??` without parens
- `indent-binary-ops` - Consistent indentation of binary op continuation lines

**Whitespace:**

- `no-multi-spaces` - No multiple consecutive spaces
- `no-multiple-empty-lines` - No multiple consecutive blank lines
- `no-trailing-spaces` - No trailing whitespace
- `no-tabs` - No tab characters (when using spaces)
- `no-mixed-spaces-and-tabs` - No mixed indentation

## TypeScript Plugin

The `ts/` plugin contains TypeScript-specific linting rules. **13 rules** (7 with auto-fix).

### Available Rules

**Type Safety:**

- `no-explicit-any` - Disallow the `any` type
- `no-unsafe-assignment` - Disallow assigning `any` typed values
- `no-floating-promises` - Require promises to be awaited, returned, or `.catch()`'d
- `no-misused-promises` - Disallow promises in places not designed for them
- `prefer-nullish-coalescing` - Prefer `??` over `||` for null/undefined checks
- `prefer-optional-chain` - Prefer `?.` over chained `&&`

**Module Rules:**

- `no-require-imports` - Disallow `require()` imports
- `no-ts-export-equal` - Disallow `export =` syntax
- `no-top-level-await` - Disallow top-level `await`

**Formatting:**

- `member-delimiter-style` - Enforce consistent `;` or `,` in interfaces/type literals
- `type-annotation-spacing` - Consistent spacing around `:` in type annotations
- `type-generic-spacing` - No spaces inside generic angle brackets
- `type-named-tuple-spacing` - Require space after `:` in named tuples

## RegExp Plugin

The `regexp/` plugin provides regular expression safety and optimization rules.

### Available Rules

- `no-super-linear-backtracking` - Disallow exponential backtracking (ReDoS prevention)
- `no-unused-capturing-group` - Disallow unused capturing groups
- `no-useless-lazy` - Disallow useless lazy quantifiers

## Markdown Plugin

The `markdown/` plugin provides 53+ rules for markdown linting and formatting. See [Markdown Rules Documentation](./markdown.md) for full details.

### Rule Categories

**Heading Rules (11 rules):**
- `heading-increment`, `heading-style`, `no-missing-space-atx`, `no-multiple-space-atx`
- `no-missing-space-closed-atx`, `no-multiple-space-closed-atx`
- `blanks-around-headings`, `heading-start-left`, `no-duplicate-heading`
- `single-title`, `no-trailing-punctuation`

**List Rules (6 rules):**
- `ul-style`, `list-indent`, `ul-indent`, `ol-prefix`
- `list-marker-space`, `blanks-around-lists`

**Whitespace Rules (9 rules):**
- `no-trailing-spaces`, `no-hard-tabs`, `no-multiple-blanks`
- `no-multiple-space-blockquote`, `no-blanks-blockquote`
- `blanks-around-fences`, `single-trailing-newline`, `blanks-around-tables`

**Link Rules (9 rules):**
- `no-reversed-links`, `no-bare-urls`, `no-space-in-links`
- `no-empty-links`, `link-fragments`, `reference-links-images`
- `link-image-reference-definitions`, `link-image-style`, `descriptive-link-text`

**Code Rules (5 rules):**
- `line-length`, `commands-show-output`, `fenced-code-language`
- `code-block-style`, `code-fence-style`

**Emphasis/Strong Rules (5 rules):**
- `no-emphasis-as-heading`, `no-space-in-emphasis`, `no-space-in-code`
- `emphasis-style`, `strong-style`

**Other Rules (8 rules):**
- `no-inline-html`, `hr-style`, `first-line-heading`
- `required-headings`, `proper-names`, `no-alt-text`
- `table-pipe-style`, `table-column-count`, `table-column-style`

## Shell Plugin

The `shell/` plugin provides 21 rules for linting and formatting shell scripts (`.sh`, `.bash`, `.zsh`). Files are also detected by shebang. See [Shell Rules Documentation](./shell.md) for full details.

### Rule Categories

**Error Prevention (8 rules):**
- `command-substitution`, `quote-variables`, `no-cd-without-check`, `no-eval`
- `no-useless-cat`, `no-ls-parsing`, `no-variable-in-single-quotes`, `no-exit-in-subshell`

**Style (7 rules):**
- `shebang`, `indent`, `function-style`, `operator-spacing`
- `keyword-spacing`, `no-trailing-semicolons`, `no-trailing-whitespace`

**Best Practices (6 rules):**
- `prefer-double-brackets`, `set-options`, `prefer-printf`
- `consistent-case-terminators`, `no-broken-redirect`, `heredoc-indent`

## STX Plugin

The `stx/` plugin provides 60 rules for linting and formatting STX templates (`.stx`), including reactive DOM migration (`stx/no-inline-dom-access`), configurable component attribute wrapping (`stx/max-attributes-per-line`, also active on `.html`/`.htm`), accessibility, and embedded `<script>` checks. See [STX Rules Documentation](./stx.md) for full details.

### STX Rule Categories

**Reactivity & Embedded Scripts (7 rules):**

- `no-inline-dom-access`, `script-no-var`, `script-prefer-const`, `script-quotes`
- `script-sort-imports`, `script-imports`, `no-unused-script-imports`

**Layout & Attribute Formatting (21 rules):**

- `max-attributes-per-line`, `first-attribute-linebreak`, `html-closing-bracket-newline`, `html-closing-bracket-spacing`
- `attribute-quotes`, `attributes-order`, `no-spaces-around-equal-signs-in-attribute`, `no-multi-spaces`
- `html-self-closing`, `html-indent`, `element-newline`, `padding-line-between-blocks`
- `mustache-interpolation-spacing`, `no-useless-mustaches`, `no-duplicate-class`, `no-empty-attribute`
- `prefer-shorthand-boolean-attribute`, `consistent-directive-style`, `html-comment-content-spacing`
- `no-trailing-spaces`, `no-multiple-empty-lines`

**Component Correctness, A11y & Security (32 rules):**

- `require-for-key`, `no-duplicate-attributes`, `no-duplicate-id`, `no-unclosed-tags`
- `no-use-if-with-for`, `no-empty-block`, `component-name-casing`, `no-lone-template`
- `prefer-button-type`, `no-target-blank`, `require-img-alt`, `no-aria-hidden-on-focusable`, `no-script-url`, and more

## Spell Plugin

The `spell/` plugin provides optional spell-checking rules powered by [ts-spell-check](https://github.com/stacksjs/ts-spell-check). Install `ts-spell-check` to enable. See [Spell Rules Documentation](./spell.md) for full details.

### Available Rules

- `spell/check` — Check spelling in all text content
- `spell/check-comments` — Check spelling in comments only
- `spell/check-markdown` — Check spelling in markdown files only

---

## Disabling Rules

All rules support disable directives using the `pickier` prefix (or `eslint` for compatibility):

```ts
// Disable next line for specific rule
// pickier-disable-next-line no-debugger
debugger

// Disable multiple rules
// pickier-disable-next-line no-debugger, no-console
debugger; console.log('test')

// Disable for a block
/* pickier-disable no-console */
console.log('debug 1')
console.log('debug 2')
/* pickier-enable no-console */

// Disable for entire file (at top)
/* pickier-disable no-console */

// Note: eslint-disable-next-line also works for compatibility
// eslint-disable-next-line no-console
console.log('compatible')
```

## Configuration

See [Configuration Guide](../config.md) and [Advanced Configuration](../advanced/configuration.md) for detailed configuration options.

## Best Practices

1. **Start with defaults** - Pickier's defaults are carefully chosen
2. **Enable sort rules gradually** - They can cause large diffs initially
3. **Use disable comments sparingly** - Fix the issue instead when possible
4. **Prefix intentionally unused vars** - Use `_name` instead of disabling the rule
5. **Run with --fix** - Most issues are auto-fixable
6. **Add pre-commit hooks** - Catch issues before they're committed

## Related

- [CLI Reference](../cli.md)
- [Configuration Guide](../config.md)
- [VS Code Extension](../vscode.md)
