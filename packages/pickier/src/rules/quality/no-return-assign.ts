import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const RETURN_ASSIGN_RE = /\breturn\s[^;]*\b[\w$]+\s*(?<![!<>=])=(?![=>])/g

export const noReturnAssignRule: RuleModule = {
  meta: {
    docs: 'Disallow assignment operators in return statements',
    recommended: false,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('return') || !line.includes('='))
        continue

      RETURN_ASSIGN_RE.lastIndex = 0
      let match
      for (match = RETURN_ASSIGN_RE.exec(line); match !== null; match = RETURN_ASSIGN_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: Math.max(1, match.index + 1),
          ruleId: 'eslint/no-return-assign',
          message: 'Return statement should not contain assignment',
          severity: 'error',
        })
      }
    }

    return issues
  },
}
