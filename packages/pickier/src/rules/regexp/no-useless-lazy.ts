import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource } from '../../lexer'

function isEscaped(pattern: string, idx: number): boolean {
  let backslashes = 0
  for (let i = idx - 1; i >= 0 && pattern[i] === '\\'; i--)
    backslashes++
  return backslashes % 2 === 1
}

function stripUselessLazy(pattern: string): string {
  // Only trailing `+?$` / `*?$` / `??$` (unescaped) is semantically equivalent
  // when made greedy, because `$` forces matching to the end.
  // Trailing `+?` / `*?` / `??` without `$` changes match length and must NOT be auto-rewritten.
  if (pattern.length >= 3 && pattern.endsWith('$') && pattern[pattern.length - 2] === '?' && !isEscaped(pattern, pattern.length - 2)) {
    const q = pattern[pattern.length - 3]
    if ((q === '+' || q === '*' || q === '?') && !isEscaped(pattern, pattern.length - 3))
      return `${pattern.slice(0, -2)}$`
  }
  return pattern
}

/**
 * Disallow lazy quantifiers when they don't affect matching behavior
 *
 * Examples of useless lazy:
 * - /a+?$/ - lazy is useless because $ forces end-of-string
 * - /a*?b/ - lazy might be useless in some contexts
 */
export const noUselessLazy: RuleModule = {
  meta: {
    docs: 'Disallow lazy quantifiers that don\'t affect the matching behavior',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('?'))
      return []
    const issues: LintIssue[] = []
    const { regions } = lexSource(content)
    // Precompute line start offsets lazily only when a regex is found
    let lineStarts: number[] | null = null
    const lineColAt = (offset: number): { line: number, col0: number } => {
      if (lineStarts === null) {
        lineStarts = [0]
        for (let p = 0; p < content.length; p++) {
          if (content.charCodeAt(p) === 10)
            lineStarts.push(p + 1)
        }
      }
      let lo = 0
      let hi = lineStarts.length - 1
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (lineStarts[mid] <= offset) lo = mid
        else hi = mid - 1
      }
      return { line: lo + 1, col0: offset - lineStarts[lo] }
    }

    for (const r of regions) {
      if (r.kind !== 'regex')
        continue
      const pattern = content.slice(r.start, r.end)
      const p = pattern.length

      // Trailing unescaped [+*?]?$
      if (p >= 3 && pattern[p - 1] === '$' && pattern[p - 2] === '?' && !isEscaped(pattern, p - 2)) {
        const q = pattern[p - 3]
        if ((q === '+' || q === '*' || q === '?') && !isEscaped(pattern, p - 3)) {
          const { line, col0 } = lineColAt(r.start - 1)
          issues.push({
            filePath: context.filePath,
            line,
            column: col0 + p - 1,
            ruleId: 'regexp/no-useless-lazy',
            message: 'Lazy quantifier is useless before end-of-string anchor',
            severity: 'error',
          })
        }
      }

      // Trailing unescaped [+*?]?
      if (p >= 2 && pattern[p - 1] === '?' && !isEscaped(pattern, p - 1)) {
        const q = pattern[p - 2]
        if ((q === '+' || q === '*' || q === '?') && !isEscaped(pattern, p - 2)) {
          const { line, col0 } = lineColAt(r.start - 1)
          issues.push({
            filePath: context.filePath,
            line,
            column: col0 + p - 1,
            ruleId: 'regexp/no-useless-lazy',
            message: 'Lazy quantifier is useless at the end of the pattern',
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('?'))
      return content
    const { regions } = lexSource(content)
    const edits: Array<{ start: number, end: number, replacement: string }> = []
    for (const r of regions) {
      if (r.kind !== 'regex')
        continue
      const body = content.slice(r.start, r.end)
      const fixed = stripUselessLazy(body)
      if (fixed !== body)
        edits.push({ start: r.start, end: r.end, replacement: fixed })
    }
    if (edits.length === 0)
      return content
    let out = content
    for (let i = edits.length - 1; i >= 0; i--) {
      const e = edits[i]!
      out = out.slice(0, e.start) + e.replacement + out.slice(e.end)
    }
    return out
  },
}
