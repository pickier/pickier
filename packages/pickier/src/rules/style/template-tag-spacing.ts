import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource, maskNonCode } from '../../lexer'

const NON_TAG_KEYWORDS = new Set([
  'return', 'case', 'typeof', 'void', 'delete', 'throw', 'new',
  'in', 'of', 'await', 'yield', 'export', 'default', 'extends',
  'else', 'instanceof', 'as', 'satisfies', 'is', 'infer', 'keyof', 'readonly', 'asserts',
])

function findTagSpaces(content: string): Array<{ spaceStart: number, backtickPos: number }> {
  if (!content.includes('`'))
    return []
  const lexed = lexSource(content)
  const masked = maskNonCode(content)
  const hits: Array<{ spaceStart: number, backtickPos: number }> = []

  for (const r of lexed.regions) {
    if (r.kind !== 'template')
      continue
    const backtickPos = r.start - 1
    if (backtickPos <= 0)
      continue
    // Must have horizontal whitespace immediately before the opening backtick
    let wsStart = backtickPos
    while (wsStart > 0 && (masked[wsStart - 1] === ' ' || masked[wsStart - 1] === '\t'))
      wsStart--
    if (wsStart === backtickPos)
      continue
    // Check for identifier directly preceding that whitespace
    let idStart = wsStart
    while (idStart > 0 && /[A-Za-z0-9_$]/.test(masked[idStart - 1]))
      idStart--
    if (idStart === wsStart || !/[A-Za-z_$]/.test(masked[idStart]))
      continue
    const ident = masked.slice(idStart, wsStart)
    if (NON_TAG_KEYWORDS.has(ident))
      continue
    hits.push({ spaceStart: wsStart, backtickPos })
  }
  return hits
}

export const templateTagSpacingRule: RuleModule = {
  meta: {
    docs: 'Disallow space between tag function and template literal',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const hits = findTagSpaces(content)
    if (hits.length === 0)
      return []
    const lineStarts: number[] = [0]
    for (let p = 0; p < content.length; p++) {
      if (content.charCodeAt(p) === 10)
        lineStarts.push(p + 1)
    }
    const lineColAt = (offset: number): { line: number, col: number } => {
      let lo = 0
      let hi = lineStarts.length - 1
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (lineStarts[mid] <= offset) lo = mid
        else hi = mid - 1
      }
      return { line: lo + 1, col: offset - lineStarts[lo] + 1 }
    }
    return hits.map(({ spaceStart }) => {
      const { line, col } = lineColAt(spaceStart)
      return {
        filePath: context.filePath,
        line,
        column: col,
        ruleId: 'style/template-tag-spacing',
        message: 'Unexpected space between tag function and template literal',
        severity: 'warning' as const,
      }
    })
  },
  fix(content: string, _context: RuleContext): string {
    const hits = findTagSpaces(content)
    if (hits.length === 0)
      return content
    let out = content
    for (let i = hits.length - 1; i >= 0; i--) {
      const { spaceStart, backtickPos } = hits[i]!
      out = out.slice(0, spaceStart) + out.slice(backtickPos)
    }
    return out
  },
}
