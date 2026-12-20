import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines } from './_fence-tracking'

/**
 * MD020 - No space inside hashes on closed atx style heading
 */
export const noMissingSpaceClosedAtxRule: RuleModule = {
  meta: {
    docs: 'Closed ATX style headings must have spaces inside the hashes',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)

    for (let i = 0; i < lines.length; i++) {
      // Skip `#` lines inside code blocks — not headings.
      if (codeLines.has(i))
        continue

      const line = lines[i]

      // Check for closed ATX heading (has # at both ends)
      const match = line.match(/^(#{1,6})\s+(.+?)(#{1,6})\s*$/)

      if (match) {
        const openHashes = match[1]
        const content = match[2]
        const closeHashes = match[3]

        // Only treat trailing `#` as a closing ATX sequence when its hash count matches
        // the opener (or >= 2 hashes) and doesn't end a language name like `C#` / `F#`.
        const looksLikeLangSharp = closeHashes.length === 1 && /(?:^|\s)[CF]$/.test(content)
        const isClosingSequence = !looksLikeLangSharp && (closeHashes.length === openHashes.length || closeHashes.length >= 2)

        // Check if there's no space before closing hashes
        if (isClosingSequence && !content.endsWith(' ')) {
          const column = openHashes.length + 1 + content.length
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column,
            ruleId: 'markdown/no-missing-space-closed-atx',
            message: 'No space inside hashes on closed atx style heading',
            severity: 'error',
          })
        }
      }

      // Also check if opening has no space (must not backtrack into opening `#` run)
      const noOpenSpace = line.match(/^(#{1,6})([^\s#].*?)(#{1,6})\s*$/)
      if (noOpenSpace) {
        const openHashes = noOpenSpace[1]
        const content = noOpenSpace[2]
        const closeHashes = noOpenSpace[3]
        const looksLikeLangSharp = closeHashes.length === 1 && /(?:^|\s)[CF]$/.test(content)
        const isClosingSequence = !looksLikeLangSharp && (closeHashes.length === openHashes.length || closeHashes.length >= 2)
        if (isClosingSequence) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: openHashes.length + 1,
            ruleId: 'markdown/no-missing-space-closed-atx',
            message: 'No space inside hashes on closed atx style heading',
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
}
