import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const KEY_VALUE_RE = /^(\s*)([a-zA-Z_$][a-zA-Z0-9_$]*\s*(?:\?)?):(\S)/
const SPACE_BEFORE_COLON_RE = /^(\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)[ \t]+:/

export const keySpacingRule: RuleModule = {
  meta: {
    docs: 'Require space after colon in object properties',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes(':'))
      return []
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      if (!masked.includes(':'))
        continue
      const trimmed = masked.trim()
      if (/^(?:case|default)\b/.test(trimmed))
        continue

      const match = masked.match(KEY_VALUE_RE)
      if (match && !match[3].startsWith('/')) {
        const colonIdx = match[1].length + match[2].length
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: colonIdx + 2,
          ruleId: 'style/key-spacing',
          message: 'Missing space after colon in property',
          severity: 'warning',
        })
      }

      const spaceBefore = masked.match(SPACE_BEFORE_COLON_RE)
      if (spaceBefore) {
        const colonIdx = masked.indexOf(':', spaceBefore[1].length + spaceBefore[2].length)
        if (colonIdx !== -1) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: colonIdx + 1,
            ruleId: 'style/key-spacing',
            message: 'Unexpected space before colon in property',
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
      const trimmed = masked.trim()
      if (/^(?:case|default)\b/.test(trimmed))
        continue
      const match = masked.match(KEY_VALUE_RE)
      if (match && !match[3].startsWith('/')) {
        const colonIdx = match[1].length + match[2].length
        const raw = rawLines[i]
        rawLines[i] = `${raw.slice(0, colonIdx + 1)} ${raw.slice(colonIdx + 1)}`
        changed = true
      }
    }

    return changed ? rawLines.join(eol) : content
  },
}
