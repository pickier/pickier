import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const COND_ASSIGN_RE = /\b(?:if|while)\s*\([^)]*\b[\w$]+\s*(?<![!<>=])=(?![=>])[^)]*\)/g

export const noCondAssignRule: RuleModule = {
  meta: {
    docs: 'Disallow assignment operators in conditional expressions',
    recommended: true,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('='))
        continue

      COND_ASSIGN_RE.lastIndex = 0
      let match
      for (match = COND_ASSIGN_RE.exec(line); match !== null; match = COND_ASSIGN_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: Math.max(1, match.index + 1),
          ruleId: 'eslint/no-cond-assign',
          message: 'Expected a conditional expression and instead saw an assignment',
          severity: 'error',
        })
      }
    }

    return issues
  },
}
