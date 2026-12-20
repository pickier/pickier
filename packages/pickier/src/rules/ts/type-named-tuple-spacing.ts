import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const TUPLE_MEMBER_NO_SPACE_RE = /([a-zA-Z_$][a-zA-Z0-9_$?]*):(\S)/g

export const typeNamedTupleSpacingRule: RuleModule = {
  meta: {
    docs: 'Require space after colon in named tuple members',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('[') || !content.includes(':'))
      return []
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.includes('[') || !line.includes(':') || !isLikelyTypeContext(line))
        continue

      const bracketRegions = findBracketRegions(line)
      for (const region of bracketRegions) {
        TUPLE_MEMBER_NO_SPACE_RE.lastIndex = 0
        let match
        while ((match = TUPLE_MEMBER_NO_SPACE_RE.exec(region.text)) !== null) {
          const absIdx = region.start + match.index
          const colonIdx = absIdx + match[1].length
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: colonIdx + 2,
            ruleId: 'ts/type-named-tuple-spacing',
            message: 'Missing space after colon in named tuple member',
            severity: 'warning',
          })
        }
      }
    }

    return issues
  },
  fix(content: string, _context: RuleContext): string {
    if (!content.includes('[') || !content.includes(':'))
      return content
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const rawLines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    let changed = false

    for (let i = 0; i < rawLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      if (!masked.includes('[') || !masked.includes(':') || !isLikelyTypeContext(masked))
        continue

      const inserts: number[] = []
      for (const region of findBracketRegions(masked)) {
        TUPLE_MEMBER_NO_SPACE_RE.lastIndex = 0
        let match
        while ((match = TUPLE_MEMBER_NO_SPACE_RE.exec(region.text)) !== null) {
          inserts.push(region.start + match.index + match[1].length + 1)
        }
      }
      if (inserts.length === 0)
        continue
      let raw = rawLines[i]
      for (let k = inserts.length - 1; k >= 0; k--) {
        const pos = inserts[k]!
        raw = `${raw.slice(0, pos)} ${raw.slice(pos)}`
      }
      if (raw !== rawLines[i]) {
        rawLines[i] = raw
        changed = true
      }
    }

    return changed ? rawLines.join(eol) : content
  },
}

interface BracketRegion {
  start: number
  text: string
}

function findBracketRegions(line: string): BracketRegion[] {
  const regions: BracketRegion[] = []
  let depth = 0
  let start = -1

  for (let i = 0; i < line.length; i++) {
    if (line[i] === '[') {
      if (depth === 0)
        start = i
      depth++
    }
    else if (line[i] === ']') {
      depth--
      if (depth === 0 && start >= 0) {
        regions.push({
          start,
          text: line.slice(start, i + 1),
        })
        start = -1
      }
    }
  }

  return regions
}

function isLikelyTypeContext(line: string): boolean {
  const trimmed = line.trim()
  // Type declarations, type annotations, assertions, generics, extends/implements
  // (never plain runtime array literals like `const urls = ['https://example.com']`)
  return /\btype\s/.test(trimmed)
    || /:\s*\[/.test(trimmed)
    || /\bas\s/.test(trimmed)
    || /<[^>]*\[/.test(trimmed)
    || /\bextends\s/.test(trimmed)
    || /\bimplements\s/.test(trimmed)
}
