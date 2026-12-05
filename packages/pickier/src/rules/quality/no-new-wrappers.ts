import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const WRAPPER_RE = /\bnew\s+(String|Number|Boolean)\s*\(/g

export const noNewWrappersRule: RuleModule = {
  meta: {
    docs: 'Disallow new operators with String, Number, and Boolean',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('new'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('new'))
        continue

      WRAPPER_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = WRAPPER_RE.exec(line); match !== null; match = WRAPPER_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/no-new-wrappers',
          message: `Do not use ${match[1]} as a constructor`,
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes('new'))
      return text

    return transformCodeRegions(text, (slice) => {
      if (!slice.includes('new'))
        return slice
      return slice.replace(WRAPPER_RE, '$1(')
    })
  },
}
