import type { LintIssue, RuleContext, RuleModule } from '../../types'

function isCssFile(filePath: string): boolean {
  return /\.css$/i.test(filePath)
}

/**
 * Strip CSS block comments (`/* ... *\/`) while preserving exact line breaks
 * and character positions (replacing comment characters with spaces) so line
 * and column numbers stay exact.
 */
function maskCssComments(src: string): string {
  let out = ''
  let i = 0
  let inQuote: string | null = null
  while (i < src.length) {
    const ch = src[i]
    if (inQuote) {
      out += ch
      if (ch === '\\' && i + 1 < src.length) {
        out += src[i + 1]
        i += 2
        continue
      }
      if (ch === inQuote)
        inQuote = null
      i++
      continue
    }
    if (ch === '\'' || ch === '"') {
      inQuote = ch
      out += ch
      i++
      continue
    }
    if ((ch === 'u' || ch === 'U') && src.slice(i, i + 4).toLowerCase() === 'url(') {
      // Unquoted url(...) may contain `//` or `'` without opening a comment/string
      let k = i + 4
      while (k < src.length && (src[k] === ' ' || src[k] === '\t' || src[k] === '\n' || src[k] === '\r'))
        k++
      if (src[k] !== '\'' && src[k] !== '"') {
        const close = src.indexOf(')', k)
        const end = close === -1 ? src.length : close + 1
        out += src.slice(i, end)
        i = end
        continue
      }
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      const stop = end === -1 ? src.length : end + 2
      for (let k = i; k < stop; k++)
        out += src[k] === '\n' ? '\n' : ' '
      i = stop
      continue
    }
    out += ch
    i++
  }
  return out
}

function offsetToLineCol(src: string, offset: number): { line: number, column: number } {
  let line = 1
  let lastNl = -1
  for (let i = 0; i < offset && i < src.length; i++) {
    if (src[i] === '\n') {
      line++
      lastNl = i
    }
  }
  return { line, column: offset - lastNl }
}

interface CssBlock {
  selector: string
  scope: string
  openBrace: number
  closeBrace: number
  isAtRule: boolean
  body: string
}

let _lastCssBlocksSrc: string | null = null
let _lastCssBlocksResult: CssBlock[] | null = null

/**
 * Lightweight balanced-brace CSS block scanner (1-entry cached by exact source string).
 * Handles nested blocks (`@media`, `@supports`, `@layer`, CSS nesting) cleanly.
 */
function parseCssBlocks(src: string): CssBlock[] {
  if (_lastCssBlocksSrc === src && _lastCssBlocksResult !== null)
    return _lastCssBlocksResult
  const masked = maskCssComments(src)
  const blocks: CssBlock[] = []
  const stack: Array<{ selector: string, openBrace: number, isAtRule: boolean, scope: string }> = []
  let stmtStart = 0
  let inQuote: string | null = null

  for (let i = 0; i < masked.length; i++) {
    const ch = masked[i]
    if (inQuote) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === inQuote)
        inQuote = null
      continue
    }
    if ((ch === 'u' || ch === 'U') && masked.slice(i, i + 4).toLowerCase() === 'url(') {
      let k = i + 4
      while (k < masked.length && (masked[k] === ' ' || masked[k] === '\t' || masked[k] === '\n' || masked[k] === '\r'))
        k++
      if (masked[k] !== '\'' && masked[k] !== '"') {
        const close = masked.indexOf(')', k)
        i = close === -1 ? masked.length - 1 : close
        continue
      }
    }
    if (ch === '\'' || ch === '"') {
      inQuote = ch
      continue
    }
    if (ch === ';') {
      stmtStart = i + 1
      continue
    }
    if (ch === '{') {
      const rawSel = masked.slice(stmtStart, i).trim().replace(/\s+/g, ' ')
      const isAtRule = rawSel.startsWith('@')
      const scope = stack.map(s => s.selector).join(' > ')
      stack.push({ selector: rawSel, openBrace: i, isAtRule, scope })
      stmtStart = i + 1
      continue
    }
    if (ch === '}') {
      const top = stack.pop()
      if (top) {
        blocks.push({
          selector: top.selector,
          scope: top.scope,
          openBrace: top.openBrace,
          closeBrace: i,
          isAtRule: top.isAtRule,
          body: masked.slice(top.openBrace + 1, i),
        })
      }
      stmtStart = i + 1
    }
  }

  _lastCssBlocksSrc = src
  _lastCssBlocksResult = blocks
  return blocks
}

interface CssDecl {
  prop: string
  value: string
  propOffset: number
  valueOffset: number
}

/**
 * Extract top-level declarations inside a CSS block body (ignoring nested `{ ... }` blocks).
 */
function extractDirectDeclarations(block: CssBlock): CssDecl[] {
  const decls: CssDecl[] = []
  const body = block.body
  const baseOffset = block.openBrace + 1
  let depth = 0
  let inQuote: string | null = null
  let parenDepth = 0
  let start = 0

  const flush = (end: number) => {
    const segment = body.slice(start, end)
    // Skip nested blocks or empty segments
    if (!segment.trim() || segment.includes('{') || segment.includes('}'))
      return
    const colon = segment.indexOf(':')
    if (colon <= 0)
      return
    const rawProp = segment.slice(0, colon)
    const prop = rawProp.trim()
    if (!prop || prop.startsWith('@'))
      return
    const propLead = rawProp.length - rawProp.trimStart().length
    const rawVal = segment.slice(colon + 1)
    const valLead = rawVal.length - rawVal.trimStart().length
    decls.push({
      prop,
      value: rawVal.trim(),
      propOffset: baseOffset + start + propLead,
      valueOffset: baseOffset + start + colon + 1 + valLead,
    })
  }

  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (inQuote) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === inQuote)
        inQuote = null
      continue
    }
    if (ch === '\'' || ch === '"') {
      inQuote = ch
      continue
    }
    if (ch === '(') {
      parenDepth++
      continue
    }
    if (ch === ')') {
      if (parenDepth > 0) parenDepth--
      continue
    }
    if (ch === '{') {
      depth++
      continue
    }
    if (ch === '}') {
      if (depth > 0) depth--
      if (depth === 0) start = i + 1
      continue
    }
    if (ch === ';' && depth === 0 && parenDepth === 0) {
      flush(i)
      start = i + 1
    }
  }
  if (depth === 0 && start < body.length)
    flush(body.length)

  return decls
}

function isInsideStringsOrUrl(value: string, idx: number): boolean {
  let inQuote: string | null = null
  for (let i = 0; i < idx; i++) {
    const ch = value[i]
    if (inQuote) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === inQuote) inQuote = null
    }
    else if (ch === '\'' || ch === '"') {
      inQuote = ch
    }
  }
  if (inQuote)
    return true
  const before = value.slice(0, idx)
  const lastUrl = before.toLowerCase().lastIndexOf('url(')
  if (lastUrl !== -1 && !before.slice(lastUrl).includes(')'))
    return true
  return false
}

function isInsideMathFn(value: string, idx: number): boolean {
  const before = value.slice(0, idx)
  const re = /\b(?:calc|min|max|clamp)\s*\(/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(before)) !== null) {
    let depth = 1
    for (let i = m.index + m[0].length; i < idx; i++) {
      if (before[i] === '(') {
        depth++
      }
      else if (before[i] === ')') {
        depth--
        if (depth === 0)
          break
      }
    }
    if (depth > 0)
      return true
  }
  return false
}

const VALID_HEX_LENGTHS = new Set([3, 4, 6, 8])
const LENGTH_UNIT_ZERO_RE = /(^|[\s,(:])(-?0)(px|em|rem|pt|pc|in|cm|mm|ex|ch|vw|vh|vmin|vmax)\b/gi

// 1. css/no-trailing-spaces
export const cssNoTrailingSpacesRule: RuleModule = {
  meta: {
    docs: 'Disallow trailing whitespace in CSS files',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/([ \t]+)$/)
      if (m) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: lines[i].length - m[1].length + 1,
          ruleId: 'css/no-trailing-spaces',
          message: 'Trailing spaces not allowed in CSS',
          severity: 'warning',
          help: 'Remove trailing whitespace at the end of the line.',
        })
      }
    }
    return issues
  },
  fix(content: string, context: RuleContext): string {
    if (!isCssFile(context.filePath))
      return content
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = content.split(/\r?\n/)
    let changed = false
    const fixed = lines.map((line) => {
      const trimmed = line.replace(/[ \t]+$/, '')
      if (trimmed !== line) changed = true
      return trimmed
    })
    return changed ? fixed.join(eol) : content
  },
}

// 2. css/color-hex-case (fixable)
export const cssColorHexCaseRule: RuleModule = {
  meta: {
    docs: 'Enforce lowercase hex color literals in CSS',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    for (const block of parseCssBlocks(content)) {
      if (block.isAtRule && !/^@(?:page|font-face|keyframes|property)\b/i.test(block.selector))
        continue
      for (const decl of extractDirectDeclarations(block)) {
        const re = /#([0-9a-fA-F]{3,8})\b/g
        let m: RegExpExecArray | null
        while ((m = re.exec(decl.value)) !== null) {
          if (isInsideStringsOrUrl(decl.value, m.index))
            continue
          const digits = m[1]
          if (!VALID_HEX_LENGTHS.has(digits.length))
            continue
          if (digits !== digits.toLowerCase()) {
            const pos = offsetToLineCol(content, decl.valueOffset + m.index)
            issues.push({
              filePath: context.filePath,
              line: pos.line,
              column: pos.column,
              ruleId: 'css/color-hex-case',
              message: `Expected "#${digits}" to be "#${digits.toLowerCase()}"`,
              severity: 'warning',
              help: 'Use lowercase hexadecimal color codes for consistency.',
            })
          }
        }
      }
    }
    return issues
  },
  fix(content: string, context: RuleContext): string {
    if (!isCssFile(context.filePath))
      return content
    const edits: Array<{ start: number, end: number, text: string }> = []
    for (const block of parseCssBlocks(content)) {
      if (block.isAtRule && !/^@(?:page|font-face|keyframes|property)\b/i.test(block.selector))
        continue
      for (const decl of extractDirectDeclarations(block)) {
        const re = /#([0-9a-fA-F]{3,8})\b/g
        let m: RegExpExecArray | null
        while ((m = re.exec(decl.value)) !== null) {
          if (isInsideStringsOrUrl(decl.value, m.index))
            continue
          const digits = m[1]
          if (!VALID_HEX_LENGTHS.has(digits.length))
            continue
          if (digits !== digits.toLowerCase()) {
            const start = decl.valueOffset + m.index
            edits.push({ start, end: start + m[0].length, text: `#${digits.toLowerCase()}` })
          }
        }
      }
    }
    if (edits.length === 0)
      return content
    edits.sort((a, b) => b.start - a.start)
    let out = content
    for (const e of edits)
      out = out.slice(0, e.start) + e.text + out.slice(e.end)
    return out
  },
}

// 3. css/zero-unit (fixable)
export const cssZeroUnitRule: RuleModule = {
  meta: {
    docs: 'Disallow redundant length units on zero values in CSS',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    for (const block of parseCssBlocks(content)) {
      if (block.isAtRule && /^@property\b/i.test(block.selector))
        continue
      for (const decl of extractDirectDeclarations(block)) {
        if (decl.prop.startsWith('--'))
          continue
        LENGTH_UNIT_ZERO_RE.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = LENGTH_UNIT_ZERO_RE.exec(decl.value)) !== null) {
          const numIdx = m.index + m[1].length
          // Skip decimal zeros like `0.5px` (preceded by `.`) or `10px` (handled by prefix group)
          if (numIdx > 0 && decl.value[numIdx - 1] === '.')
            continue
          if (isInsideStringsOrUrl(decl.value, numIdx) || isInsideMathFn(decl.value, numIdx))
            continue
          const pos = offsetToLineCol(content, decl.valueOffset + numIdx)
          issues.push({
            filePath: context.filePath,
            line: pos.line,
            column: pos.column,
            ruleId: 'css/zero-unit',
            message: `Unexpected unit "${m[3]}" on zero value "${m[2]}${m[3]}"`,
            severity: 'warning',
            help: 'Remove the unit from zero length values (use `0` instead).',
          })
        }
      }
    }
    return issues
  },
  fix(content: string, context: RuleContext): string {
    if (!isCssFile(context.filePath))
      return content
    const edits: Array<{ start: number, end: number, text: string }> = []
    for (const block of parseCssBlocks(content)) {
      if (block.isAtRule && /^@property\b/i.test(block.selector))
        continue
      for (const decl of extractDirectDeclarations(block)) {
        if (decl.prop.startsWith('--'))
          continue
        LENGTH_UNIT_ZERO_RE.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = LENGTH_UNIT_ZERO_RE.exec(decl.value)) !== null) {
          const numIdx = m.index + m[1].length
          if (numIdx > 0 && decl.value[numIdx - 1] === '.')
            continue
          if (isInsideStringsOrUrl(decl.value, numIdx) || isInsideMathFn(decl.value, numIdx))
            continue
          const start = decl.valueOffset + numIdx
          edits.push({ start, end: start + m[2].length + m[3].length, text: '0' })
        }
      }
    }
    if (edits.length === 0)
      return content
    edits.sort((a, b) => b.start - a.start)
    let out = content
    for (const e of edits)
      out = out.slice(0, e.start) + e.text + out.slice(e.end)
    return out
  },
}

// 4. css/no-invalid-hex
export const cssNoInvalidHexRule: RuleModule = {
  meta: {
    docs: 'Disallow invalid hex color literals in CSS declarations',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    for (const block of parseCssBlocks(content)) {
      for (const decl of extractDirectDeclarations(block)) {
        const re = /(?:^|[\s,(:])#([0-9a-zA-Z]+)\b/g
        let m: RegExpExecArray | null
        while ((m = re.exec(decl.value)) !== null) {
          const hashIdx = m.index + m[0].indexOf('#')
          if (isInsideStringsOrUrl(decl.value, hashIdx))
            continue
          const raw = m[1]
          const isHexChars = /^[0-9a-fA-F]+$/.test(raw)
          if (!isHexChars || !VALID_HEX_LENGTHS.has(raw.length)) {
            const pos = offsetToLineCol(content, decl.valueOffset + hashIdx)
            issues.push({
              filePath: context.filePath,
              line: pos.line,
              column: pos.column,
              ruleId: 'css/no-invalid-hex',
              message: `Invalid hex color "#${raw}"`,
              severity: 'error',
              help: 'Hex colors must use 3, 4, 6, or 8 hexadecimal digits (0-9, a-f).',
            })
          }
        }
      }
    }
    return issues
  },
}

// 5. css/no-empty-blocks
export const cssNoEmptyBlocksRule: RuleModule = {
  meta: {
    docs: 'Disallow empty CSS rule blocks',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    for (const block of parseCssBlocks(content)) {
      // Allow blocks that contain a comment in the original source
      const rawBody = content.slice(block.openBrace + 1, block.closeBrace)
      if (rawBody.trim() === '') {
        const pos = offsetToLineCol(content, block.openBrace)
        issues.push({
          filePath: context.filePath,
          line: pos.line,
          column: pos.column,
          ruleId: 'css/no-empty-blocks',
          message: `Unexpected empty block${block.selector ? ` for "${block.selector}"` : ''}`,
          severity: 'warning',
          help: 'Remove the empty CSS block or add declarations.',
        })
      }
    }
    return issues
  },
}

// 6. css/no-duplicate-properties
const FALLBACK_FRIENDLY_PROPS = new Set([
  'display',
  'background',
  'background-image',
  'color',
  'height',
  'min-height',
  'max-height',
  'width',
  'position',
])

function looksLikeProgressiveFallback(prop: string, prevValue: string, nextValue: string): boolean {
  if (prevValue === nextValue)
    return false
  if (!FALLBACK_FRIENDLY_PROPS.has(prop))
    return false
  return /(?:^|[\s,])-(?:webkit|moz|ms|o)-|\b(?:oklch|oklab|color-mix|color|hwb|lab|lch|clamp|env|linear-gradient|radial-gradient|conic-gradient)\b|\d(?:dvh|svh|lvh|dvw|svw|lvw)\b/i.test(`${prevValue} ${nextValue}`)
}

export const cssNoDuplicatePropertiesRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate CSS property declarations within the same rule block',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    for (const block of parseCssBlocks(content)) {
      const isFontFace = block.isAtRule && /^@font-face\b/i.test(block.selector)
      const seen = new Map<string, string>()
      for (const decl of extractDirectDeclarations(block)) {
        const key = decl.prop.startsWith('--') ? decl.prop : decl.prop.toLowerCase()
        if (isFontFace && key === 'src') {
          seen.set(key, decl.value)
          continue
        }
        const prev = seen.get(key)
        if (prev !== undefined && !looksLikeProgressiveFallback(key, prev, decl.value)) {
          const pos = offsetToLineCol(content, decl.propOffset)
          issues.push({
            filePath: context.filePath,
            line: pos.line,
            column: pos.column,
            ruleId: 'css/no-duplicate-properties',
            message: `Duplicate property "${decl.prop}" in rule block`,
            severity: 'warning',
            help: 'Remove or merge the duplicate CSS declaration.',
          })
        }
        seen.set(key, decl.value)
      }
    }
    return issues
  },
}

// 7. css/no-duplicate-selectors
export const cssNoDuplicateSelectorsRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate CSS selectors within the same scope',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    const seen = new Set<string>()
    for (const block of parseCssBlocks(content)) {
      if (block.isAtRule || !block.selector)
        continue
      // Keyframe stops (`from`, `to`, `50%`) are scoped per @keyframes block
      const normalized = block.selector.replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim()
      const scopeKey = `${block.scope}::${normalized}`
      if (seen.has(scopeKey)) {
        const pos = offsetToLineCol(content, block.openBrace)
        issues.push({
          filePath: context.filePath,
          line: pos.line,
          column: pos.column,
          ruleId: 'css/no-duplicate-selectors',
          message: `Duplicate selector "${normalized}"`,
          severity: 'warning',
          help: 'Merge declarations for the same selector into a single rule block.',
        })
      }
      else {
        seen.add(scopeKey)
      }
    }
    return issues
  },
}

// 8. css/no-important (opt-in)
export const cssNoImportantRule: RuleModule = {
  meta: {
    docs: 'Disallow !important annotations in CSS declarations',
    recommended: false,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!isCssFile(context.filePath))
      return []
    const issues: LintIssue[] = []
    for (const block of parseCssBlocks(content)) {
      for (const decl of extractDirectDeclarations(block)) {
        const match = /!\s*important\b/i.exec(decl.value)
        if (match && !isInsideStringsOrUrl(decl.value, match.index)) {
          const pos = offsetToLineCol(content, decl.valueOffset + match.index)
          issues.push({
            filePath: context.filePath,
            line: pos.line,
            column: pos.column,
            ruleId: 'css/no-important',
            message: `Avoid using "!important" on "${decl.prop}"`,
            severity: 'warning',
            help: 'Increase selector specificity or restructure cascade layers instead of using !important.',
          })
        }
      }
    }
    return issues
  },
}
