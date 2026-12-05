import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource } from '../../lexer'

/**
 * Collapse runs of 2+ literal spaces outside `[...]` character classes inside a
 * regex pattern body into equivalent quantifiers (` {n}`, ` {n,}`, etc.).
 */
function collapseRegexSpaces(body: string): string {
  if (!body.includes('  '))
    return body
  let out = ''
  let inClass = false
  let i = 0
  while (i < body.length) {
    const ch = body[i]!
    if (ch === '\\') {
      out += body.slice(i, i + 2)
      i += 2
      continue
    }
    if (ch === '[' && !inClass) {
      inClass = true
      out += ch
      i++
      continue
    }
    if (ch === ']' && inClass) {
      inClass = false
      out += ch
      i++
      continue
    }
    if (!inClass && ch === ' ') {
      let end = i + 1
      while (end < body.length && body[end] === ' ')
        end++
      const count = end - i
      if (count >= 2) {
        const next = body[end]
        if (next === '+') {
          out += ` {${count},}`
          i = end + 1
          continue
        }
        if (next === '*') {
          out += count === 2 ? ' +' : ` {${count - 1},}`
          i = end + 1
          continue
        }
        if (next === '?') {
          out += ` {${count - 1},${count}}`
          i = end + 1
          continue
        }
        if (next === '{') {
          // Keep the last space attached to its `{...}` quantifier
          out += count === 2 ? '  ' : ` {${count - 1}} `
          i = end
          continue
        }
        out += ` {${count}}`
        i = end
        continue
      }
    }
    out += ch
    i++
  }
  return out
}

/**
 * Disallow multiple spaces in regular expressions.
 * Use quantifiers like {2} instead for clarity.
 *
 * Violations:
 * - `/foo  bar/` (use /foo {2}bar/ instead)
 * - `/  +/` (multiple spaces)
 */
export const noRegexSpaces: RuleModule = {
  meta: {
    docs: 'Disallow multiple spaces in regular expressions',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Skip comment-only lines (// and ///)
      if (/^\s*\/\//.test(line))
        continue

      // Find regex literals: /.../ or new RegExp('...')
      // Pattern for regex literals
      const regexLiteralPattern = /\/(?![*/])((?:\\.|[^/\\])+)\/[gimsuvy]*/g
      let match

      for (match = regexLiteralPattern.exec(line); match !== null; match = regexLiteralPattern.exec(line)) {
        const regexContent = match[1]

        // Check for multiple consecutive spaces in the regex
        if (/ {2,}/.test(regexContent)) {
          const column = match.index + 1

          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column,
            ruleId: 'no-regex-spaces',
            message: 'Multiple spaces in regular expression',
            severity: 'error',
            help: 'Use quantifiers like {2} instead of multiple spaces for clarity.',
          })
        }
      }

      // Also check RegExp constructor
      const regExpPattern = /new\s+RegExp\s*\(\s*['"`]([^'"`]+)['"`]/g
      for (match = regExpPattern.exec(line); match !== null; match = regExpPattern.exec(line)) {
        const regexContent = match[1]

        if (/ {2,}/.test(regexContent)) {
          const column = match.index + 1

          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column,
            ruleId: 'no-regex-spaces',
            message: 'Multiple spaces in regular expression',
            severity: 'error',
            help: 'Use quantifiers like {2} instead of multiple spaces for clarity.',
          })
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('  '))
      return content

    // 1. Fix true regex literal regions identified by the lexer (never touches strings or comments)
    const { regions } = lexSource(content)
    const edits: Array<{ start: number, end: number, replacement: string }> = []
    for (const r of regions) {
      if (r.kind !== 'regex')
        continue
      const body = content.slice(r.start, r.end)
      const fixed = collapseRegexSpaces(body)
      if (fixed !== body)
        edits.push({ start: r.start, end: r.end, replacement: fixed })
    }

    let out = content
    if (edits.length > 0) {
      for (let i = edits.length - 1; i >= 0; i--) {
        const e = edits[i]!
        out = out.slice(0, e.start) + e.replacement + out.slice(e.end)
      }
    }

    // 2. Also fix `new RegExp('...')` string literal arguments
    if (out.includes('RegExp')) {
      out = out.replace(/(new\s+RegExp\s*\(\s*)(['"`])([^'"`]+)\2/g, (full, prefix: string, quote: string, body: string) => {
        const fixed = collapseRegexSpaces(body)
        return fixed === body ? full : `${prefix}${quote}${fixed}${quote}`
      })
    }

    return out
  },
}
