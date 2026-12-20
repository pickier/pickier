import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const SPARSE_ARRAY_RE = /\[([^\]]*)\]/g
const CONSECUTIVE_COMMAS_RE = /,\s*,/

function isDestructuringArray(source: string, matchStart: number, matchEnd: number): boolean {
  const after = source.slice(matchEnd).trimStart()
  // `const [, b, , d] = arr` or `[, a] = fn()`
  if (after.startsWith('=') && !after.startsWith('==') && !after.startsWith('=>'))
    return true
  // `for (const [, v] of entries)`
  if (/^(?:of|in)\b/.test(after))
    return true
  // Preceded directly by `const`, `let`, or `var`
  const before = source.slice(0, matchStart).trimEnd()
  if (/\b(?:const|let|var)$/.test(before))
    return true
  return false
}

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
        if (CONSECUTIVE_COMMAS_RE.test(match[1]) && !isDestructuringArray(line, match.index, match.index + match[0].length)) {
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
      return slice.replace(SPARSE_ARRAY_RE, (fullMatch, inner, offset) => {
        if (!CONSECUTIVE_COMMAS_RE.test(inner))
          return fullMatch
        if (isDestructuringArray(slice, offset, offset + fullMatch.length))
          return fullMatch
        let fixedInner = inner
        while (CONSECUTIVE_COMMAS_RE.test(fixedInner))
          fixedInner = fixedInner.replace(/,\s*,/, ', undefined,')
        return `[${fixedInner}]`
      })
    })
  },
}
