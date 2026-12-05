import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { computeLineStartsInTemplate } from '../general/_template-tracking'

/**
 * Disallow trailing whitespace at the end of lines.
 * Helps keep code clean and avoid unnecessary diffs.
 *
 * Violations:
 * - Lines ending with spaces or tabs
 */
export const noTrailingSpaces: RuleModule = {
  meta: {
    docs: 'Disallow trailing whitespace at the end of lines',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Check if line has trailing whitespace
      const trailingWhitespace = line.match(/(\s+)$/)
      if (trailingWhitespace) {
        const column = line.length - trailingWhitespace[1].length + 1

        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column,
          ruleId: 'style/no-trailing-spaces',
          message: 'Trailing spaces not allowed',
          severity: 'error',
          help: 'Remove trailing whitespace from the end of this line.',
        })
      }
    }

    return issues
  },
  fix(content: string): string {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = content.split(/\r?\n/)
    const inTemplate = computeLineStartsInTemplate(content)
    let changed = false
    const fixed = lines.map((line, i) => {
      if (inTemplate[i] || (inTemplate[i + 1] && line.includes('`')))
        return line
      const trimmed = line.replace(/[ \t]+$/, '')
      if (trimmed !== line)
        changed = true
      return trimmed
    })
    return changed ? fixed.join(eol) : content
  },
}
