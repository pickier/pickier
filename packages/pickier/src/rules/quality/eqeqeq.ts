import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const EQ_RE = /(?<![=!])==(?!=)/g
const NEQ_RE = /(?<!!)!=(?!=)/g

export const eqeqeqRule: RuleModule = {
  meta: {
    docs: 'Require === and !== instead of == and !=',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('==') && !text.includes('!='))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('==') && !line.includes('!='))
        continue

      let match: RegExpExecArray | null
      EQ_RE.lastIndex = 0
      for (match = EQ_RE.exec(line); match !== null; match = EQ_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/eqeqeq',
          message: 'Expected \'===\' and instead saw \'==\'',
          severity: 'error',
        })
      }

      NEQ_RE.lastIndex = 0
      for (match = NEQ_RE.exec(line); match !== null; match = NEQ_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/eqeqeq',
          message: 'Expected \'!==\' and instead saw \'!=\'',
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes('==') && !text.includes('!='))
      return text

    return transformCodeRegions(text, (slice) => {
      if (!slice.includes('==') && !slice.includes('!='))
        return slice
      return slice
        .replace(NEQ_RE, '!==')
        .replace(EQ_RE, '===')
    })
  },
}
