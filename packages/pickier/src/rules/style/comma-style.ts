import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

export const commaStyleRule: RuleModule = {
  meta: {
    docs: 'Enforce comma-last style (commas at the end of lines, not the beginning)',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const trimmed = (maskedLines[i] ?? '').trim()
      if (!trimmed)
        continue

      if (trimmed.startsWith(',')) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: lines[i].indexOf(',') + 1,
          ruleId: 'style/comma-style',
          message: 'Comma should be placed at the end of the previous line',
          severity: 'warning',
        })
      }
    }

    return issues
  },
  fix(content: string): string {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    const result: string[] = []
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const masked = maskedLines[i] ?? ''
      const trimmedMasked = masked.trim()

      if (trimmedMasked.startsWith(',') && result.length > 0) {
        const prevIdx = result.length - 1
        const prevMasked = (maskedLines[i - 1] ?? '').replace(/(?:\/\/|\/\*\s*\*\/)\s*$/, '')
        // Never append a comma to a comment-only line or after a trailing comment
        if (prevMasked.trim().length > 0) {
          let insertAt = prevMasked.length
          while (insertAt > 0 && /\s/.test(prevMasked[insertAt - 1]))
            insertAt--
          result[prevIdx] = `${result[prevIdx].slice(0, insertAt)},${result[prevIdx].slice(insertAt)}`
          const indent = line.match(/^(\s*)/)?.[1] || ''
          const commaPos = line.indexOf(',')
          result.push(indent + line.slice(commaPos + 1).trimStart())
          changed = true
          continue
        }
      }
      result.push(line)
    }

    return changed ? result.join(eol) : content
  },
}
