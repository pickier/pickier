import type { RuleModule } from '../../types'
import { lexSource } from '../../lexer'

// Characters that don't need escaping in single/double quoted string literals
const UNNECESSARY_STRING_ESCAPES = new Set([
  '/', '(', ')', '[', ']', '{', '}', '<', '>', ':', '@', '#', '$', '%', '&',
  '=', '+', '-', '*', '?', '!', ';', ',', '|', '~', '`', '^',
])

function findUselessStringEscapes(text: string): Array<{ offset: number, char: string }> {
  if (!text.includes('\\'))
    return []
  const hits: Array<{ offset: number, char: string }> = []
  const { regions } = lexSource(text)
  for (const r of regions) {
    // Only inspect single/double-quoted strings (never regexes, comments, or template literals)
    if (r.kind !== 'string')
      continue
    const quote = text[r.start - 1]
    for (let i = r.start; i < r.end - 1; i++) {
      if (text[i] !== '\\')
        continue
      const next = text[i + 1]
      if (next === quote || next === '\\') {
        i++
        continue
      }
      if (UNNECESSARY_STRING_ESCAPES.has(next)) {
        hits.push({ offset: i, char: next })
      }
      i++
    }
  }
  return hits
}

export const noUselessEscapeRule: RuleModule = {
  meta: {
    docs: 'Disallow unnecessary escape characters',
    recommended: true,
  },
  check: (text, ctx) => {
    const hits = findUselessStringEscapes(text)
    if (hits.length === 0)
      return []
    const lineStarts: number[] = [0]
    for (let p = 0; p < text.length; p++) {
      if (text.charCodeAt(p) === 10)
        lineStarts.push(p + 1)
    }
    const lineColAt = (offset: number): { line: number, col: number } => {
      let lo = 0
      let hi = lineStarts.length - 1
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (lineStarts[mid] <= offset) lo = mid
        else hi = mid - 1
      }
      return { line: lo + 1, col: offset - lineStarts[lo] + 1 }
    }
    return hits.map(({ offset, char }) => {
      const { line, col } = lineColAt(offset)
      return {
        filePath: ctx.filePath,
        line,
        column: col,
        ruleId: 'eslint/no-useless-escape',
        message: `Unnecessary escape character: \\${char}`,
        severity: 'warning' as const,
      }
    })
  },
  fix: (text) => {
    const hits = findUselessStringEscapes(text)
    if (hits.length === 0)
      return text
    let out = text
    for (let i = hits.length - 1; i >= 0; i--) {
      const { offset } = hits[i]!
      out = out.slice(0, offset) + out.slice(offset + 1)
    }
    return out
  },
}
