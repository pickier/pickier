# stx

The `stx` plugin provides linting and formatting rules for STX single-file templates (`.stx`) — enforcing reactive client primitives, component attribute wrapping, template hygiene, accessibility, and embedded `<script>` quality.

- Category: Plugin
- Rules: 60 total
- Default: Most rules enabled (`warn` / `error`)
- File types: `.stx` (plus `.html` / `.htm` for `stx/max-attributes-per-line`, and opted-in `.ts` / `.js` modules via `browserGlobs` for `stx/no-inline-dom-access`)

## Overview

The `stx` plugin covers four areas:

- **Reactivity & Client Scripts** — Migrate imperative DOM selectors, event listeners, and navigation calls to STX reactive primitives (`state` ref signals, `useEventListener`, `onMount`, `navigate`, `refresh`, `goBack`, `goForward`, `useHead`), plus embedded `<script>` hygiene
- **Component & Attribute Formatting** — Keep massive one-line components readable via `stx/max-attributes-per-line`, consistent quotes, spacing, bracket alignment, self-closing tags, and indentation
- **Component Correctness** — Catch missing `:key` on `:for`, duplicate attributes/IDs, unclosed tags, `:if` + `:for` on the same element, and casing issues
- **Accessibility & Security** — Enforce `alt` on images, `type` on buttons, `rel="noopener noreferrer"` on `target="_blank"`, no `javascript:` URLs, no `aria-hidden` on focusable elements, and more

## Reactivity (`stx/no-inline-dom-access`)

- **Default:** `warn`
- **Auto-fix:** Yes (in `.stx` client scripts; runs during both `pickier lint --fix` and `pickier format --write`)
- **Options:** `{ browserGlobs?: string[] }`

Detects imperative DOM selectors, `document`/`window` event listeners, and raw navigation or metadata mutations inside `<script client>` (and untyped client `<script>`) blocks, and auto-rewrites safe patterns to STX's native reactive APIs. `<script server>` blocks, external `<script src="...">` tags, and non-JS scripts (`application/json`, `importmap`, etc.) are ignored.

### Auto-Fix Rewrites

| Imperative DOM pattern | Rewritten STX reactive code |
| --- | --- |
| `document.addEventListener('DOMContentLoaded', fn)` | `onMount(fn)` |
| `window.addEventListener('DOMContentLoaded', fn)` | `onMount(fn)` |
| `window.addEventListener('resize', fn)` | `useEventListener('resize', fn)` |
| `document.addEventListener('keydown', fn, { passive: true })` | `useEventListener('keydown', fn, { target: document, passive: true })` |
| `document.body.addEventListener(...)` / `document.documentElement.addEventListener(...)` | `useEventListener(..., { target: document.body })` |
| `document.getElementById('searchBox')` | Hoisted `const searchBox = state<HTMLElement \| null>(null)` + `ref="searchBox"` on matching element + `searchBox()` |
| `document.querySelector('#searchBox')` / `'input#searchBox'` | Hoisted ref signal + `ref="searchBox"` + `searchBox()` |
| `document.querySelector('.unique-cls')` / `'[data-role="modal"]'` | Hoisted ref signal + `ref="..."` when uniquely matched in template |
| `history.back()` / `history.go(-1)` | `goBack()` |
| `history.forward()` / `history.go(1)` | `goForward()` |
| `location.assign(url)` / `location.href = url` | `navigate(url)` |
| `location.replace(url)` | `navigate(url, { replace: true })` |
| `location.reload()` / `window.location.reload()` | `refresh()` |
| `document.title = title` | `useHead({ title })` |

### Example

Before:

```html
<script client>
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('search-input')?.focus()
})
document.addEventListener('keydown', onKeyDown, { passive: true })
</script>

<input id="search-input" type="search" placeholder="Search..." />
```

After (`pickier lint --fix` or `pickier format --write`):

```html
<script client>
const searchInput = state<HTMLElement | null>(null)

onMount(() => {
  searchInput()?.focus()
})
useEventListener('keydown', onKeyDown, { target: document, passive: true })
</script>

<input id="search-input" ref="searchInput" type="search" placeholder="Search..." />
```

### Safety Guarantees

- **Local bindings are respected**: If a script binds `document`, `window`, `history`, or `location` locally (via `const`/`let`/`var`, destructuring, imports, function/arrow parameters, or `catch`), that name is neither reported nor rewritten. If a script binds the STX composable a fix would emit (e.g. its own `useEventListener` or `refresh`), the DOM call is still reported but not rewritten.
- **Collision-safe ref names**: Hyphenated IDs become camelCase (`search-input` becomes `searchInput`). If that identifier is already used in the script (for example, a value signal `const password = state<string>('')`), Pickier falls back to `passwordRef`.
- **Element listeners stay explicit**: Chained `document.getElementById('btn').addEventListener('click', fn)` is reported with guidance to use a template `@click="fn"` binding rather than auto-rewritten, because a ref signal is still `null` when top-level script setup runs.
- **Standalone Web Components & STX strict ignores are respected**: Files containing `<script component>` (standalone custom elements compiled without the STX reactive runtime) are skipped, and STX's own `// stx-strict-ignore` / `// stx-strict-ignore-next-line` directives suppress both diagnostics and auto-fixes.
- **Lint-only patterns**: `querySelectorAll`, `getElementsBy*`, `createElement`, `document.activeElement`, `document.cookie`, `removeEventListener`, and `addEventListener` calls using `AbortSignal` are flagged without unsafe rewrites.

### Linting Browser-Side `.ts` / `.js` Modules (`browserGlobs`)

Client code that lives outside `.stx` files (such as stores or composables) is skipped by default. Opt directories in with `browserGlobs`:

```ts
export default {
  pluginRules: {
    'stx/no-inline-dom-access': ['warn', {
      browserGlobs: ['resources/stores/**/*.ts', 'resources/composables/**/*.ts'],
    }],
  },
}
```

Matched `.ts` / `.js` files are scanned as browser-side code (lint-only, never auto-fixed since modules have no template to stamp `ref="..."` onto).

## Component Attributes Per Line (`stx/max-attributes-per-line`)

- **Default:** `warn` (default limit: `3` attributes per line)
- **Auto-fix:** Yes (runs during both `pickier lint --fix` and `pickier format --write`)
- **File types:** `.stx`, `.html`, `.htm`
- **Config:** `format.maxAttributesPerLine` or rule options for `stx/max-attributes-per-line`

Prevents massive single-line components and tags by enforcing a maximum number of attributes per line.

### Configuration Options

Configure a global default in `format.maxAttributesPerLine`, or override per-rule in `pluginRules`:

```ts
import type { PickierConfig } from 'pickier'

const config: PickierConfig = {
  format: {
    // Allow at most 3 attributes per line (default)
    maxAttributesPerLine: 3,

    // Or set singleline and multiline limits independently:
    // maxAttributesPerLine: { singleline: 3, multiline: 1 },
  },
  pluginRules: {
    // Rule options override format.maxAttributesPerLine:
    'stx/max-attributes-per-line': ['warn', {
      singleline: { max: 3 },
      multiline: { max: 1 },
    }],
  },
}

export default config
```

Supported option shapes:

- `number` (e.g. `1`, `2`, `3`): sets both `singleline` and `multiline` limits to that number
- `{ max: number }`: shorthand to set both limits
- `{ singleline?: number | { max?: number }, multiline?: number | { max?: number } }`: set limits independently for single-line vs. multiline tags

### Attributes Example

Before (`maxAttributesPerLine: 1`):

```html
<DataTable :rows="users" :columns="columns" :loading="isLoading" sortable searchable @sort="onSort" />
```

After (`pickier lint --fix` or `pickier format --write`):

```html
<DataTable
  :rows="users"
  :columns="columns"
  :loading="isLoading"
  sortable
  searchable
  @sort="onSort"
/>
```

Multiline attribute values (such as multi-line object literals) are always kept on their own line, and `<pre>` / `<code>` blocks are left untouched.

## All STX Rules

### Layout & Attribute Formatting

| Rule ID | Auto-fix | Default | Description |
| --- | --- | --- | --- |
| `stx/padding-line-between-blocks` | Yes | warn | Require blank lines between top-level `<script>`, `<style>`, and template blocks |
| `stx/element-newline` | Yes | warn | Split jammed adjacent block elements onto separate lines |
| `stx/no-spaces-around-equal-signs-in-attribute` | Yes | warn | Disallow spaces around `=` in HTML/STX attributes |
| `stx/no-multi-spaces` | Yes | warn | Collapse repeated spaces between attributes |
| `stx/attribute-quotes` | Yes | warn | Enforce double quotes around attribute values |
| `stx/attributes-order` | Yes | off | Enforce canonical STX attribute ordering |
| `stx/max-attributes-per-line` | Yes | warn | Enforce maximum attributes per line (default: 3; also runs on `.html`/`.htm`) |
| `stx/first-attribute-linebreak` | Yes | warn | Enforce linebreak before first attribute on multiline tags |
| `stx/html-closing-bracket-newline` | Yes | warn | Align closing `>` / `/>` on multiline tags |
| `stx/html-closing-bracket-spacing` | Yes | warn | Enforce spacing around `<`, `>`, and `/>` |
| `stx/html-self-closing` | Yes | warn | Prefer self-closing syntax on empty components and void elements |
| `stx/mustache-interpolation-spacing` | Yes | warn | Enforce spaces inside `{{ expr }}` and `{!! expr !!}` |
| `stx/no-useless-mustaches` | Yes | warn | Disallow static string literals inside mustache interpolations |
| `stx/no-duplicate-class` | Yes | warn | Disallow duplicate CSS classes in `class` attributes |
| `stx/no-empty-attribute` | Yes | warn | Disallow empty attribute values |
| `stx/prefer-shorthand-boolean-attribute` | Yes | warn | Prefer `disabled` over `disabled="true"` |
| `stx/consistent-directive-style` | Yes | warn | Enforce consistent STX directive syntax |
| `stx/html-comment-content-spacing` | Yes | warn | Enforce spaces inside `<!-- comment -->` |
| `stx/no-trailing-spaces` | Yes | warn | Disallow trailing spaces outside `<pre>` |
| `stx/no-multiple-empty-lines` | Yes | warn | Collapse consecutive empty lines outside `<pre>` |
| `stx/html-indent` | Yes | warn | Enforce consistent template indentation |

### Component Correctness, Accessibility & Security

| Rule ID | Default | Description |
| --- | --- | --- |
| `stx/require-for-key` | error | Require `:key` alongside `:for` loops |
| `stx/no-duplicate-attributes` | error | Disallow duplicate attributes on the same element |
| `stx/no-duplicate-id` | error | Disallow duplicate static `id` attributes |
| `stx/no-unclosed-tags` | error | Flag unclosed HTML/STX tags |
| `stx/no-use-if-with-for` | warn | Avoid combining `:if` and `:for` on the same element |
| `stx/no-empty-block` | warn | Flag empty `<script>` and `<style>` blocks |
| `stx/component-name-casing` | warn | Enforce PascalCase component names |
| `stx/no-lone-template` | warn | Disallow bare `<template>` wrappers without directives |
| `stx/no-textarea-mustache` | warn | Disallow mustache interpolation inside `<textarea>` |
| `stx/prefer-button-type` | warn | Require explicit `type` attribute on `<button>` |
| `stx/no-target-blank` | warn | Require `rel="noopener noreferrer"` with `target="_blank"` |
| `stx/require-img-alt` | warn | Require `alt` attribute on `<img>` |
| `stx/no-aria-hidden-on-focusable` | error | Disallow `aria-hidden="true"` on focusable elements |
| `stx/no-nested-interactive` | error | Disallow nested interactive controls |
| `stx/no-positive-tabindex` | warn | Disallow positive `tabindex` values |
| `stx/no-script-url` | error | Disallow `javascript:` URLs |
| `stx/no-deprecated-html-tags` | warn | Disallow deprecated HTML tags |
| `stx/require-iframe-title` | warn | Require `title` attribute on `<iframe>` |
| `stx/no-redundant-roles` | warn | Disallow redundant ARIA roles |
| `stx/no-void-element-children` | error | Disallow children or closing tags on void elements |
| `stx/no-empty-heading` | warn | Disallow empty heading elements |
| `stx/require-lang-on-html` | warn | Require `lang` attribute on `<html>` |
| `stx/no-accesskey` | warn | Disallow `accesskey` attributes |
| `stx/no-obsolete-attributes` | warn | Disallow obsolete HTML attributes |
| `stx/no-duplicate-meta` | warn | Disallow duplicate `<meta>` tags |
| `stx/prefer-loading-lazy` | off | Recommend `loading="lazy"` on images |
| `stx/valid-else` | error | Ensure `:else` / `@else` follows a matching conditional |
| `stx/no-dupe-else-if` | error | Disallow duplicate conditions in `:else-if` chains |
| `stx/no-autofocus` | warn | Warn on `autofocus` attribute usage |
| `stx/no-static-inline-styles` | off | Discourage static inline `style` attributes |
| `stx/no-unsafe-raw-html` | warn | Flag unescaped `{!! ... !!}` raw HTML output |

### Embedded `<script>` Rules

| Rule ID | Auto-fix | Default | Description |
| --- | --- | --- | --- |
| `stx/no-inline-dom-access` | Yes | warn | Prefer STX reactive primitives over imperative DOM selectors, listeners, and navigation |
| `stx/script-no-var` | Yes | error | Disallow `var` inside `<script>` blocks |
| `stx/script-prefer-const` | Yes | warn | Prefer `const` for un-reassigned `let` declarations |
| `stx/script-quotes` | Yes | warn | Enforce configured quote style in `<script>` blocks |
| `stx/script-sort-imports` | Yes | warn | Sort named imports inside `<script>` blocks |
| `stx/script-imports` | No | error | Flag duplicate or `dist` imports inside `<script>` blocks |
| `stx/no-unused-script-imports` | Yes | warn | Remove unused imports while preserving template-referenced symbols |
