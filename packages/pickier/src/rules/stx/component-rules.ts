import type { LintIssue, RuleModule } from '../../types'
import { isInsidePreformatted, parseStx, STANDARD_HTML_AND_SVG_TAGS } from './_parser'

// ---------------------------------------------------------------------------
// stx/require-for-key
// ---------------------------------------------------------------------------

export const requireForKeyRule: RuleModule = {
  meta: {
    docs: 'Require `:key` (or `key`) on elements using `:for` / `v-for` / `x-for` list rendering.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length === 0)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      // `<label :for="...">` is HTML's `for` attribute linking to an input id, not a loop directive!
      if (tok.tagName.toLowerCase() === 'label')
        continue

      const forAttr = tok.attributes.find(a => a.name === ':for' || a.name === 'v-for' || a.name === 'x-for')
      if (!forAttr)
        continue

      const hasKey = tok.attributes.some(a => a.name === ':key' || a.name === 'key' || a.name === 'v-bind:key' || a.name === 'x-bind:key')
      if (!hasKey) {
        issues.push({
          filePath: ctx.filePath,
          line: forAttr.line,
          column: forAttr.column,
          ruleId: 'stx/require-for-key',
          message: `Elements with '${forAttr.name}' on <${tok.tagName}> must also specify a ':key' attribute`,
          severity: 'error',
          help: 'Add a unique `:key="..."` attribute (e.g. `:key="item.id"`) so STX can track list item identity cleanly across updates.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-duplicate-attributes
// ---------------------------------------------------------------------------

export const noDuplicateAttributesRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate attributes on the same STX/HTML element or component.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length < 2)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const seenExact = new Set<string>()

      for (const attr of tok.attributes) {
        if (attr.isTemplateDirective)
          continue
        // Normalize `v-bind:foo` / `x-bind:foo` -> `:foo`, `v-on:click` / `x-on:click` -> `@click`
        const normalized = attr.name.toLowerCase()
          .replace(/^(?:v|x)-bind:/, ':')
          .replace(/^(?:v|x)-on:/, '@')

        // Duplicate exact attribute (e.g. two `class`, two `:if`, two `@click`, two `type`).
        // Note: static SSR fallback + reactive binding (e.g. `placeholder="…" :placeholder="t('…')"`,
        // `aria-label="…" :aria-label="…"`, `class="…" :class="…"`) is an intentional STX SSR pattern.
        if (seenExact.has(normalized)) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/no-duplicate-attributes',
            message: `Duplicate attribute '${attr.name}' on <${tok.tagName}>`,
            severity: 'error',
            help: 'Remove or merge the duplicate attribute.',
          })
          continue
        }
        seenExact.add(normalized)
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-use-if-with-for
// ---------------------------------------------------------------------------

export const noUseIfWithForRule: RuleModule = {
  meta: {
    docs: 'Disallow using `:if` and `:for` on the same element.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length < 2)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      if (tok.tagName.toLowerCase() === 'label')
        continue

      const ifAttr = tok.attributes.find(a => a.name === ':if' || a.name === 'v-if')
      const forAttr = tok.attributes.find(a => a.name === ':for' || a.name === 'v-for' || a.name === 'x-for')
      if (ifAttr && forAttr) {
        issues.push({
          filePath: ctx.filePath,
          line: ifAttr.line,
          column: ifAttr.column,
          ruleId: 'stx/no-use-if-with-for',
          message: `Avoid using '${ifAttr.name}' and '${forAttr.name}' on the same <${tok.tagName}> element`,
          severity: 'warning',
          help: 'Move the condition to a wrapping `<template :if="...">` or filter the collection in a `derived()` signal.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-empty-block
// ---------------------------------------------------------------------------

export const noEmptyBlockRule: RuleModule = {
  meta: {
    docs: 'Disallow empty `<script>`, `<style>`, and `<template>` blocks in STX files.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const block of parsed.blocks) {
      // `<script src="...">` and `<style src="...">` are external references, not empty blocks
      if (block.attrs.src !== undefined)
        continue
      if (block.body.trim().length === 0) {
        issues.push({
          filePath: ctx.filePath,
          line: block.openTag.line,
          column: block.openTag.column,
          ruleId: 'stx/no-empty-block',
          message: `Unexpected empty <${block.kind}> block`,
          severity: 'warning',
          help: `Remove the empty <${block.kind}> block or add content to it.`,
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/component-name-casing
// ---------------------------------------------------------------------------

export const componentNameCasingRule: RuleModule = {
  meta: {
    docs: 'Enforce PascalCase naming for custom STX components.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const name = tok.tagName
      // Standard HTML/SVG tags (including camelCase SVG like linearGradient, clipPath, foreignObject)
      if (STANDARD_HTML_AND_SVG_TAGS.has(name) || STANDARD_HTML_AND_SVG_TAGS.has(name.toLowerCase()))
        continue
      // Web Components / Custom Elements must contain a hyphen and be lowercase (`my-widget`)
      if (name.includes('-') && /^[a-z][a-z0-9-]*[a-z0-9]$/.test(name) && !name.includes('--'))
        continue
      // Valid PascalCase component (`HQCoachingStatus`, `StxLink`, `Card`, `UserCard2`)
      if (/^[A-Z][A-Za-z0-9.]*$/.test(name))
        continue

      const pascal = name
        .replace(/[-_]+([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase())
        .replace(/^[a-z]/, c => c.toUpperCase())
      issues.push({
        filePath: ctx.filePath,
        line: tok.line,
        column: tok.column + 1,
        ruleId: 'stx/component-name-casing',
        message: `Component name '${name}' should be PascalCase (expected '${pascal}')`,
        severity: 'warning',
        help: `Rename <${name}> to <${pascal}> so STX recognizes it as a component.`,
      })
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-lone-template
// ---------------------------------------------------------------------------

export const noLoneTemplateRule: RuleModule = {
  meta: {
    docs: 'Disallow unnecessary nested `<template>` wrappers that have no directives or attributes.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []
    let depth = 0

    for (const tok of parsed.tokens) {
      if (isInsidePreformatted(parsed, tok.start))
        continue
      if (tok.kind === 'open' && !tok.selfClosing && !tok.isVoid) {
        if (depth > 0 && tok.tagName.toLowerCase() === 'template' && tok.attributes.length === 0) {
          issues.push({
            filePath: ctx.filePath,
            line: tok.line,
            column: tok.column,
            ruleId: 'stx/no-lone-template',
            message: 'Unnecessary nested <template> without directives or attributes',
            severity: 'warning',
            help: 'Remove the bare `<template>` wrapper or add a directive such as `:if`, `:for`, or a slot attribute.',
          })
        }
        depth++
      }
      else if (tok.kind === 'close') {
        depth = Math.max(0, depth - 1)
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-textarea-mustache
// ---------------------------------------------------------------------------

export const noTextareaMustacheRule: RuleModule = {
  meta: {
    docs: 'Disallow mustache interpolation inside `<textarea>` (use `:value` or `:model` binding instead).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (let i = 0; i < parsed.tokens.length - 1; i++) {
      const open = parsed.tokens[i]!
      const close = parsed.tokens[i + 1]!
      if (open.kind === 'open' && open.tagName.toLowerCase() === 'textarea' && !open.selfClosing
        && close.kind === 'close' && close.tagName.toLowerCase() === 'textarea') {
        const body = content.slice(open.end, close.start)
        const idx = body.indexOf('{{')
        if (idx !== -1 && body.indexOf('}}', idx + 2) !== -1) {
          const pos = parsed.lines.lineCol(open.end + idx)
          issues.push({
            filePath: ctx.filePath,
            line: pos.line,
            column: pos.column,
            ruleId: 'stx/no-textarea-mustache',
            message: 'Unexpected mustache interpolation inside <textarea>; use `:value` or `:model` binding instead',
            severity: 'warning',
            help: 'Bind textarea values with `:value="expr"` or `:model="signal"` instead of `{{ expr }}` inside `<textarea>`.',
          })
        }
      }
    }

    return issues
  },
}
