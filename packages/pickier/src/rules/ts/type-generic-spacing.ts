import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const JS_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'return', 'throw',
  'typeof', 'void', 'delete', 'await', 'yield', 'in', 'of', 'new', 'const', 'let', 'var',
])

// Find balanced `<...>` generic argument spans directly attached to an identifier (`Ident<...>`).
// Requiring no space before `<` avoids matching binary comparison expressions like `if (a < b && c > d)`.
function findGenericSpans(maskedLine: string): Array<{ open: number, close: number }> {
  const spans: Array<{ open: number, close: number }> = []
  const openRe = /([A-Za-z_$][A-Za-z0-9_$]*)<(?!<|=)/g
  let m: RegExpExecArray | null
  while ((m = openRe.exec(maskedLine)) !== null) {
    if (JS_KEYWORDS.has(m[1]))
      continue
    const open = m.index + m[1].length
    let depth = 1
    let close = -1
    for (let j = open + 1; j < maskedLine.length; j++) {
      const ch = maskedLine[j]
      if (ch === ';' || (ch === '&' && maskedLine[j + 1] === '&') || (ch === '|' && maskedLine[j + 1] === '|'))
        break
      if (ch === '<') depth++
      else if (ch === '>' && maskedLine[j - 1] !== '=') {
        depth--
        if (depth === 0) {
          close = j
          break
        }
      }
    }
    if (close > open) {
      spans.push({ open, close })
    }
  }
  return spans
}

export const typeGenericSpacingRule: RuleModule = {
  meta: {
    docs: 'Disallow spaces inside TypeScript generic angle brackets',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('<'))
      return []
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.includes('<'))
        continue

      for (const { open, close } of findGenericSpans(line)) {
        if (open + 1 < close && (line[open + 1] === ' ' || line[open + 1] === '\t')) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: open + 2,
            ruleId: 'ts/type-generic-spacing',
            message: 'Unexpected space after \'<\' in generic type',
            severity: 'warning',
          })
        }
        if (close > open + 1 && (line[close - 1] === ' ' || line[close - 1] === '\t')) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: close + 1,
            ruleId: 'ts/type-generic-spacing',
            message: 'Unexpected space before \'>\' in generic type',
            severity: 'warning',
          })
        }
      }
    }

    return issues
  },
  fix(content: string, _context: RuleContext): string {
    if (!content.includes('<'))
      return content
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const rawLines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    let changed = false

    for (let i = 0; i < rawLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      if (!masked.includes('<'))
        continue
      const spans = findGenericSpans(masked)
      if (spans.length === 0)
        continue
      let raw = rawLines[i]
      // Collect single-character range deletions from right to left
      const deletes: Array<[number, number]> = []
      for (const { open, close } of spans) {
        let afterOpen = open + 1
        while (afterOpen < close && (masked[afterOpen] === ' ' || masked[afterOpen] === '\t'))
          afterOpen++
        if (afterOpen > open + 1)
          deletes.push([open + 1, afterOpen])
        let beforeClose = close
        while (beforeClose > open + 1 && (masked[beforeClose - 1] === ' ' || masked[beforeClose - 1] === '\t'))
          beforeClose--
        if (beforeClose < close)
          deletes.push([beforeClose, close])
      }
      if (deletes.length === 0)
        continue
      deletes.sort((a, b) => b[0] - a[0])
      for (const [s, e] of deletes) {
        raw = raw.slice(0, s) + raw.slice(e)
      }
      if (raw !== rawLines[i]) {
        rawLines[i] = raw
        changed = true
      }
    }

    return changed ? rawLines.join(eol) : content
  },
}
