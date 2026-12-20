import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines } from './_fence-tracking'

/**
 * markdownlint's default for MD026. A question mark is not on it: FAQ-style
 * headings end in one, and taking it off changes what they say.
 */
const DEFAULT_PUNCTUATION = '.,;:!。，；：！'
const HTML_ENTITY_END_RE = /&(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]+);$/

function isSetextHeadingCandidate(line: string): boolean {
  const t = line.trim()
  if (!t)
    return false
  if (/^(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|\|)/.test(t))
    return false
  return true
}

/**
 * MD026 - Trailing punctuation in heading
 */
export const noTrailingPunctuationRule: RuleModule = {
  meta: {
    docs: 'Headings should not end with punctuation',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)

    // Default punctuation to check
    const options = (ctx.options as { punctuation?: string }) || {}
    const punctuation = options.punctuation || DEFAULT_PUNCTUATION

    for (let i = 0; i < lines.length; i++) {
      if (codeLines.has(i))
        continue
      const line = lines[i]

      // Check for ATX style headings
      const atxMatch = line.match(/^#{1,6}\s+(.+?)(?:\s*#+\s*)?$/)
      if (atxMatch) {
        const content = atxMatch[1].trim()
        const lastChar = content[content.length - 1]

        if (lastChar && punctuation.includes(lastChar) && !(lastChar === ';' && HTML_ENTITY_END_RE.test(content))) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: line.indexOf(content) + content.length,
            ruleId: 'markdown/no-trailing-punctuation',
            message: `Trailing punctuation in heading: '${lastChar}'`,
            severity: 'error',
          })
        }
        continue
      }

      // Check for Setext style headings (only valid Setext candidates, never blockquotes/lists/tables/HRs)
      const nextLine = i + 1 < lines.length ? lines[i + 1] : ''
      if (!codeLines.has(i + 1) && /^(?:=+|-+)\s*$/.test(nextLine) && isSetextHeadingCandidate(line)) {
        // A paragraph ending with `.` directly above `---` is commonly an HR without a blank line;
        // only treat `===` or non-sentence-period lines as Setext headings when followed by `---`.
        const content = line.trim()
        const lastChar = content[content.length - 1]
        if (nextLine.trim().startsWith('-') && lastChar === '.')
          continue

        if (lastChar && punctuation.includes(lastChar) && !(lastChar === ';' && HTML_ENTITY_END_RE.test(content))) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: line.indexOf(content) + content.length,
            ruleId: 'markdown/no-trailing-punctuation',
            message: `Trailing punctuation in heading: '${lastChar}'`,
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
  fix: (text, ctx) => {
    const options = (ctx.options as { punctuation?: string }) || {}
    const punctuation = options.punctuation || DEFAULT_PUNCTUATION
    // Escape `-` as well so character class ranges never throw SyntaxError
    const punctRegex = new RegExp(`[${punctuation.replace(/[-.*+?^${}()|[\]\\]/g, '\\$&')}]+$`)

    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)
    const fixedLines = lines.map((line, i) => {
      if (codeLines.has(i))
        return line

      // Check for ATX style headings
      const atxMatch = line.match(/^(#{1,6}\s+)(.+?)(\s*#+\s*)?$/)
      if (atxMatch) {
        const prefix = atxMatch[1]
        const content = atxMatch[2]
        const suffix = atxMatch[3] || ''
        if (HTML_ENTITY_END_RE.test(content.trim()))
          return line
        const fixedContent = content.replace(punctRegex, '')
        return `${prefix}${fixedContent}${suffix}`
      }

      // Check for Setext style headings
      const nextLine = i + 1 < lines.length ? lines[i + 1] : ''
      if (!codeLines.has(i + 1) && /^(?:=+|-+)\s*$/.test(nextLine) && isSetextHeadingCandidate(line)) {
        const trimmed = line.trim()
        if (HTML_ENTITY_END_RE.test(trimmed))
          return line
        if (nextLine.trim().startsWith('-') && trimmed.endsWith('.'))
          return line
        return line.replace(punctRegex, '')
      }

      return line
    })
    return fixedLines.join(eol)
  },
}
