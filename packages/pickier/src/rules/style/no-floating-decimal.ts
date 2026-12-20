import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

// Match .5 (leading dot without 0) - must not be preceded by an identifier, digit, dot, ) or ]
const LEADING_DOT_RE = /(?<![a-zA-Z_$0-9.)\]])\.\d/g
// Match 2. (trailing dot without digit after) - must be a numeric literal (not `user1.$id`)
const TRAILING_DOT_RE = /(?<![a-zA-Z_$0-9.])\d+\.(?!\d|\.|\w|\$)/g

export const noFloatingDecimalRule: RuleModule = {
  meta: {
    docs: 'Disallow floating decimals like .5 or 2.',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('.'))
      return []
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.includes('.'))
        continue

      let match
      LEADING_DOT_RE.lastIndex = 0
      while ((match = LEADING_DOT_RE.exec(line)) !== null) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'style/no-floating-decimal',
          message: 'Unexpected leading decimal point',
          severity: 'warning',
          help: 'Add a leading 0 before the decimal point: 0.5 instead of .5',
        })
      }

      TRAILING_DOT_RE.lastIndex = 0
      while ((match = TRAILING_DOT_RE.exec(line)) !== null) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: match.index + match[0].length - 1,
          ruleId: 'style/no-floating-decimal',
          message: 'Unexpected trailing decimal point',
          severity: 'warning',
          help: 'Add a trailing 0 after the decimal point: 2.0 instead of 2.',
        })
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('.'))
      return content
    return transformCodeRegions(content, (slice) => {
      if (!slice.includes('.'))
        return slice
      let fixed = slice.replace(LEADING_DOT_RE, m => `0${m}`)
      fixed = fixed.replace(TRAILING_DOT_RE, m => `${m}0`)
      return fixed
    })
  },
}
