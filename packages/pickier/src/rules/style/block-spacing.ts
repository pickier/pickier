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

export const blockSpacingRule: RuleModule = {
  meta: {
    docs: 'Require spaces inside single-line blocks',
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

      // Find single-line blocks: { ... } on the same line
      // Look for { followed immediately by non-space content and } on same line
      for (let j = 0; j < line.length; j++) {
        if (line[j] !== '{')
          continue
        if (isInStringOrComment(line, j))
          continue
        // Skip template literal ${}
        if (j > 0 && line[j - 1] === '$')
          continue

        // Find matching }
        let depth = 1
        let closeIdx = -1
        for (let k = j + 1; k < line.length; k++) {
          if (line[k] === '{' && !isInStringOrComment(line, k))
            depth++
          if (line[k] === '}' && !isInStringOrComment(line, k)) {
            depth--
            if (depth === 0) {
              closeIdx = k
              break
            }
          }
        }

        if (closeIdx === -1)
          continue // Multi-line block, skip

        // It's a single-line block
        const inner = line.slice(j + 1, closeIdx)
        if (!inner.trim())
          continue // Empty block

        // Check space after {
        if (inner[0] !== ' ' && inner[0] !== '\t') {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: j + 2,
            ruleId: 'style/block-spacing',
            message: 'Missing space after \'{\'',
            severity: 'warning',
          })
        }

        // Check space before }
        if (inner[inner.length - 1] !== ' ' && inner[inner.length - 1] !== '\t') {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: closeIdx + 1,
            ruleId: 'style/block-spacing',
            message: 'Missing space before \'}\'',
            severity: 'warning',
          })
        }

        break // Only check the first block on this line
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('{') && !content.includes('}'))
      return content
    const lexed = lexSource(content)
    return transformCodeRegions(content, (slice) => {
      if (!slice.includes('{') || !slice.includes('}'))
        return slice
      // Fix single-line blocks in code regions only: {content} -> { content }
      let fixed = slice.replace(/(?<!\$)\{([^ \t\r\n}])([^\r\n}]*?)([^ \t\r\n}])\}/g, '{ $1$2$3 }')
      fixed = fixed.replace(/(?<!\$)\{([^ \t\r\n}])([^\r\n}]*?)[ \t]\}/g, '{ $1$2 }')
      fixed = fixed.replace(/(?<!\$)\{[ \t]([^\r\n}]*?)([^ \t\r\n}])\}/g, '{ $1$2 }')
      return fixed
    }, lexed)
  },
}
