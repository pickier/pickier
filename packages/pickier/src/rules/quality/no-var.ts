import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const VAR_RE = /\bvar\s+/g
// Never rewrite property accesses like `obj.var = 1`
const VAR_FIX_RE = /(?<!\.)\bvar\s+/g

export const noVarRule: RuleModule = {
  meta: {
    docs: 'Require let or const instead of var',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('var'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('var'))
        continue

      VAR_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = VAR_RE.exec(line); match !== null; match = VAR_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/no-var',
          message: 'Unexpected var, use let or const instead',
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes('var'))
      return text

    return transformCodeRegions(text, (slice) => {
      if (!slice.includes('var'))
        return slice
      return slice.replace(VAR_FIX_RE, 'let ')
    })
  },
}
