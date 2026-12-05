import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const ALERT_RE = /\b(alert|confirm|prompt)\s*\(/g

export const noAlertRule: RuleModule = {
  meta: {
    docs: 'Disallow alert, confirm, and prompt',
    recommended: false, // Often disabled in development
  },
  check: (text, ctx) => {
    if (!text.includes('alert') && !text.includes('confirm') && !text.includes('prompt'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('alert') && !line.includes('confirm') && !line.includes('prompt'))
        continue

      ALERT_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = ALERT_RE.exec(line); match !== null; match = ALERT_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/no-alert',
          message: `Unexpected ${match[1]}`,
          severity: 'warning',
        })
      }
    }

    return issues
  },
}
