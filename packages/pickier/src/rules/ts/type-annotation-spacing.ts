import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const TYPE_ANNOTATION_RE = /([a-zA-Z_$][a-zA-Z0-9_$]*\??)\s*:\s*([A-Z][a-zA-Z0-9_$<>[\]|&]*|string|number|boolean|null|undefined|void|never|any|unknown|object|symbol|bigint)/g

function isTernaryOrLabel(maskedLine: string, matchStart: number): boolean {
  const before = maskedLine.slice(0, matchStart)
  if (/\b(?:case|default)\s+$/.test(before))
    return true
  // A `?` followed by non-`:` before this colon indicates a ternary expression (`cond ? a : B`)
  const lastQ = before.lastIndexOf('?')
  if (lastQ !== -1 && before[lastQ + 1] !== '.' && before[lastQ + 1] !== '?' && !before.slice(lastQ + 1).includes(':'))
    return true
  return false
}

export const typeAnnotationSpacingRule: RuleModule = {
  meta: {
    docs: 'Require consistent spacing around type annotation colons',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes(':'))
      return []
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.includes(':'))
        continue

      let match
      TYPE_ANNOTATION_RE.lastIndex = 0
      while ((match = TYPE_ANNOTATION_RE.exec(line)) !== null) {
        if (isTernaryOrLabel(line, match.index))
          continue

        const fullMatch = match[0]
        const colonIdx = fullMatch.indexOf(':')
        const absColonIdx = match.index + colonIdx

        // Check: no space before colon (default)
        if (colonIdx > 0 && line[absColonIdx - 1] === ' ' && !/\?\s*$/.test(match[1])) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: absColonIdx + 1,
            ruleId: 'ts/type-annotation-spacing',
            message: 'Unexpected space before colon in type annotation',
            severity: 'warning',
          })
        }

        // Check: require space after colon
        if (absColonIdx + 1 < line.length && line[absColonIdx + 1] !== ' ' && line[absColonIdx + 1] !== '\t') {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: absColonIdx + 2,
            ruleId: 'ts/type-annotation-spacing',
            message: 'Missing space after colon in type annotation',
            severity: 'warning',
          })
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes(':'))
      return content
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const rawLines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    let changed = false

    for (let i = 0; i < rawLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      if (!masked.includes(':'))
        continue
      const edits: Array<{ start: number, end: number, replacement: string }> = []
      TYPE_ANNOTATION_RE.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = TYPE_ANNOTATION_RE.exec(masked)) !== null) {
        if (isTernaryOrLabel(masked, m.index))
          continue
        const replacement = `${m[1]}: ${m[2]}`
        if (m[0] !== replacement)
          edits.push({ start: m.index, end: m.index + m[0].length, replacement })
      }
      if (edits.length === 0)
        continue
      let raw = rawLines[i]
      for (let k = edits.length - 1; k >= 0; k--) {
        const e = edits[k]!
        raw = raw.slice(0, e.start) + e.replacement + raw.slice(e.end)
      }
      if (raw !== rawLines[i]) {
        rawLines[i] = raw
        changed = true
      }
    }

    return changed ? rawLines.join(eol) : content
  },
}
