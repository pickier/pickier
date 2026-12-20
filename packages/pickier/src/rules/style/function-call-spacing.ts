import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

// Keywords (including TS contextual keywords) that can legitimately precede ` (`
const KEYWORDS = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'function', 'return',
  'typeof', 'void', 'delete', 'throw', 'new', 'await', 'class',
  'import', 'export', 'from', 'of', 'in', 'case', 'default',
  'yield', 'else', 'do', 'try', 'finally', 'with', 'async',
  'super', 'this', 'extends', 'implements', 'instanceof',
  'as', 'satisfies', 'is', 'keyof', 'infer', 'readonly', 'asserts',
])

const CALL_SPACE_RE = /([a-zA-Z_$][a-zA-Z0-9_$]*)[ \t]+\(/g

export const functionCallSpacingRule: RuleModule = {
  meta: {
    docs: 'Disallow spaces between function name and opening parenthesis in calls',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('('))
      return []
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.includes('('))
        continue

      let match
      CALL_SPACE_RE.lastIndex = 0
      while ((match = CALL_SPACE_RE.exec(line)) !== null) {
        const identifier = match[1]
        const idx = match.index
        if (KEYWORDS.has(identifier))
          continue

        const beforeIdent = line.slice(0, idx).trimEnd()
        if (beforeIdent.endsWith('function') || beforeIdent.endsWith('function*'))
          continue
        if (/\b(?:get|set)\s*$/.test(beforeIdent))
          continue

        const spaceStart = idx + identifier.length
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: spaceStart + 1,
          ruleId: 'style/function-call-spacing',
          message: 'Unexpected space between function name and parenthesis',
          severity: 'warning',
        })
      }
    }

    return issues
  },
  fix(content: string, _context: RuleContext): string {
    if (!content.includes('('))
      return content
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const rawLines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    let changed = false

    for (let i = 0; i < rawLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      if (!masked.includes('('))
        continue

      const matches: Array<{ index: number, fullMatch: string, identifier: string }> = []
      let match
      CALL_SPACE_RE.lastIndex = 0
      while ((match = CALL_SPACE_RE.exec(masked)) !== null) {
        const identifier = match[1]
        const idx = match.index
        if (KEYWORDS.has(identifier))
          continue

        const beforeIdent = masked.slice(0, idx).trimEnd()
        if (beforeIdent.endsWith('function') || beforeIdent.endsWith('function*'))
          continue
        if (/\b(?:get|set)\s*$/.test(beforeIdent))
          continue

        matches.push({ index: idx, fullMatch: match[0], identifier })
      }
      if (matches.length === 0)
        continue

      let fixed = rawLines[i]
      for (let j = matches.length - 1; j >= 0; j--) {
        const m = matches[j]
        const start = m.index
        const end = start + m.fullMatch.length
        fixed = `${fixed.slice(0, start)}${m.identifier}(${fixed.slice(end)}`
      }
      if (fixed !== rawLines[i]) {
        rawLines[i] = fixed
        changed = true
      }
    }

    return changed ? rawLines.join(eol) : content
  },
}
