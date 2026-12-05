import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource } from '../../lexer'

const DOLLAR_BRACE = '$' + '{'

export const templateCurlySpacingRule: RuleModule = {
  meta: {
    docs: 'Disallow spaces inside template literal interpolation curly braces',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes(DOLLAR_BRACE))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Find ${ with space after
      for (let idx = line.indexOf(DOLLAR_BRACE, 0); idx !== -1; idx = line.indexOf(DOLLAR_BRACE, idx)) {
        const afterOpen = idx + 2
        if (afterOpen < line.length && (line[afterOpen] === ' ' || line[afterOpen] === '\t')) {
          // Check we're likely inside a template literal by counting backticks before
          const before = line.slice(0, idx)
          const backticks = (before.match(/`/g) || []).length
          if (backticks % 2 === 1) {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: afterOpen + 1,
              ruleId: 'style/template-curly-spacing',
              message: `Unexpected space after '\${'`,
              severity: 'warning',
            })
          }
        }

        // Find matching }
        let depth = 1
        let closeIdx = afterOpen
        while (closeIdx < line.length && depth > 0) {
          if (line[closeIdx] === '{')
            depth++
          if (line[closeIdx] === '}')
            depth--
          if (depth > 0)
            closeIdx++
        }

        if (depth === 0 && closeIdx > 0) {
          const beforeClose = line[closeIdx - 1]
          if (beforeClose === ' ' || beforeClose === '\t') {
            const before = line.slice(0, idx)
            const backticks = (before.match(/`/g) || []).length
            if (backticks % 2 === 1) {
              issues.push({
                filePath: context.filePath,
                line: i + 1,
                column: closeIdx,
                ruleId: 'style/template-curly-spacing',
                message: 'Unexpected space before \'}\'',
                severity: 'warning',
              })
            }
          }
        }

        idx = afterOpen
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes(DOLLAR_BRACE))
      return content

    const { regions } = lexSource(content)
    const removals: Array<[number, number]> = []

    for (const region of regions) {
      if (region.kind !== 'template')
        continue

      // Leading horizontal spaces right after `${` opening a real template interpolation
      if (content[region.end] === '$' && content[region.end + 1] === '{') {
        const wsStart = region.end + 2
        let wsEnd = wsStart
        while (wsEnd < content.length && (content[wsEnd] === ' ' || content[wsEnd] === '\t'))
          wsEnd++
        if (wsEnd > wsStart && wsEnd < content.length && content[wsEnd] !== '\n' && content[wsEnd] !== '\r' && content[wsEnd] !== '}')
          removals.push([wsStart, wsEnd])
      }

      // Trailing horizontal spaces right before `}` closing a real template interpolation
      if (region.start > 0 && content[region.start - 1] === '}') {
        const wsEnd = region.start - 1
        let wsStart = wsEnd
        while (wsStart > 0 && (content[wsStart - 1] === ' ' || content[wsStart - 1] === '\t'))
          wsStart--
        if (wsStart < wsEnd && wsStart > 0 && content[wsStart - 1] !== '\n' && content[wsStart - 1] !== '\r')
          removals.push([wsStart, wsEnd])
      }
    }

    if (removals.length === 0)
      return content

    removals.sort((a, b) => a[0] - b[0])
    let out = ''
    let cursor = 0
    for (const [start, end] of removals) {
      if (start < cursor)
        continue
      out += content.slice(cursor, start)
      cursor = end
    }
    out += content.slice(cursor)
    return out
  },
}
