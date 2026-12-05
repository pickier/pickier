import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const SPARSE_ARRAY_RE = /\[([^\]]*)\]/g
const CONSECUTIVE_COMMAS_RE = /,\s*,/

export const noSparseArraysRule: RuleModule = {
  meta: {
    docs: 'Disallow sparse arrays (arrays with empty slots)',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('['))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('['))
        continue

      // Match array literals with consecutive commas (sparse arrays)
      // Examples: [1,,3] or [,,] or [1,,,4]
      SPARSE_ARRAY_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = SPARSE_ARRAY_RE.exec(line); match !== null; match = SPARSE_ARRAY_RE.exec(line)) {
        // Check if it's really sparse (not just trailing comma)
        if (CONSECUTIVE_COMMAS_RE.test(match[1])) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: match.index + 1,
            ruleId: 'eslint/no-sparse-arrays',
            message: 'Unexpected sparse array',
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes('['))
      return text

    return transformCodeRegions(text, (slice) => {
      if (!slice.includes('['))
        return slice
      return slice.replace(SPARSE_ARRAY_RE, (fullMatch, inner) => {
        if (!CONSECUTIVE_COMMAS_RE.test(inner))
          return fullMatch
        let fixedInner = inner
        while (CONSECUTIVE_COMMAS_RE.test(fixedInner))
          fixedInner = fixedInner.replace(/,\s*,/, ', undefined,')
        return `[${fixedInner}]`
      })
    })
  },
}
