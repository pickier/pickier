import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines } from './_fence-tracking'

/**
 * MD042 - No empty links
 */
export const noEmptyLinksRule: RuleModule = {
  meta: {
    docs: 'Links should not be empty',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)

    for (let i = 0; i < lines.length; i++) {
      if (codeLines.has(i))
        continue
      const line = lines[i]

      // Replace inline code spans with placeholder text to avoid false matches
      const stripped = line.replace(/`[^`]+`/g, m => 'x'.repeat(m.length))

      // Check for empty link URLs [text]()
      const emptyUrlMatches = stripped.matchAll(/\[[^\]]+\]\(\s*\)/g)

      for (const match of emptyUrlMatches) {
        const column = match.index! + 1
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column,
          ruleId: 'markdown/no-empty-links',
          message: 'Empty link URL',
          severity: 'error',
        })
      }

      // Check for empty link text [](url) — exclude images ![](img.png) where empty alt text is valid
      const emptyTextMatches = stripped.matchAll(/(?<!!)\[\s*\]\([^)]+\)/g)

      for (const match of emptyTextMatches) {
        const column = match.index! + 1
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column,
          ruleId: 'markdown/no-empty-links',
          message: 'Empty link text',
          severity: 'error',
        })
      }
    }

    return issues
  },
}
