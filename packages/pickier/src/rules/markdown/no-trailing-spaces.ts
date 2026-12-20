import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines } from './_fence-tracking'

/**
 * MD009 - Trailing spaces
 */
export const noTrailingSpacesRule: RuleModule = {
  meta: {
    docs: 'Lines should not end with trailing spaces',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)
    const options = (ctx.options as { br_spaces?: number }) || {}
    const brSpaces = options.br_spaces !== undefined ? options.br_spaces : 2

    for (let i = 0; i < lines.length; i++) {
      if (codeLines.has(i))
        continue
      const line = lines[i]

      const match = line.match(/[ \t]+$/)
      if (match) {
        if (brSpaces === 0 || match[0].length !== brSpaces) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: line.length - match[0].length + 1,
            ruleId: 'markdown/no-trailing-spaces',
            message: `Trailing spaces found (${match[0].length} space${match[0].length !== 1 ? 's' : ''})`,
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
  fix: (text, ctx) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)
    const options = (ctx.options as { br_spaces?: number }) || {}
    const brSpaces = options.br_spaces !== undefined ? options.br_spaces : 2

    const fixedLines = lines.map((line, i) => {
      if (codeLines.has(i))
        return line
      const match = line.match(/[ \t]+$/)
      if (match) {
        if (brSpaces > 0 && match[0].length === brSpaces) {
          return line
        }
        return line.replace(/[ \t]+$/, '')
      }
      return line
    })

    return fixedLines.join(eol)
  },
}
