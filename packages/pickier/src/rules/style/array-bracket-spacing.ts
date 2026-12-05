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

export const arrayBracketSpacingRule: RuleModule = {
  meta: {
    docs: 'Disallow spaces inside array brackets',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('[') && !content.includes(']'))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue

      for (let j = 0; j < line.length; j++) {
        if (line[j] === '[' && !isInStringOrComment(line, j)) {
          const next = line[j + 1]
          // Skip empty brackets [] and multiline arrays ([ at end of line)
          if (next === ']' || next === undefined || next === '\n')
            continue

          if (next === ' ' || next === '\t') {
            // Check if same line has matching ]
            const closeIdx = line.indexOf(']', j + 1)
            if (closeIdx !== -1) {
              issues.push({
                filePath: context.filePath,
                line: i + 1,
                column: j + 2,
                ruleId: 'style/array-bracket-spacing',
                message: 'Unexpected space after \'[\'',
                severity: 'warning',
              })
            }
          }
        }

        if (line[j] === ']' && !isInStringOrComment(line, j)) {
          const prev = j > 0 ? line[j - 1] : undefined
          if (prev === '[' || prev === undefined)
            continue

          if (prev === ' ' || prev === '\t') {
            // Check if same line has matching [
            const openIdx = line.lastIndexOf('[', j - 1)
            if (openIdx !== -1) {
              issues.push({
                filePath: context.filePath,
                line: i + 1,
                column: j,
                ruleId: 'style/array-bracket-spacing',
                message: 'Unexpected space before \']\'',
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
    if (!content.includes('[') && !content.includes(']'))
      return content
    return transformCodeRegions(content, (slice) => {
      if (!slice.includes('[') && !slice.includes(']'))
        return slice
      // Remove horizontal spaces inside single-line array brackets
      let fixed = slice.replace(/\[[ \t]+([^ \t\r\n\]])/g, '[$1')
      fixed = fixed.replace(/([^ \t\r\n\[])[ \t]+\]/g, '$1]')
      return fixed
    })
  },
}
