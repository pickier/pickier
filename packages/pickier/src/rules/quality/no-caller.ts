import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const CALLER_RE = /\barguments\s*\.\s*(caller|callee)\b/g

export const noCallerRule: RuleModule = {
  meta: {
    docs: 'Disallow use of arguments.caller or arguments.callee',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('arguments'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('arguments'))
        continue

      CALLER_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = CALLER_RE.exec(line); match !== null; match = CALLER_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/no-caller',
          message: `Avoid arguments.${match[1]}`,
          severity: 'error',
        })
      }
    }

    return issues
  },
}
