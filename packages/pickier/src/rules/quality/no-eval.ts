import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const EVAL_RE = /\beval\s*\(/g

export const noEvalRule: RuleModule = {
  meta: {
    docs: 'Disallow use of eval()',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('eval'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('eval'))
        continue

      EVAL_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = EVAL_RE.exec(line); match !== null; match = EVAL_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/no-eval',
          message: 'eval can be harmful',
          severity: 'error',
        })
      }
    }

    return issues
  },
}
