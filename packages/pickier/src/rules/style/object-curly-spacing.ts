import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource, transformCodeRegions } from '../../lexer'

function isInStringOrComment(line: string, index: number): boolean {
  const before = line.slice(0, index)
  if (before.includes('//'))
    return true
  const singles = (before.match(/'/g) || []).length
  const doubles = (before.match(/"/g) || []).length
  const backticks = (before.match(/`/g) || []).length
  return singles % 2 === 1 || doubles % 2 === 1 || backticks % 2 === 1
}

export const objectCurlySpacingRule: RuleModule = {
  meta: {
    docs: 'Require spaces inside curly braces in objects and destructuring',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('{') && !content.includes('}'))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue

      // Find { followed by non-space (but not empty braces {})
      for (let j = 0; j < line.length; j++) {
        if (line[j] === '{' && !isInStringOrComment(line, j)) {
          const next = line[j + 1]
          // Skip empty braces, template literals ${}, and end of line
          if (next === '}' || next === undefined || next === '\n')
            continue
          // Skip template literal interpolation
          if (j > 0 && line[j - 1] === '$')
            continue

          if (next !== ' ' && next !== '\t') {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: j + 2,
              ruleId: 'style/object-curly-spacing',
              message: 'Missing space after \'{\'',
              severity: 'warning',
            })
          }
        }

        if (line[j] === '}' && !isInStringOrComment(line, j)) {
          const prev = j > 0 ? line[j - 1] : undefined
          // Skip empty braces and start of line
          if (prev === '{' || prev === undefined || prev === '\n')
            continue
          // Skip template literal interpolation (already closed)
          if (j + 1 < line.length && line.slice(j + 1).match(/^[^}]*\$\{/))
            continue

          if (prev !== ' ' && prev !== '\t') {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: j + 1,
              ruleId: 'style/object-curly-spacing',
              message: 'Missing space before \'}\'',
              severity: 'warning',
            })
          }
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('{') && !content.includes('}'))
      return content

    const lexed = lexSource(content)
    const templateCloseBraces = new Set<number>()
    for (const region of lexed.regions) {
      if (region.kind === 'template' && region.start > 0 && content[region.start - 1] === '}')
        templateCloseBraces.add(region.start - 1)
    }

    return transformCodeRegions(content, (slice, offset) => {
      if (!slice.includes('{') && !slice.includes('}'))
        return slice
      // Run closing-brace spacing first so `offset + matchIdx + 1` still points to the
      // exact original offset of `}` in `content`, letting us skip template interpolation `}`.
      let fixed = slice.replace(/([^ \t\r\n{$])\}/g, (m, before: string, matchIdx: number) => {
        if (templateCloseBraces.has(offset + matchIdx + 1))
          return m
        return `${before} }`
      })
      // Add space after { (not empty braces {}, not template ${, not multiline {\n)
      fixed = fixed.replace(/(?<!\$)\{([^ \t\r\n}])/g, '{ $1')
      return fixed
    }, lexed)
  },
}
