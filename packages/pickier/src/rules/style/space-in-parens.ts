import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { transformCodeRegions } from '../../lexer'

function isInStringOrComment(line: string, index: number): boolean {
  const before = line.slice(0, index)
  if (before.includes('//'))
    return true
  const singles = (before.match(/'/g) || []).length
  const doubles = (before.match(/"/g) || []).length
  const backticks = (before.match(/`/g) || []).length
  return singles % 2 === 1 || doubles % 2 === 1 || backticks % 2 === 1
}

export const spaceInParensRule: RuleModule = {
  meta: {
    docs: 'Disallow spaces inside parentheses',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('(') && !content.includes(')'))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue

      for (let j = 0; j < line.length; j++) {
        if (line[j] === '(' && !isInStringOrComment(line, j)) {
          const next = line[j + 1]
          if (next === ')' || next === undefined || next === '\n')
            continue

          if (next === ' ') {
            // Allow space if followed by another paren or brace for readability
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: j + 2,
              ruleId: 'style/space-in-parens',
              message: 'Unexpected space after \'(\'',
              severity: 'warning',
            })
          }
        }

        if (line[j] === ')' && !isInStringOrComment(line, j)) {
          if (j === 0)
            continue
          const prev = line[j - 1]
          if (prev === '(')
            continue

          if (prev === ' ') {
            // Find matching (
            const beforeParen = line.slice(0, j)
            if (beforeParen.includes('(')) {
              issues.push({
                filePath: context.filePath,
                line: i + 1,
                column: j,
                ruleId: 'style/space-in-parens',
                message: 'Unexpected space before \')\'',
                severity: 'warning',
              })
            }
          }
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('(') && !content.includes(')'))
      return content
    return transformCodeRegions(content, (slice) => {
      if (!slice.includes('(') && !slice.includes(')'))
        return slice
      // Remove horizontal spaces after ( and before ) without collapsing multiline parens
      let fixed = slice.replace(/\([ \t]+([^ \t\r\n)])/g, '($1')
      fixed = fixed.replace(/([^ \t\r\n(])[ \t]+\)/g, '$1)')
      return fixed
    })
  },
}
