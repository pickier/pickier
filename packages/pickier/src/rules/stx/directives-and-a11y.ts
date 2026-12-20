import type { LintIssue, RuleModule } from '../../types'
import type { StxTagToken, TextEdit } from './_parser'
import { applyTextEdits, isInsidePreformatted, parseStx, VOID_HTML_TAGS } from './_parser'

// ---------------------------------------------------------------------------
// stx/consistent-directive-style
// ---------------------------------------------------------------------------

const VUE_TO_STX_MAP: Record<string, string> = {
  'v-if': ':if',
  'v-else-if': ':else-if',
  'v-else': ':else',
  'v-for': ':for',
  'v-show': ':show',
  'v-text': ':text',
  'v-html': ':html',
  'v-model': ':model',
}

function normalizeDirectiveName(name: string): string | null {
  const lower = name.toLowerCase()
  if (VUE_TO_STX_MAP[lower])
    return VUE_TO_STX_MAP[lower]!
  if (lower.startsWith('v-bind:'))
    return `:${name.slice(7)}`
  if (lower.startsWith('x-bind:'))
    return `:${name.slice(7)}`
  if (lower.startsWith('v-on:'))
    return `@${name.slice(5)}`
  if (lower.startsWith('x-on:'))
    return `@${name.slice(5)}`
  return null
}

export const consistentDirectiveStyleRule: RuleModule = {
  meta: {
    docs: 'Enforce idiomatic STX shorthand directives (`:if`, `:for`, `:prop`, `@event`) instead of verbose `v-bind:` / `v-on:` / `v-if` / `x-bind:` / `x-on:` forms.',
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

      for (const attr of tok.attributes) {
        if (attr.isTemplateDirective)
          continue
        const preferred = normalizeDirectiveName(attr.name)
        if (preferred) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/consistent-directive-style',
            message: `Use STX shorthand '${preferred}' instead of '${attr.name}' on <${tok.tagName}>`,
            severity: 'warning',
            help: `Replace '${attr.name}' with '${preferred}' or run with --fix.`,
          })
        }
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (attr.isTemplateDirective)
          continue
        const preferred = normalizeDirectiveName(attr.name)
        if (preferred) {
          edits.push({ start: attr.nameStart, end: attr.nameEnd, replacement: preferred })
        }
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-nested-interactive
// ---------------------------------------------------------------------------

const INTERACTIVE_TAGS = new Set(['a', 'button', 'details', 'input', 'select', 'textarea'])

export const noNestedInteractiveRule: RuleModule = {
  meta: {
    docs: 'Disallow nesting interactive HTML elements (e.g. `<a>` inside `<button>` or `<button>` inside `<a>`).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []
    const interactiveStack: Array<{ tagName: string, lower: string, line: number }> = []

    for (const tok of parsed.tokens) {
      if (tok.kind === 'comment' || tok.kind === 'doctype')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const lower = tok.tagName.toLowerCase()
      if (tok.kind === 'open') {
        const isInteractive = INTERACTIVE_TAGS.has(lower)
          // `<summary>` is expected inside `<details>` — don't flag `<details>` as blocking `<summary>` or nested inputs inside `<details>`
          && lower !== 'details'

        if (isInteractive && interactiveStack.length > 0) {
          const ancestor = interactiveStack[interactiveStack.length - 1]!
          issues.push({
            filePath: ctx.filePath,
            line: tok.line,
            column: tok.column,
            ruleId: 'stx/no-nested-interactive',
            message: `Interactive element <${tok.tagName}> must not be nested inside <${ancestor.tagName}> (opened on line ${ancestor.line})`,
            severity: 'error',
            help: 'Separate nested interactive controls into siblings so keyboard navigation and screen readers work reliably.',
          })
        }

        if (isInteractive && !tok.selfClosing && !tok.isVoid && !VOID_HTML_TAGS.has(lower)) {
          interactiveStack.push({ tagName: tok.tagName, lower, line: tok.line })
        }
      }
      else if (tok.kind === 'close') {
        for (let k = interactiveStack.length - 1; k >= 0; k--) {
          if (interactiveStack[k]!.lower === lower) {
            interactiveStack.length = k
            break
          }
        }
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-positive-tabindex
// ---------------------------------------------------------------------------

export const noPositiveTabindexRule: RuleModule = {
  meta: {
    docs: 'Disallow positive `tabindex` values (`> 0`) which disrupt natural keyboard focus order.',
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

      const tabAttr = tok.attributes.find(a => a.name.toLowerCase() === 'tabindex' && !a.isDynamic && a.value !== null)
      if (!tabAttr || tabAttr.value === null)
        continue
      const num = Number(tabAttr.value.trim())
      if (Number.isFinite(num) && num > 0) {
        issues.push({
          filePath: ctx.filePath,
          line: tabAttr.line,
          column: tabAttr.column,
          ruleId: 'stx/no-positive-tabindex',
          message: `Avoid positive tabindex="${tabAttr.value}" on <${tok.tagName}>; use "0" or "-1" instead`,
          severity: 'warning',
          help: 'Positive `tabindex` values break keyboard navigation order. Use `tabindex="0"` for natural order or `tabindex="-1"` for programmatic focus.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/valid-else & stx/no-dupe-else-if
// ---------------------------------------------------------------------------

function getConditionalDirective(tok: StxTagToken): { kind: 'if' | 'else-if' | 'else', expr: string, line: number, column: number } | null {
  for (const attr of tok.attributes) {
    if (attr.name === ':if' || attr.name === 'v-if')
      return { kind: 'if', expr: (attr.value ?? '').trim(), line: attr.line, column: attr.column }
    if (attr.name === ':else-if' || attr.name === 'v-else-if')
      return { kind: 'else-if', expr: (attr.value ?? '').trim(), line: attr.line, column: attr.column }
    if (attr.name === ':else' || attr.name === 'v-else')
      return { kind: 'else', expr: '', line: attr.line, column: attr.column }
  }
  return null
}

/**
 * Walk sibling elements at each depth level to track conditional chains (`:if` -> `:else-if` -> `:else`).
 */
function walkConditionalChains(content: string): {
  orphans: Array<{ tok: StxTagToken, kind: 'else-if' | 'else', line: number, column: number }>
  dupes: Array<{ tok: StxTagToken, expr: string, line: number, column: number }>
} {
  const parsed = parseStx(content)
  const orphans: Array<{ tok: StxTagToken, kind: 'else-if' | 'else', line: number, column: number }> = []
  const dupes: Array<{ tok: StxTagToken, expr: string, line: number, column: number }> = []

  // Per depth level: track active chain's seen condition expressions (null if no active chain)
  const chainAtDepth: Array<Set<string> | null> = [null]
  let depth = 0

  for (const tok of parsed.tokens) {
    if (tok.kind === 'comment' || tok.kind === 'doctype')
      continue
    if (isInsidePreformatted(parsed, tok.start))
      continue

    const lower = tok.tagName.toLowerCase()
    if (tok.kind === 'open') {
      const cond = getConditionalDirective(tok)
      const activeChain = chainAtDepth[depth] ?? null

      if (cond) {
        if (cond.kind === 'if') {
          chainAtDepth[depth] = new Set(cond.expr ? [cond.expr] : [])
        }
        else if (cond.kind === 'else-if') {
          if (!activeChain) {
            orphans.push({ tok, kind: 'else-if', line: cond.line, column: cond.column })
            chainAtDepth[depth] = new Set(cond.expr ? [cond.expr] : [])
          }
          else {
            if (cond.expr && activeChain.has(cond.expr))
              dupes.push({ tok, expr: cond.expr, line: cond.line, column: cond.column })
            if (cond.expr)
              activeChain.add(cond.expr)
          }
        }
        else if (cond.kind === 'else') {
          if (!activeChain)
            orphans.push({ tok, kind: 'else', line: cond.line, column: cond.column })
          // `:else` ends the chain
          chainAtDepth[depth] = null
        }
      }
      else {
        // Non-conditional sibling breaks any active chain at this depth
        chainAtDepth[depth] = null
      }

      if (!tok.selfClosing && !tok.isVoid && !VOID_HTML_TAGS.has(lower) && lower !== 'script' && lower !== 'style') {
        depth++
        chainAtDepth[depth] = null
      }
    }
    else if (tok.kind === 'close') {
      if (lower !== 'script' && lower !== 'style') {
        chainAtDepth[depth] = null
        depth = Math.max(0, depth - 1)
      }
    }
  }

  return { orphans, dupes }
}

export const validElseRule: RuleModule = {
  meta: {
    docs: 'Require `:else` and `:else-if` elements to immediately follow a sibling element with `:if` or `:else-if`.',
    recommended: true,
  },

  check: (content, ctx) => {
    const { orphans } = walkConditionalChains(content)
    return orphans.map(o => ({
      filePath: ctx.filePath,
      line: o.line,
      column: o.column,
      ruleId: 'stx/valid-else',
      message: `':${o.kind}' on <${o.tok.tagName}> has no matching preceding ':if' or ':else-if' sibling`,
      severity: 'error' as const,
      help: 'Place `:else` / `:else-if` immediately after an element with `:if` or `:else-if` at the same nesting level.',
    }))
  },
}

export const noDupeElseIfRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate conditions in chained `:if` / `:else-if` sibling elements.',
    recommended: true,
  },

  check: (content, ctx) => {
    const { dupes } = walkConditionalChains(content)
    return dupes.map(d => ({
      filePath: ctx.filePath,
      line: d.line,
      column: d.column,
      ruleId: 'stx/no-dupe-else-if',
      message: `Duplicate condition '${d.expr}' in ':else-if' chain on <${d.tok.tagName}>`,
      severity: 'error' as const,
      help: 'This branch can never be reached because an earlier `:if` / `:else-if` already checked the same condition.',
    }))
  },
}

// ---------------------------------------------------------------------------
// stx/no-empty-attribute
// ---------------------------------------------------------------------------

const NON_EMPTY_ATTRS = new Set(['class', 'id', 'style', 'href', 'src'])

export const noEmptyAttributeRule: RuleModule = {
  meta: {
    docs: 'Disallow empty `class=""`, `id=""`, `style=""`, `href=""`, or `src=""` attributes.',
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

      for (const attr of tok.attributes) {
        if (attr.isDynamic || attr.isEvent || attr.isTemplateDirective || !attr.hasEqual || attr.value === null)
          continue
        if (NON_EMPTY_ATTRS.has(attr.name.toLowerCase()) && attr.value.trim() === '') {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/no-empty-attribute',
            message: `Unexpected empty '${attr.name}=""' attribute on <${tok.tagName}>`,
            severity: 'warning',
            help: `Remove the empty '${attr.name}' attribute or provide a non-empty value.`,
          })
        }
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (attr.isDynamic || attr.isEvent || attr.isTemplateDirective || !attr.hasEqual || attr.value === null)
          continue
        if (NON_EMPTY_ATTRS.has(attr.name.toLowerCase()) && attr.value.trim() === '') {
          // Remove attribute along with its leading space or entire attribute line on multiline tags
          let removeStart = attr.start
          const lineStart = parsed.lines.starts[attr.line - 1]!
          const beforeOnLine = content.slice(lineStart, attr.start)
          const afterEnd = attr.end
          if (beforeOnLine.trim() === '' && (content[afterEnd] === '\n' || (content[afterEnd] === '\r' && content[afterEnd + 1] === '\n'))) {
            const eolLen = content[afterEnd] === '\r' ? 2 : 1
            edits.push({ start: lineStart, end: afterEnd + eolLen, replacement: '' })
          }
          else {
            while (removeStart > tok.start && (content[removeStart - 1] === ' ' || content[removeStart - 1] === '\t'))
              removeStart--
            edits.push({ start: removeStart, end: afterEnd, replacement: '' })
          }
        }
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-autofocus (opt-in a11y rule)
// ---------------------------------------------------------------------------

export const noAutofocusRule: RuleModule = {
  meta: {
    docs: 'Disallow the `autofocus` attribute which can disorient screen reader and keyboard users.',
    recommended: false,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      const attr = tok.attributes.find(a => a.baseName.toLowerCase() === 'autofocus')
      if (attr) {
        issues.push({
          filePath: ctx.filePath,
          line: attr.line,
          column: attr.column,
          ruleId: 'stx/no-autofocus',
          message: `Avoid using '${attr.name}' on <${tok.tagName}> for accessibility`,
          severity: 'warning',
          help: 'Manage focus intentionally on user interaction instead of forcing autofocus on page load.',
        })
      }
    }

    return issues
  },
}
