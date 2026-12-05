import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource } from '../../lexer'

function isInStringOrComment(line: string, index: number): boolean {
  const before = line.slice(0, index)
  if (before.includes('//'))
    return true
  const singles = (before.match(/'/g) || []).length
  const doubles = (before.match(/"/g) || []).length
  const backticks = (before.match(/`/g) || []).length
  return singles % 2 === 1 || doubles % 2 === 1 || backticks % 2 === 1
}

export const computedPropertySpacingRule: RuleModule = {
  meta: {
    docs: 'Disallow spaces inside computed property brackets [expr]',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('['))
      return []
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue

      // Find computed property access: obj[ expr ] or obj[expr ]
      for (let j = 0; j < line.length; j++) {
        if (line[j] !== '[')
          continue
        if (isInStringOrComment(line, j))
          continue

        // Must be preceded by identifier or ] or ) (property access)
        if (j === 0)
          continue
        const prev = line[j - 1]
        if (!/[a-zA-Z0-9_$)\]]/.test(prev))
          continue

        // Check space after [
        if (j + 1 < line.length && (line[j + 1] === ' ' || line[j + 1] === '\t')) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: j + 2,
            ruleId: 'style/computed-property-spacing',
            message: 'Unexpected space after \'[\'',
            severity: 'warning',
          })
        }

        // Find matching ]
        let depth = 1
        let closeIdx = j + 1
        while (closeIdx < line.length && depth > 0) {
          if (line[closeIdx] === '[')
            depth++
          if (line[closeIdx] === ']')
            depth--
          if (depth > 0)
            closeIdx++
        }

        if (depth === 0 && closeIdx > 0) {
          if (line[closeIdx - 1] === ' ' || line[closeIdx - 1] === '\t') {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: closeIdx,
              ruleId: 'style/computed-property-spacing',
              message: 'Unexpected space before \']\'',
              severity: 'warning',
            })
          }
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('['))
      return content

    const { regions } = lexSource(content)
    const isNonCode = (pos: number): boolean => {
      // Binary search sorted non-code regions
      let lo = 0
      let hi = regions.length - 1
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        const r = regions[mid]!
        if (pos < r.start)
          hi = mid - 1
        else if (pos >= r.end)
          lo = mid + 1
        else
          return true
      }
      return false
    }

    const removals: Array<[number, number]> = []
    for (let i = 1; i < content.length; i++) {
      if (content[i] !== '[' || isNonCode(i))
        continue
      const prev = content[i - 1]!
      if (!/[a-zA-Z0-9_$)\]]/.test(prev))
        continue

      // Find matching `]` on the same line, skipping non-code regions
      let depth = 1
      let closeIdx = i + 1
      while (closeIdx < content.length && depth > 0) {
        const ch = content[closeIdx]!
        if (ch === '\n' || ch === '\r')
          break
        if (!isNonCode(closeIdx)) {
          if (ch === '[')
            depth++
          else if (ch === ']')
            depth--
        }
        if (depth > 0)
          closeIdx++
      }
      if (depth !== 0)
        continue

      // Trim horizontal spaces right after `[`
      let afterOpen = i + 1
      while (afterOpen < closeIdx && (content[afterOpen] === ' ' || content[afterOpen] === '\t'))
        afterOpen++
      if (afterOpen > i + 1 && afterOpen < closeIdx)
        removals.push([i + 1, afterOpen])

      // Trim horizontal spaces right before `]`
      let beforeClose = closeIdx
      while (beforeClose > afterOpen && (content[beforeClose - 1] === ' ' || content[beforeClose - 1] === '\t'))
        beforeClose--
      if (beforeClose < closeIdx)
        removals.push([beforeClose, closeIdx])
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
