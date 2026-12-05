import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource } from '../../lexer'

function isEscaped(pattern: string, idx: number): boolean {
  let backslashes = 0
  for (let i = idx - 1; i >= 0 && pattern[i] === '\\'; i--)
    backslashes++
  return backslashes % 2 === 1
}

function stripUselessLazy(pattern: string): string {
  // Trailing `+?$` / `*?$` / `??$` (unescaped)
  if (pattern.length >= 3 && pattern.endsWith('$') && pattern[pattern.length - 2] === '?' && !isEscaped(pattern, pattern.length - 2)) {
    const q = pattern[pattern.length - 3]
    if ((q === '+' || q === '*' || q === '?') && !isEscaped(pattern, pattern.length - 3))
      return `${pattern.slice(0, -2)}$`
  }
  // Trailing `+?` / `*?` / `??` (unescaped)
  if (pattern.length >= 2 && pattern.endsWith('?') && !isEscaped(pattern, pattern.length - 1)) {
    const q = pattern[pattern.length - 2]
    if ((q === '+' || q === '*' || q === '?') && !isEscaped(pattern, pattern.length - 2))
      return pattern.slice(0, -1)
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
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Skip comments
      if (line.trim().startsWith('//') || line.trim().startsWith('/*') || line.trim().startsWith('*'))
        continue

      // Find regex literals: /pattern/flags
      const regexPattern = /\/(?![/*])([^/\n\r\\]|\\.)+\/[gimsuvy]*/g
      let match

      for (match = regexPattern.exec(line); match !== null; match = regexPattern.exec(line)) {
        const regex = match[0]
        const pattern = regex.slice(1, regex.lastIndexOf('/'))

        // Check for lazy quantifiers followed by end-of-string anchors
        // Pattern: any lazy quantifier (+?, *?, ??) followed by $ or end of pattern
        if (/[+*?]\?\$$/.test(pattern)) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: match.index + pattern.search(/[+*?]\?\$$/) + 2,
            ruleId: 'regexp/no-useless-lazy',
            message: 'Lazy quantifier is useless before end-of-string anchor',
            severity: 'error',
          })
        }

        // Check for lazy quantifiers at the end of the pattern
        if (/[+*?]\?$/.test(pattern)) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: match.index + pattern.length - 1,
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
