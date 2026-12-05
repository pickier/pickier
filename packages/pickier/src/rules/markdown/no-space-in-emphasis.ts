import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines, maskInlineCode } from './_fence-tracking'

/**
 * The `**` and `__` emphasis spans of a line, as [opening, closing] marker
 * offsets, with code spans left out.
 *
 * Markers pair in the order they appear, as markdownlint's MD037 reads them:
 * the first `**` opens, the second closes, the third opens again. Matching
 * each span with a pattern instead let the closing marker of one span and the
 * opening marker of the next read as a span of their own whenever the first
 * closed after punctuation: in `**M (recommended)** | ... | **$119**` the text
 * between `)**` and `**$` was flagged as emphasis with spaces inside.
 *
 * Only runs of exactly two characters count (a `***` run is ambiguous without
 * a full parser), an escaped marker is text, and `__` between two word
 * characters is part of a name (`snake__case`), not emphasis.
 */
export function emphasisSpans(line: string): Array<[number, number]> {
  const masked = maskInlineCode(line)
  const spans: Array<[number, number]> = []
  for (const char of ['*', '_']) {
    const open: number[] = []
    const run = char === '*' ? /\*+/g : /_+/g
    for (const match of masked.matchAll(run)) {
      const at = match.index!
      if (match[0].length !== 2 || line[at - 1] === '\\')
        continue
      if (char === '_' && /\w/.test(masked[at - 1] ?? '') && /\w/.test(masked[at + 2] ?? ''))
        continue
      open.push(at)
    }
    for (let i = 0; i + 1 < open.length; i += 2)
      spans.push([open[i]!, open[i + 1]!])
  }
  return spans.sort((a, b) => a[0] - b[0])
}

/** Spans whose text starts or ends with whitespace (and has some text). */
function spacedSpans(line: string): Array<[number, number]> {
  return emphasisSpans(line).filter(([from, to]) => {
    const inner = line.slice(from + 2, to)
    return inner.trim() !== '' && /^\s|\s$/.test(inner)
  })
}

/**
 * MD037 - Spaces inside emphasis markers
 */
export const noSpaceInEmphasisRule: RuleModule = {
  meta: {
    docs: 'Emphasis markers should not have spaces inside them',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    if (!text.includes('**') && !text.includes('__'))
      return issues
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Skip fenced/indented code — emphasis markers there are content
      if (codeLines.has(i))
        continue
      if (!line.includes('**') && !line.includes('__'))
        continue

      for (const [from] of spacedSpans(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: from + 1,
          ruleId: 'markdown/no-space-in-emphasis',
          message: 'Spaces inside emphasis markers',
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)
    const result: string[] = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (codeLines.has(i)) {
        result.push(line)
        continue
      }

      // Trim inside each spaced span, last first so earlier offsets hold.
      let fixed = line
      for (const [from, to] of spacedSpans(line).reverse())
        fixed = `${fixed.slice(0, from + 2)}${fixed.slice(from + 2, to).trim()}${fixed.slice(to)}`
      result.push(fixed)
    }

    return result.join('\n')
  },
}
