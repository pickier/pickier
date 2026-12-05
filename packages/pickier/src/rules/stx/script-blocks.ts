import type { LintIssue, RuleContext, RuleModule } from '../../types'
import type { ParsedStx, StxBlock, TextEdit } from './_parser'
import { detectQuoteIssues } from '../../format'
import { maskNonCode } from '../../lexer'
import { preferConstRule } from '../general/prefer-const'
import { importDedupeRule } from '../imports/import-dedupe'
import { noImportDistRule } from '../imports/no-import-dist'
import { noImportNodeModulesByPathRule } from '../imports/no-import-node-modules-by-path'
import { noVarRule } from '../quality/no-var'
import { applyTextEdits, parseStx } from './_parser'

const NON_JS_SCRIPT_TYPES = new Set([
  'application/json',
  'application/ld+json',
  'importmap',
  'speculationrules',
  'text/plain',
  'text/html',
  'text/x-template',
])

/**
 * Return all inline JS/TS `<script>` blocks in a parsed STX document.
 * External scripts (`<script src="...">`) and data blocks (`application/ld+json`, etc.) are skipped.
 */
export function extractJsScriptBlocks(parsed: ParsedStx): StxBlock[] {
  return parsed.blocks.filter((b) => {
    if (b.kind !== 'script')
      return false
    if (b.attrs.src !== undefined)
      return false
    const type = typeof b.attrs.type === 'string' ? b.attrs.type.trim().toLowerCase() : ''
    if (type && NON_JS_SCRIPT_TYPES.has(type))
      return false
    return b.body.trim().length > 0
  })
}

function runSubRuleOnScripts(
  content: string,
  ctx: RuleContext,
  ruleId: string,
  subRule: RuleModule,
): LintIssue[] {
  if (!content.includes('<script') && !content.includes('<SCRIPT'))
    return []
  const parsed = parseStx(content)
  const scripts = extractJsScriptBlocks(parsed)
  if (scripts.length === 0)
    return []

  const issues: LintIssue[] = []
  const virtualPath = `${ctx.filePath}.ts`

  for (const block of scripts) {
    const startLine = parsed.lines.lineOf(block.bodyStart)
    const subIssues = subRule.check(block.body, { ...ctx, filePath: virtualPath })
    for (const issue of subIssues) {
      issues.push({
        ...issue,
        filePath: ctx.filePath,
        line: startLine + issue.line - 1,
        ruleId,
      })
    }
  }

  return issues
}

function fixSubRuleOnScripts(
  content: string,
  ctx: RuleContext,
  subRule: RuleModule,
): string {
  if (!subRule.fix || (!content.includes('<script') && !content.includes('<SCRIPT')))
    return content
  const parsed = parseStx(content)
  const scripts = extractJsScriptBlocks(parsed)
  if (scripts.length === 0)
    return content

  const virtualPath = `${ctx.filePath}.ts`
  const edits: TextEdit[] = []

  for (const block of scripts) {
    const fixedBody = subRule.fix(block.body, { ...ctx, filePath: virtualPath })
    if (fixedBody !== block.body) {
      edits.push({ start: block.bodyStart, end: block.bodyEnd, replacement: fixedBody })
    }
  }

  return applyTextEdits(content, edits)
}

// ---------------------------------------------------------------------------
// stx/script-prefer-const
// ---------------------------------------------------------------------------

export const scriptPreferConstRule: RuleModule = {
  meta: {
    docs: 'Require `const` declarations for variables that are never reassigned inside `<script>` blocks of STX components.',
    recommended: true,
  },

  check: (content, ctx) => runSubRuleOnScripts(content, ctx, 'stx/script-prefer-const', preferConstRule),
  fix: (content, ctx) => fixSubRuleOnScripts(content, ctx, preferConstRule),
}

// ---------------------------------------------------------------------------
// stx/script-imports
// ---------------------------------------------------------------------------

export const scriptImportsRule: RuleModule = {
  meta: {
    docs: 'Validate imports inside STX `<script>` blocks (no duplicates, no dist imports, no direct node_modules path imports).',
    recommended: true,
  },

  check: (content, ctx) => {
    const issues: LintIssue[] = [
      ...runSubRuleOnScripts(content, ctx, 'stx/script-imports', importDedupeRule),
      ...runSubRuleOnScripts(content, ctx, 'stx/script-imports', noImportDistRule),
      ...runSubRuleOnScripts(content, ctx, 'stx/script-imports', noImportNodeModulesByPathRule),
    ]
    issues.sort((a, b) => a.line - b.line || a.column - b.column)
    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-unused-script-imports
// ---------------------------------------------------------------------------

const NAMED_IMPORT_RE = /^([ \t]*import\s+(?:type\s+)?\{)([^}]+)(\}\s+from\s+['"][^'"]+['"][ \t]*;?)$/

/**
 * Checks named imports inside `<script>` blocks against BOTH the rest of that
 * `<script>` block AND all template markup in the `.stx` file (since an import
 * like `brandSubscriptionStatus` in `HQCoachingAccount.stx` is often called
 * directly inside `:text="brandSubscriptionStatus(...)"`).
 */
export const noUnusedScriptImportsRule: RuleModule = {
  meta: {
    docs: 'Disallow unused named imports inside STX `<script>` blocks (template-aware).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const scripts = extractJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return []

    // Build template markup text (everything outside <script> and <style> blocks)
    let templateText = content
    for (let i = parsed.blocks.length - 1; i >= 0; i--) {
      const b = parsed.blocks[i]!
      if (b.kind === 'script' || b.kind === 'style') {
        templateText = templateText.slice(0, b.openTag.start) + templateText.slice(b.closeTag.end)
      }
    }

    const issues: LintIssue[] = []
    for (const block of scripts) {
      const startLine = parsed.lines.lineOf(block.bodyStart)
      const bodyLines = block.body.split('\n')

      for (let i = 0; i < bodyLines.length; i++) {
        const line = bodyLines[i]!
        const m = NAMED_IMPORT_RE.exec(line)
        if (!m)
          continue

        const specifiers = m[2]!.split(',').map(s => s.trim()).filter(Boolean)
        const otherLines = bodyLines.filter((_, idx) => idx !== i).join('\n')
        const searchPool = `${otherLines}\n${templateText}`

        for (const spec of specifiers) {
          const clean = spec.replace(/^type\s+/, '').trim()
          const asMatch = clean.match(/^[\w$]+\s+as\s+([\w$]+)$/)
          const localName = asMatch ? asMatch[1]! : clean
          if (!/^[\w$]+$/.test(localName))
            continue

          const idRe = new RegExp(`\\b${localName.replace(/\$/g, '\\$')}\\b`)
          if (!idRe.test(searchPool)) {
            const col = line.indexOf(localName) + 1
            issues.push({
              filePath: ctx.filePath,
              line: startLine + i,
              column: Math.max(1, col),
              ruleId: 'stx/no-unused-script-imports',
              message: `'${localName}' is imported but never used in script or template`,
              severity: 'warning',
              help: `Remove unused import '${localName}' or run with --fix.`,
            })
          }
        }
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const scripts = extractJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return content

    let templateText = content
    for (let i = parsed.blocks.length - 1; i >= 0; i--) {
      const b = parsed.blocks[i]!
      if (b.kind === 'script' || b.kind === 'style') {
        templateText = templateText.slice(0, b.openTag.start) + templateText.slice(b.closeTag.end)
      }
    }

    const edits: TextEdit[] = []
    for (const block of scripts) {
      const bodyLines = block.body.split('\n')
      let changed = false
      const nextLines: string[] = []

      for (let i = 0; i < bodyLines.length; i++) {
        const line = bodyLines[i]!
        const m = NAMED_IMPORT_RE.exec(line)
        if (!m) {
          nextLines.push(line)
          continue
        }

        const specifiers = m[2]!.split(',').map(s => s.trim()).filter(Boolean)
        const otherLines = bodyLines.filter((_, idx) => idx !== i).join('\n')
        const searchPool = `${otherLines}\n${templateText}`

        const kept = specifiers.filter((spec) => {
          const clean = spec.replace(/^type\s+/, '').trim()
          const asMatch = clean.match(/^[\w$]+\s+as\s+([\w$]+)$/)
          const localName = asMatch ? asMatch[1]! : clean
          if (!/^[\w$]+$/.test(localName))
            return true
          const idRe = new RegExp(`\\b${localName.replace(/\$/g, '\\$')}\\b`)
          return idRe.test(searchPool)
        })

        if (kept.length === specifiers.length) {
          nextLines.push(line)
        }
        else if (kept.length === 0) {
          changed = true
          // Drop the entire import line
        }
        else {
          changed = true
          nextLines.push(`${m[1]} ${kept.join(', ')} ${m[3]}`)
        }
      }

      if (changed) {
        edits.push({ start: block.bodyStart, end: block.bodyEnd, replacement: nextLines.join('\n') })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/script-sort-imports
// ---------------------------------------------------------------------------

export const scriptSortImportsRule: RuleModule = {
  meta: {
    docs: 'Enforce alphabetically sorted named imports inside STX `<script>` blocks.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const scripts = extractJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return []

    const issues: LintIssue[] = []
    for (const block of scripts) {
      const startLine = parsed.lines.lineOf(block.bodyStart)
      const bodyLines = block.body.split('\n')

      for (let i = 0; i < bodyLines.length; i++) {
        const line = bodyLines[i]!
        const m = NAMED_IMPORT_RE.exec(line)
        if (!m)
          continue
        const items = m[2]!.split(',').map(s => s.trim()).filter(Boolean)
        if (items.length <= 1)
          continue
        const sorted = [...items].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
        if (!items.every((item, idx) => item === sorted[idx])) {
          issues.push({
            filePath: ctx.filePath,
            line: startLine + i,
            column: Math.max(1, line.indexOf('{') + 1),
            ruleId: 'stx/script-sort-imports',
            message: `Named imports inside <script> are not sorted. Expected: { ${sorted.join(', ')} }`,
            severity: 'warning',
            help: 'Sort named imports alphabetically or run with --fix.',
          })
        }
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const scripts = extractJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return content

    const edits: TextEdit[] = []
    for (const block of scripts) {
      const bodyLines = block.body.split('\n')
      let changed = false
      const nextLines = bodyLines.map((line) => {
        const m = NAMED_IMPORT_RE.exec(line)
        if (!m)
          return line
        const items = m[2]!.split(',').map(s => s.trim()).filter(Boolean)
        if (items.length <= 1)
          return line
        const sorted = [...items].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
        if (items.every((item, idx) => item === sorted[idx]))
          return line
        changed = true
        return `${m[1]} ${sorted.join(', ')} ${m[3]}`
      })

      if (changed)
        edits.push({ start: block.bodyStart, end: block.bodyEnd, replacement: nextLines.join('\n') })
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/script-no-var
// ---------------------------------------------------------------------------

export const scriptNoVarRule: RuleModule = {
  meta: {
    docs: 'Disallow `var` declarations inside STX `<script>` blocks; use `let` or `const` instead.',
    recommended: true,
  },

  check: (content, ctx) => runSubRuleOnScripts(content, ctx, 'stx/script-no-var', noVarRule),
  fix: (content, ctx) => fixSubRuleOnScripts(content, ctx, noVarRule),
}

// ---------------------------------------------------------------------------
// stx/script-quotes
// ---------------------------------------------------------------------------

function convertQuotesInCodeLine(line: string, preferred: 'single' | 'double'): string {
  const fromChar = preferred === 'single' ? '"' : '\''
  const toChar = preferred === 'single' ? '\'' : '"'
  if (!line.includes(fromChar))
    return line

  let out = ''
  let i = 0
  let inTemplate = false

  while (i < line.length) {
    const ch = line[i]!
    if (inTemplate) {
      if (ch === '\\') {
        out += line.slice(i, i + 2)
        i += 2
        continue
      }
      if (ch === '`')
        inTemplate = false
      out += ch
      i++
      continue
    }

    if (ch === '/' && line[i + 1] === '/') {
      out += line.slice(i)
      break
    }
    if (ch === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2)
      if (end === -1) {
        out += line.slice(i)
        break
      }
      out += line.slice(i, end + 2)
      i = end + 2
      continue
    }
    if (ch === '`') {
      inTemplate = true
      out += ch
      i++
      continue
    }
    if (ch === '\'' || ch === '"') {
      let j = i + 1
      let hasTarget = false
      while (j < line.length) {
        const sc = line[j]!
        if (sc === '\\') {
          j += 2
          continue
        }
        if (sc === ch)
          break
        if (sc === toChar)
          hasTarget = true
        j++
      }
      if (j < line.length) {
        const inner = line.slice(i + 1, j)
        if (ch === fromChar && !hasTarget)
          out += `${toChar}${inner}${toChar}`
        else
          out += line.slice(i, j + 1)
        i = j + 1
        continue
      }
    }
    out += ch
    i++
  }

  return out
}

export const scriptQuotesRule: RuleModule = {
  meta: {
    docs: 'Enforce consistent quote style inside STX `<script>` blocks (leaving HTML double quotes untouched).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const scripts = extractJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return []

    const preferred = ctx.config?.format?.quotes ?? 'single'
    const issues: LintIssue[] = []

    for (const block of scripts) {
      const startLine = parsed.lines.lineOf(block.bodyStart)
      const masked = maskNonCode(block.body)
      const rawLines = block.body.split('\n')
      const maskedLines = masked.split('\n')

      for (let i = 0; i < rawLines.length; i++) {
        const raw = rawLines[i]!
        // Skip lines that are inside block comments or multi-line templates
        const maskedLine = maskedLines[i] ?? ''
        if (!maskedLine.trim())
          continue
        // Strip single-line comment tail using masked positions
        const commentIdx = maskedLine.indexOf('//')
        const codePart = commentIdx !== -1 ? raw.slice(0, commentIdx) : raw
        const indices = detectQuoteIssues(codePart, preferred)
        if (indices.length > 0) {
          issues.push({
            filePath: ctx.filePath,
            line: startLine + i,
            column: (indices[0] ?? 0) + 1,
            ruleId: 'stx/script-quotes',
            message: `Inconsistent quote style inside <script> (expected ${preferred} quotes)`,
            severity: 'warning',
            help: `Use ${preferred} quotes inside <script> blocks, or run with --fix.`,
          })
        }
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    const parsed = parseStx(content)
    const scripts = extractJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return content

    const preferred = ctx.config?.format?.quotes ?? 'single'
    const edits: TextEdit[] = []

    for (const block of scripts) {
      const masked = maskNonCode(block.body)
      const rawLines = block.body.split('\n')
      const maskedLines = masked.split('\n')
      let changed = false

      const nextLines = rawLines.map((raw, i) => {
        const maskedLine = maskedLines[i] ?? ''
        if (!maskedLine.trim())
          return raw
        const converted = convertQuotesInCodeLine(raw, preferred)
        if (converted !== raw)
          changed = true
        return converted
      })

      if (changed)
        edits.push({ start: block.bodyStart, end: block.bodyEnd, replacement: nextLines.join('\n') })
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-inline-dom-access (opt-in)
// ---------------------------------------------------------------------------

const DOM_ACCESS_RE = /\b(document|window)\.(?:getElementById|getElementsByClassName|getElementsByTagName|querySelector|querySelectorAll|createElement|addEventListener|removeEventListener)\b/g

export const noInlineDomAccessRule: RuleModule = {
  meta: {
    docs: 'Disallow direct `document.*` / `window.*` DOM manipulation inside STX client scripts; prefer signals, refs, and composables.',
    recommended: false,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const scripts = extractJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return []

    const issues: LintIssue[] = []
    for (const block of scripts) {
      // Server scripts don't manipulate live browser DOM
      if (block.attrs.server !== undefined)
        continue
      const startLine = parsed.lines.lineOf(block.bodyStart)
      const maskedLines = maskNonCode(block.body).split('\n')

      for (let i = 0; i < maskedLines.length; i++) {
        const line = maskedLines[i]!
        DOM_ACCESS_RE.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = DOM_ACCESS_RE.exec(line)) !== null) {
          issues.push({
            filePath: ctx.filePath,
            line: startLine + i,
            column: m.index + 1,
            ruleId: 'stx/no-inline-dom-access',
            message: `Avoid direct DOM access '${m[0]}' inside STX script; use STX reactive directives, refs, or composables`,
            severity: 'warning',
            help: 'Replace imperative DOM queries/listeners with STX `:ref`, `@event`, signals, or lifecycle hooks.',
          })
        }
      }
    }

    return issues
  },
}
