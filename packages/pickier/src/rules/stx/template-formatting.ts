import type { LintIssue, RuleContext, RuleModule } from '../../types'
import type { StxTagToken, TextEdit } from './_parser'
import { applyTextEdits, BLOCK_HTML_TAGS, INLINE_HTML_TAGS, isInsidePreformatted, parseStx, VOID_HTML_TAGS } from './_parser'

function getIndentUnit(ctx: RuleContext): string {
  const size = ctx.config?.format?.indent ?? 2
  const style = ctx.config?.format?.indentStyle ?? 'spaces'
  return style === 'tabs' ? '\t' : ' '.repeat(size)
}

// ---------------------------------------------------------------------------
// stx/element-newline
// ---------------------------------------------------------------------------

function isStructuralElement(tok: StxTagToken): boolean {
  if (tok.kind === 'comment' || tok.kind === 'doctype')
    return true
  if (tok.isComponent)
    return true
  const lower = tok.tagName.toLowerCase()
  if (BLOCK_HTML_TAGS.has(lower))
    return true
  // Interactive/form elements like <button>, <input>, <label>, <a ...> when placed back-to-back with no text
  if (lower === 'button' || lower === 'input' || lower === 'label' || lower === 'textarea' || lower === 'option' || lower === 'optgroup' || lower === 'svg' || lower === 'path' || lower === 'animate')
    return true
  return false
}

/**
 * Determine whether two adjacent tag tokens on the same line should be split onto
 * separate lines.
 *
 * Examples that SHOULD be split:
 * - `<HQCoachingStatus ... /><h2 ...></h2>` (sibling elements)
 * - `<h2 ...></h2><p ...></p>` (sibling elements)
 * - `<article ...><span ...></span>` (opening container followed immediately by child tag)
 * - `</button></article>` (child close followed by parent close)
 * - `<a ...></a><a ...></a>` (adjacent anchors with no text between them)
 *
 * Examples that should NOT be split:
 * - `<h2 :text="..."></h2>` (empty open+close pair of the SAME element)
 * - `<p>Click <a href="/">here</a> now</p>` (inline text around inline tags)
 * - `<p class="hq-price"><strong :text="..."></strong> <span :text="..."></span></p>` (inline tags inside `<p>` separated by significant space)
 * - `<h3><i class="icon"></i>{{ title }}</h3>` (inline icon + text inside heading)
 */
function shouldSplitAdjacentTags(source: string, prev: StxTagToken, next: StxTagToken): boolean {
  if (prev.endLine !== next.line)
    return false

  // Never split empty open+close pair of the same tag: `<h2 ...></h2>`, `<button ...></button>`, `<i></i>`
  if (prev.kind === 'open' && !prev.selfClosing && next.kind === 'close' && prev.tagName === next.tagName)
    return false

  const between = source.slice(prev.end, next.start)
  // If there is non-whitespace text between them, do NOT split (e.g. `<p>Hello <b>world</b></p>` or `<a>X</a> · <a>Y</a>`)
  if (between.trim().length > 0)
    return false

  // If there is a space between two inline tags (e.g. `<strong>A</strong> <span>B</span>`),
  // that space is rendered visually in HTML — keep them on the same line so we don't change inline spacing!
  if (between.length > 0 && !isStructuralElement(prev) && !isStructuralElement(next))
    return false

  // Inside `<p>` / `<h1>`-`<h6>` / `<span>` / `<a>` / `<button>` / `<label>`:
  // keep inline children on the same line if the tag opens and contains only inline tags (e.g. `<h3><i ...></i>Text</h3>`, `<button><span>...</span></button>`)
  if (prev.kind === 'open' && !prev.selfClosing) {
    const prevLower = prev.tagName.toLowerCase()
    const nextLower = next.tagName.toLowerCase()
    // Keep `<pre><code>` or `<h3><i>` or `<p><strong>` or `<button><span>` inline when child is inline HTML
    if ((prevLower === 'p' || /^h[1-6]$/.test(prevLower) || prevLower === 'button' || prevLower === 'a' || prevLower === 'label' || INLINE_HTML_TAGS.has(prevLower))
      && next.kind === 'open' && INLINE_HTML_TAGS.has(nextLower)) {
      return false
    }
  }
  if (prev.kind === 'close' && next.kind === 'close') {
    const prevLower = prev.tagName.toLowerCase()
    const nextLower = next.tagName.toLowerCase()
    if (INLINE_HTML_TAGS.has(prevLower)
      && (nextLower === 'p' || /^h[1-6]$/.test(nextLower) || nextLower === 'button' || nextLower === 'a' || nextLower === 'label' || INLINE_HTML_TAGS.has(nextLower))) {
      return false
    }
  }

  // Adjacent sibling elements or container open/close boundaries with `><`:
  // - `</tag><next>` (sibling after closing tag)
  // - `<SelfClosing /><next>` (sibling after self-closing / void tag)
  // - `<container><child>` (block/component container immediately followed by child tag)
  // - `</child></parent>` (closing child immediately followed by closing parent)
  if (prev.kind === 'close' && next.kind === 'open')
    return true
  if (prev.kind === 'open' && (prev.selfClosing || prev.isVoid) && (next.kind === 'open' || next.kind === 'close'))
    return true
  if (prev.kind === 'open' && !prev.selfClosing && !prev.isVoid && next.kind === 'open')
    return isStructuralElement(prev) || isStructuralElement(next)
  if (prev.kind === 'close' && next.kind === 'close')
    return isStructuralElement(prev) || isStructuralElement(next)

  return false
}

export const elementNewlineRule: RuleModule = {
  meta: {
    docs: 'Enforce line breaks between adjacent block and component elements in STX templates.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (let i = 0; i < parsed.tokens.length - 1; i++) {
      const prev = parsed.tokens[i]!
      const next = parsed.tokens[i + 1]!
      if (isInsidePreformatted(parsed, prev.start) || isInsidePreformatted(parsed, next.start))
        continue
      if (shouldSplitAdjacentTags(content, prev, next)) {
        issues.push({
          filePath: ctx.filePath,
          line: next.line,
          column: next.column,
          ruleId: 'stx/element-newline',
          message: next.kind === 'close'
            ? `Expected a line break before closing tag </${next.tagName}>`
            : `Expected a line break before <${next.tagName}>`,
          severity: 'warning',
          help: 'Place sibling and nested block/component elements on separate lines for readability. Run with --fix to format automatically.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (let i = 0; i < parsed.tokens.length - 1; i++) {
      const prev = parsed.tokens[i]!
      const next = parsed.tokens[i + 1]!
      if (isInsidePreformatted(parsed, prev.start) || isInsidePreformatted(parsed, next.start))
        continue
      if (shouldSplitAdjacentTags(content, prev, next)) {
        edits.push({
          start: prev.end,
          end: next.start,
          replacement: '\n',
        })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/padding-line-between-blocks
// ---------------------------------------------------------------------------

interface TopLevelSegment {
  kind: 'script' | 'style' | 'template' | 'markup'
  start: number
  end: number
  startLine: number
  endLine: number
}

function findTopLevelSegments(source: string): TopLevelSegment[] {
  const parsed = parseStx(source)
  const segments: TopLevelSegment[] = []

  // Walk tokens at depth 0 to identify top-level blocks (<script>, <style>, <template>, root markup)
  let depth = 0
  let currentMarkupStart: number | null = null
  let currentMarkupEnd = 0
  let currentMarkupStartLine = 0
  let currentMarkupEndLine = 0

  const flushMarkup = (): void => {
    if (currentMarkupStart !== null) {
      segments.push({
        kind: 'markup',
        start: currentMarkupStart,
        end: currentMarkupEnd,
        startLine: currentMarkupStartLine,
        endLine: currentMarkupEndLine,
      })
      currentMarkupStart = null
    }
  }

  for (let i = 0; i < parsed.tokens.length; i++) {
    const tok = parsed.tokens[i]!
    const lower = tok.tagName.toLowerCase()

    if (depth === 0 && tok.kind === 'open' && !tok.selfClosing && (lower === 'script' || lower === 'style')) {
      const closeTok = parsed.tokens[i + 1]
      if (closeTok && closeTok.kind === 'close' && closeTok.tagName.toLowerCase() === lower) {
        flushMarkup()
        segments.push({
          kind: lower,
          start: tok.start,
          end: closeTok.end,
          startLine: tok.line,
          endLine: closeTok.endLine,
        })
        i++ // skip matched closing tag
        continue
      }
    }

    if (depth === 0 && tok.kind === 'open' && !tok.selfClosing && lower === 'template' && tok.attributes.length === 0) {
      // Find matching closing </template>
      let tDepth = 1
      let closeIdx = -1
      for (let k = i + 1; k < parsed.tokens.length; k++) {
        const t = parsed.tokens[k]!
        if (t.tagName.toLowerCase() === 'template') {
          if (t.kind === 'open' && !t.selfClosing) tDepth++
          else if (t.kind === 'close') {
            tDepth--
            if (tDepth === 0) {
              closeIdx = k
              break
            }
          }
        }
      }
      if (closeIdx !== -1) {
        flushMarkup()
        const closeTok = parsed.tokens[closeIdx]!
        segments.push({
          kind: 'template',
          start: tok.start,
          end: closeTok.end,
          startLine: tok.line,
          endLine: closeTok.endLine,
        })
        i = closeIdx
        continue
      }
    }

    // Track markup depth
    if (tok.kind === 'open' && !tok.selfClosing && !tok.isVoid) {
      if (depth === 0 && currentMarkupStart === null) {
        currentMarkupStart = tok.start
        currentMarkupStartLine = tok.line
      }
      depth++
      currentMarkupEnd = tok.end
      currentMarkupEndLine = tok.endLine
    }
    else if (tok.kind === 'close') {
      depth = Math.max(0, depth - 1)
      currentMarkupEnd = tok.end
      currentMarkupEndLine = tok.endLine
    }
    else if (tok.kind === 'open' || tok.kind === 'doctype') {
      if (depth === 0 && currentMarkupStart === null) {
        currentMarkupStart = tok.start
        currentMarkupStartLine = tok.line
      }
      currentMarkupEnd = tok.end
      currentMarkupEndLine = tok.endLine
    }
  }
  flushMarkup()

  return segments
}

export const paddingLineBetweenBlocksRule: RuleModule = {
  meta: {
    docs: 'Require a blank line between top-level SFC blocks (`<script>`, `<script client>`, `<template>`/markup, `<style>`).',
    recommended: true,
  },

  check: (content, ctx) => {
    const segments = findTopLevelSegments(content)
    const issues: LintIssue[] = []

    for (let i = 0; i < segments.length - 1; i++) {
      const curr = segments[i]!
      const next = segments[i + 1]!
      // Only enforce between blocks when at least one is a script/style/template block
      if (curr.kind === 'markup' && next.kind === 'markup')
        continue
      const lineGap = next.startLine - curr.endLine
      if (lineGap < 2) {
        issues.push({
          filePath: ctx.filePath,
          line: next.startLine,
          column: 1,
          ruleId: 'stx/padding-line-between-blocks',
          message: `Expected a blank line before top-level ${next.kind === 'markup' ? 'template markup' : `<${next.kind}>`} block`,
          severity: 'warning',
          help: 'Separate top-level `<script>`, `<style>`, and template blocks with a blank line.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const segments = findTopLevelSegments(content)
    const edits: TextEdit[] = []

    for (let i = 0; i < segments.length - 1; i++) {
      const curr = segments[i]!
      const next = segments[i + 1]!
      if (curr.kind === 'markup' && next.kind === 'markup')
        continue
      const lineGap = next.startLine - curr.endLine
      if (lineGap < 2) {
        // Insert an extra newline between curr.end and next.start
        const between = content.slice(curr.end, next.start)
        const leadingIndent = next.start > 0 ? between.replace(/^[^\n]*\n?/, '') : ''
        edits.push({
          start: curr.end,
          end: next.start,
          replacement: `\n\n${leadingIndent}`,
        })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/html-indent
// ---------------------------------------------------------------------------

const BLADE_OPEN_LINE_RE = /^@(?:if|foreach|for|while|switch|unless|slot|section|push|auth|guest|isset|empty)\b/
const BLADE_MIDDLE_LINE_RE = /^@(?:elseif|else|case|default)\b/
const BLADE_CLOSE_LINE_RE = /^@(?:endif|endforeach|endfor|endwhile|endswitch|endunless|endslot|endsection|endpush|endauth|endguest|endisset|endempty)\b/

/** Inline `@section('title', 'Home')` has two arguments and no matching `@endsection`. */
function isInlineBladeSection(trimmed: string): boolean {
  if (!/^@section\s*\(/.test(trimmed))
    return false
  const open = trimmed.indexOf('(')
  let depth = 0
  let quote = ''
  for (let i = open; i < trimmed.length; i++) {
    const ch = trimmed[i]!
    if (quote) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === quote) quote = ''
    }
    else if (ch === '\'' || ch === '"' || ch === '`') {
      quote = ch
    }
    else if (ch === '(') {
      depth++
    }
    else if (ch === ')') {
      depth--
      if (depth === 0)
        return false
    }
    else if (ch === ',' && depth === 1) {
      return true
    }
  }
  return false
}

interface IndentLinePlan {
  lineNo: number // 1-indexed
  expectedIndent: string
  actualIndent: string
  shouldCheck: boolean
}

function computeHtmlIndentPlan(source: string, indentUnit: string): IndentLinePlan[] {
  const parsed = parseStx(source)
  const rawLines = source.split('\n')

  // Map 1-indexed line -> raw ranges / preformatted lines to skip
  const skipLines = new Set<number>()
  for (const [start, end] of parsed.rawRanges) {
    const startLine = parsed.lines.lineOf(start)
    const endLine = parsed.lines.lineOf(end)
    // Skip lines strictly inside <script>...</script>, <style>...</style>, <textarea>...</textarea>
    for (let ln = startLine + 1; ln < endLine; ln++)
      skipLines.add(ln)
    // If closing tag is on the same line as opening tag, no inner lines; if body starts on startLine after `>`, don't touch inner lines
  }
  // Also skip interior lines of `<pre>` and multi-line HTML comments `<!-- ... -->`
  let preDepth = 0
  let preStartLine = -1
  for (const tok of parsed.tokens) {
    if (tok.kind === 'comment' && tok.endLine > tok.line) {
      for (let ln = tok.line + 1; ln <= tok.endLine; ln++)
        skipLines.add(ln)
      continue
    }
    if (tok.tagName.toLowerCase() === 'pre') {
      if (tok.kind === 'open' && !tok.selfClosing) {
        if (preDepth === 0) preStartLine = tok.line
        preDepth++
      }
      else if (tok.kind === 'close') {
        preDepth = Math.max(0, preDepth - 1)
        if (preDepth === 0 && preStartLine !== -1) {
          for (let ln = preStartLine + 1; ln < tok.line; ln++)
            skipLines.add(ln)
          preStartLine = -1
        }
      }
    }
  }

  // Group tokens by start line and also index multiline open tags by their interior/end lines
  const tokensByLine = new Map<number, StxTagToken[]>()
  const multilineTagLineRole = new Map<number, 'attr' | 'close-bracket'>()
  for (const tok of parsed.tokens) {
    const list = tokensByLine.get(tok.line) ?? []
    list.push(tok)
    tokensByLine.set(tok.line, list)

    if (tok.kind === 'open' && tok.endLine > tok.line) {
      // Preserve interior lines of any multiline attribute value verbatim
      for (const attr of tok.attributes) {
        if (attr.endLine > attr.line) {
          for (let ln = attr.line + 1; ln <= attr.endLine; ln++)
            skipLines.add(ln)
        }
      }
      for (let ln = tok.line + 1; ln < tok.endLine; ln++)
        multilineTagLineRole.set(ln, 'attr')
      if (tok.closingBracketOnNewLine)
        multilineTagLineRole.set(tok.endLine, 'close-bracket')
      else
        multilineTagLineRole.set(tok.endLine, 'attr')
    }
  }

  const plan: IndentLinePlan[] = []
  let depth = 0
  let inMultilineOpenTagDepth = -1
  let pendingMultilineOpenIncreasesDepth = false

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1
    const rawLine = rawLines[i]!
    const trimmed = rawLine.trim()
    const wsMatch = rawLine.match(/^[ \t]*/)
    const actualIndent = wsMatch ? wsMatch[0] : ''

    if (trimmed === '' || skipLines.has(lineNo)) {
      plan.push({ lineNo, expectedIndent: actualIndent, actualIndent, shouldCheck: false })
      continue
    }

    // Handle interior / closing bracket lines of a multiline opening tag
    const tagRole = multilineTagLineRole.get(lineNo)
    if (tagRole !== undefined && inMultilineOpenTagDepth !== -1) {
      const targetDepth = tagRole === 'attr' ? inMultilineOpenTagDepth + 1 : inMultilineOpenTagDepth
      const expectedIndent = indentUnit.repeat(targetDepth)
      plan.push({ lineNo, expectedIndent, actualIndent, shouldCheck: true })
      if (tagRole === 'close-bracket' || !multilineTagLineRole.has(lineNo + 1)) {
        // Multiline opening tag finished on this line; check if it also closed on the same line (e.g. `></button>`)
        if (pendingMultilineOpenIncreasesDepth) {
          // Check if the matching closing tag is right after `>` on the same line (e.g. `></button>`)
          const lineTokens = tokensByLine.get(lineNo) ?? []
          const closesImmediately = lineTokens.some(t => t.kind === 'close')
          if (!closesImmediately)
            depth++
        }
        inMultilineOpenTagDepth = -1
        pendingMultilineOpenIncreasesDepth = false
      }
      continue
    }

    // Compute leading decrease for closing tags / Blade `@else`/`@endif`
    const lineTokens = tokensByLine.get(lineNo) ?? []
    let leadingClose = 0
    if (BLADE_CLOSE_LINE_RE.test(trimmed) || BLADE_MIDDLE_LINE_RE.test(trimmed)) {
      leadingClose = 1
    }
    else {
      // Count leading closing tags before any opening tag on this line
      for (const tok of lineTokens) {
        if (tok.kind === 'close')
          leadingClose++
        else
          break
      }
    }

    const lineDepth = Math.max(0, depth - leadingClose)
    const expectedIndent = indentUnit.repeat(lineDepth)
    plan.push({ lineNo, expectedIndent, actualIndent, shouldCheck: true })

    // Compute net depth change after this line
    if (BLADE_OPEN_LINE_RE.test(trimmed) && !BLADE_CLOSE_LINE_RE.test(trimmed)) {
      // Single-line `@if (x) ... @endif` and inline `@section('title', '...')` do not change depth
      if (!isInlineBladeSection(trimmed) && !/@end(?:if|foreach|for|while|switch|unless|slot|section|push|auth|guest|isset|empty)\b/.test(trimmed))
        depth = lineDepth + 1
      continue
    }
    if (BLADE_MIDDLE_LINE_RE.test(trimmed)) {
      depth = lineDepth + 1
      continue
    }
    if (BLADE_CLOSE_LINE_RE.test(trimmed)) {
      depth = lineDepth
      continue
    }

    // Walk tokens on this line to compute new depth
    let netDepth = lineDepth
    let skippedLeadingCloses = 0
    for (const tok of lineTokens) {
      if (tok.kind === 'close') {
        if (skippedLeadingCloses < leadingClose) {
          skippedLeadingCloses++
          continue
        }
        netDepth = Math.max(0, netDepth - 1)
      }
      else if (tok.kind === 'open') {
        const lower = tok.tagName.toLowerCase()
        const isContainer = !tok.selfClosing && !tok.isVoid && !VOID_HTML_TAGS.has(lower) && lower !== 'script' && lower !== 'style'
        if (tok.endLine > tok.line) {
          // Multiline opening tag starts on this line (applies to self-closing & void tags too!)
          inMultilineOpenTagDepth = netDepth
          pendingMultilineOpenIncreasesDepth = isContainer
        }
        else if (isContainer) {
          netDepth++
        }
      }
    }
    depth = netDepth
  }

  return plan
}

export const htmlIndentRule: RuleModule = {
  meta: {
    docs: 'Enforce consistent indentation in STX/HTML templates and component markup.',
    recommended: true,
  },

  check: (content, ctx) => {
    const indentUnit = getIndentUnit(ctx)
    const plan = computeHtmlIndentPlan(content, indentUnit)
    const issues: LintIssue[] = []

    for (const item of plan) {
      if (!item.shouldCheck)
        continue
      if (item.actualIndent !== item.expectedIndent) {
        issues.push({
          filePath: ctx.filePath,
          line: item.lineNo,
          column: 1,
          ruleId: 'stx/html-indent',
          message: `Expected indentation of ${item.expectedIndent.length} ${indentUnit === '\t' ? 'tabs' : 'spaces'} but found ${item.actualIndent.length}`,
          severity: 'warning',
          help: 'Indent nested STX/HTML elements and multiline attributes consistently. Run with --fix to normalize indentation.',
        })
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    const indentUnit = getIndentUnit(ctx)
    const plan = computeHtmlIndentPlan(content, indentUnit)
    const lines = content.split('\n')
    let changed = false

    for (let i = 0; i < plan.length; i++) {
      const item = plan[i]!
      if (!item.shouldCheck || item.actualIndent === item.expectedIndent)
        continue
      lines[i] = item.expectedIndent + lines[i]!.slice(item.actualIndent.length)
      changed = true
    }

    return changed ? lines.join('\n') : content
  },
}

// ---------------------------------------------------------------------------
// stx/mustache-interpolation-spacing
// ---------------------------------------------------------------------------

export const mustacheInterpolationSpacingRule: RuleModule = {
  meta: {
    docs: 'Enforce unified single-space padding inside `{{ expr }}` and `{!! expr !!}` interpolations.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const m of parsed.mustaches) {
      if (isInsidePreformatted(parsed, m.start))
        continue
      const trimmed = m.inner.trim()
      if (!trimmed)
        continue
      // Multiline interpolations are allowed to keep their own newlines
      if (m.inner.includes('\n'))
        continue

      const expected = ` ${trimmed} `
      if (m.inner !== expected) {
        const open = m.kind === 'escaped' ? '{{' : '{!!'
        const close = m.kind === 'escaped' ? '}}' : '!!}'
        issues.push({
          filePath: ctx.filePath,
          line: m.line,
          column: m.column,
          ruleId: 'stx/mustache-interpolation-spacing',
          message: `Expected a single space inside '${open} ${trimmed} ${close}'`,
          severity: 'warning',
          help: `Add one space after '${open}' and before '${close}'.`,
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const m of parsed.mustaches) {
      if (isInsidePreformatted(parsed, m.start))
        continue
      const trimmed = m.inner.trim()
      if (!trimmed || m.inner.includes('\n'))
        continue

      const expected = ` ${trimmed} `
      if (m.inner !== expected) {
        const open = m.kind === 'escaped' ? '{{' : '{!!'
        const close = m.kind === 'escaped' ? '}}' : '!!}'
        edits.push({
          start: m.start,
          end: m.end,
          replacement: `${open}${expected}${close}`,
        })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/html-self-closing
// ---------------------------------------------------------------------------

export const htmlSelfClosingRule: RuleModule = {
  meta: {
    docs: 'Enforce self-closing style on empty STX components (`<MyComp />`) and `<slot />`.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (let i = 0; i < parsed.tokens.length - 1; i++) {
      const open = parsed.tokens[i]!
      const close = parsed.tokens[i + 1]!
      if (open.kind !== 'open' || open.selfClosing || close.kind !== 'close')
        continue
      if (open.tagName !== close.tagName)
        continue
      if (!open.isComponent && open.tagName.toLowerCase() !== 'slot')
        continue
      if (isInsidePreformatted(parsed, open.start))
        continue

      const between = content.slice(open.end, close.start)
      if (between.trim().length > 0)
        continue

      issues.push({
        filePath: ctx.filePath,
        line: open.line,
        column: open.column,
        ruleId: 'stx/html-self-closing',
        message: `Require self-closing on empty <${open.tagName}> component`,
        severity: 'warning',
        help: `Write empty components as \`<${open.tagName} ... />\` instead of \`<${open.tagName} ...></${open.tagName}>\`.`,
      })
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (let i = 0; i < parsed.tokens.length - 1; i++) {
      const open = parsed.tokens[i]!
      const close = parsed.tokens[i + 1]!
      if (open.kind !== 'open' || open.selfClosing || close.kind !== 'close')
        continue
      if (open.tagName !== close.tagName)
        continue
      if (!open.isComponent && open.tagName.toLowerCase() !== 'slot')
        continue
      if (isInsidePreformatted(parsed, open.start))
        continue

      const between = content.slice(open.end, close.start)
      if (between.trim().length > 0)
        continue

      const replacement = open.closingBracketOnNewLine ? '/>' : ' />'
      // Replace from closeBracketStart (the `>`) through close.end (after `</Tag>`)
      const start = open.closingBracketOnNewLine ? open.closeBracketStart : open.closeBracketStart - open.trailingSpaceCount
      edits.push({
        start,
        end: close.end,
        replacement,
      })
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/html-comment-content-spacing
// ---------------------------------------------------------------------------

export const htmlCommentContentSpacingRule: RuleModule = {
  meta: {
    docs: 'Enforce unified spacing inside HTML comments (`<!-- comment -->`).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'comment')
        continue
      const raw = content.slice(tok.start, tok.end)
      if (!raw.startsWith('<!--') || !raw.endsWith('-->') || raw.length <= 7)
        continue
      const inner = raw.slice(4, -3)
      // Ignore empty comments, separator comments (`<!-- --- -->`), and conditional comments (`<!--[if IE]>`)
      if (!inner.trim() || inner.startsWith('[') || /^[-=*#]+$/.test(inner.trim()))
        continue

      const needsLeading = !/^\s/.test(inner)
      const needsTrailing = !/\s$/.test(inner)
      if (needsLeading || needsTrailing) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/html-comment-content-spacing',
          message: 'Expected space after `<!--` and before `-->` in HTML comment',
          severity: 'warning',
          help: 'Pad HTML comments with whitespace: `<!-- comment -->`.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'comment')
        continue
      const raw = content.slice(tok.start, tok.end)
      if (!raw.startsWith('<!--') || !raw.endsWith('-->') || raw.length <= 7)
        continue
      const inner = raw.slice(4, -3)
      if (!inner.trim() || inner.startsWith('[') || /^[-=*#]+$/.test(inner.trim()))
        continue

      const needsLeading = !/^\s/.test(inner)
      const needsTrailing = !/\s$/.test(inner)
      if (needsLeading || needsTrailing) {
        const nextInner = `${needsLeading ? ' ' : ''}${inner}${needsTrailing ? ' ' : ''}`
        edits.push({
          start: tok.start,
          end: tok.end,
          replacement: `<!--${nextInner}-->`,
        })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-trailing-spaces
// ---------------------------------------------------------------------------

function preformattedLineNumbers(source: string): Set<number> {
  const parsed = parseStx(source)
  const skip = new Set<number>()
  let preDepth = 0
  let preStartLine = -1
  for (const tok of parsed.tokens) {
    const lower = tok.tagName.toLowerCase()
    if (lower === 'pre' || lower === 'textarea') {
      if (tok.kind === 'open' && !tok.selfClosing) {
        if (preDepth === 0) preStartLine = tok.line
        preDepth++
      }
      else if (tok.kind === 'close') {
        preDepth = Math.max(0, preDepth - 1)
        if (preDepth === 0 && preStartLine !== -1) {
          for (let ln = preStartLine; ln <= tok.line; ln++)
            skip.add(ln)
          preStartLine = -1
        }
      }
    }
  }
  return skip
}

export const stxNoTrailingSpacesRule: RuleModule = {
  meta: {
    docs: 'Disallow trailing whitespace on lines in STX templates (preserving `<pre>` and `<textarea>`).',
    recommended: true,
  },

  check: (content, ctx) => {
    const skip = preformattedLineNumbers(content)
    const lines = content.split('\n')
    const issues: LintIssue[] = []

    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1
      if (skip.has(lineNo))
        continue
      const rawLine = lines[i]!
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
      const trimmed = line.replace(/[ \t]+$/, '')
      if (trimmed.length < line.length) {
        issues.push({
          filePath: ctx.filePath,
          line: lineNo,
          column: trimmed.length + 1,
          ruleId: 'stx/no-trailing-spaces',
          message: 'Trailing spaces not allowed',
          severity: 'warning',
          help: 'Remove trailing whitespace or run with --fix.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const skip = preformattedLineNumbers(content)
    const lines = content.split('\n')
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      if (skip.has(i + 1))
        continue
      const rawLine = lines[i]!
      const hasCr = rawLine.endsWith('\r')
      const line = hasCr ? rawLine.slice(0, -1) : rawLine
      const trimmed = line.replace(/[ \t]+$/, '')
      if (trimmed.length < line.length) {
        lines[i] = hasCr ? `${trimmed}\r` : trimmed
        changed = true
      }
    }

    return changed ? lines.join('\n') : content
  },
}

// ---------------------------------------------------------------------------
// stx/no-multiple-empty-lines
// ---------------------------------------------------------------------------

export const stxNoMultipleEmptyLinesRule: RuleModule = {
  meta: {
    docs: 'Disallow multiple consecutive blank lines in STX templates.',
    recommended: true,
  },

  check: (content, ctx) => {
    const maxBlanks = Math.max(0, ctx.config?.format?.maxConsecutiveBlankLines ?? 1)
    const skip = preformattedLineNumbers(content)
    const lines = content.split('\n')
    const issues: LintIssue[] = []
    let blankRun = 0

    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1
      if (skip.has(lineNo)) {
        blankRun = 0
        continue
      }
      if (lines[i]!.trim() === '') {
        blankRun++
        if (blankRun === maxBlanks + 1) {
          issues.push({
            filePath: ctx.filePath,
            line: lineNo,
            column: 1,
            ruleId: 'stx/no-multiple-empty-lines',
            message: `More than ${maxBlanks} blank ${maxBlanks === 1 ? 'line' : 'lines'} not allowed`,
            severity: 'warning',
            help: `Collapse consecutive blank lines to at most ${maxBlanks}, or run with --fix.`,
          })
        }
      }
      else {
        blankRun = 0
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    const maxBlanks = Math.max(0, ctx.config?.format?.maxConsecutiveBlankLines ?? 1)
    const skip = preformattedLineNumbers(content)
    const lines = content.split('\n')
    const out: string[] = []
    let blankRun = 0
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      if (skip.has(i + 1)) {
        blankRun = 0
        out.push(line)
        continue
      }
      if (line.trim() === '') {
        blankRun++
        if (blankRun <= maxBlanks) {
          out.push(line)
        }
        else {
          changed = true
        }
      }
      else {
        blankRun = 0
        out.push(line)
      }
    }

    return changed ? out.join('\n') : content
  },
}
