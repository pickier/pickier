import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const WITH_RE = /\bwith\s*\(/g

export const noWithRule: RuleModule = {
  meta: {
    docs: 'Disallow with statements',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('with'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('with'))
        continue

      WITH_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = WITH_RE.exec(line); match !== null; match = WITH_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/no-with',
          message: 'Unexpected use of \'with\' statement',
          severity: 'error',
        })
      }
    }

    return issues
  },
}
