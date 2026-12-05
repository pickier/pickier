import type { LintIssue, RuleContext, RuleModule } from '../../types'

/**
 * Disallow multiple consecutive spaces in code (except for indentation).
 * This rule helps maintain code readability by preventing excessive spacing.
 *
 * Violations:
 * - `const x  = 1` (multiple spaces before =)
 * - `foo(a,  b)` (multiple spaces after comma)
 */
export const noMultiSpaces: RuleModule = {
  meta: {
    docs: 'Disallow multiple consecutive spaces',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Skip empty lines
      if (!line.trim())
        continue

      // Find leading whitespace (indentation)
      const leadingWhitespace = line.match(/^(\s*)/)?.[1] || ''
      const codeAfterIndent = line.slice(leadingWhitespace.length)

      // Check for multiple consecutive spaces in the code portion (not indentation)
      // Pattern: 2+ spaces not at start of line
      const multiSpacePattern = / {2,}/g
      let match

      for (match = multiSpacePattern.exec(codeAfterIndent); match !== null; match = multiSpacePattern.exec(codeAfterIndent)) {
        const column = leadingWhitespace.length + match.index + 1

        // Skip if it's in a string literal
        const beforeMatch = codeAfterIndent.slice(0, match.index)
        const singleQuotes = (beforeMatch.match(/'/g) || []).length
        const doubleQuotes = (beforeMatch.match(/"/g) || []).length
        const backticks = (beforeMatch.match(/`/g) || []).length

        // If odd number of quotes before this point, we're likely inside a string
        if (singleQuotes % 2 === 1 || doubleQuotes % 2 === 1 || backticks % 2 === 1)
          continue

        // Skip if it's in a comment
        if (beforeMatch.includes('//'))
          continue
        if (line.trim().startsWith('*') || line.trim().startsWith('/*'))
          continue

        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column,
          ruleId: 'style/no-multi-spaces',
          message: 'Multiple spaces found',
          severity: 'warning',
          help: 'Remove extra spaces. Use single spaces between tokens.',
        })
      }
    }

    return issues
  },
  fix(content: string): string {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = content.split(/\r?\n/)
    let changed = false

    const fixed = lines.map((line) => {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('//'))
        return line

      const leadingWhitespace = line.match(/^(\s*)/)?.[1] || ''
      const codeAfterIndent = line.slice(leadingWhitespace.length)
      if (!codeAfterIndent.includes('  '))
        return line

      let out = ''
      let inQuote: string | null = null
      let i = 0
      while (i < codeAfterIndent.length) {
        const ch = codeAfterIndent[i]
        if (inQuote) {
          out += ch
          if (ch === '\\' && i + 1 < codeAfterIndent.length) {
            out += codeAfterIndent[i + 1]
            i += 2
            continue
          }
          if (ch === inQuote)
            inQuote = null
          i++
          continue
        }
        if (ch === '\'' || ch === '"' || ch === '`') {
          inQuote = ch
          out += ch
          i++
          continue
        }
        if (ch === '/' && codeAfterIndent[i + 1] === '/') {
          out += codeAfterIndent.slice(i)
          break
        }
        if (ch === '/' && codeAfterIndent[i + 1] === '*') {
          const end = codeAfterIndent.indexOf('*/', i + 2)
          if (end === -1) {
            out += codeAfterIndent.slice(i)
            break
          }
          out += codeAfterIndent.slice(i, end + 2)
          i = end + 2
          continue
        }
        if (ch === ' ' && codeAfterIndent[i + 1] === ' ') {
          out += ' '
          while (i < codeAfterIndent.length && codeAfterIndent[i] === ' ')
            i++
          changed = true
          continue
        }
        out += ch
        i++
      }

      return leadingWhitespace + out
    })

    return changed ? fixed.join(eol) : content
  },
}
