import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines, maskInlineCode } from './_fence-tracking'

/**
 * MD039 - Spaces inside link text
 */
export const noSpaceInLinksRule: RuleModule = {
  meta: {
    docs: 'Link text should not have leading or trailing spaces',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    if (!text.includes(']('))
      return issues
    const lines = text.split(/\r?\n/)
    const inCode = getCodeBlockLines(lines)

    for (let i = 0; i < lines.length; i++) {
      if (inCode.has(i))
        continue
      // Mask inline code spans with a non-whitespace placeholder so links
      // inside backticks (`[ x ](url)`) are ignored while code-labeled links
      // ([`foo`](url)) are not mistaken for whitespace-only link text.
      const line = maskInlineCode(lines[i]!, 'x')
      if (!line.includes(']('))
        continue

      /*
       * Link text is everything between the brackets that is not a bracket.
       *
       * `[^\][]` rather than `.` matters more than it looks. With `.` the text
       * could run past its own closing bracket and pair with a *different*
       * link later in the line - so `- [ ] some prose ([phase 13](./x.md))`
       * matched from the task-list checkbox all the way to the real link's
       * `](url)`, read the whole line as link text beginning with a space, and
       * reported an error on ordinary markdown. Every task list item followed
       * by a link on the same line was a false positive.
       */
      const matches = line.matchAll(/\[([^\][]*)\]\([^)]*\)/g)

      for (const match of matches) {
        const linkText = match[1]

        // Leading or trailing whitespace of any kind, which is what MD039 is
        // about - a space *within* the text is ordinary prose.
        if (/^\s/.test(linkText) || /\s$/.test(linkText)) {
          const column = match.index! + 1
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column,
            ruleId: 'markdown/no-space-in-links',
            message: 'Spaces inside link text',
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes(']('))
      return text
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    const inCode = getCodeBlockLines(lines)
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      if (inCode.has(i))
        continue
      const raw = lines[i]!
      const masked = maskInlineCode(raw, 'x')
      if (!masked.includes(']('))
        continue
      const edits: Array<{ start: number, end: number, replacement: string }> = []
      for (const match of masked.matchAll(/\[([^\][]*)\]\([^)]*\)/g)) {
        const maskedLabel = match[1]!
        if (!/^\s|\s$/.test(maskedLabel))
          continue
        const labelStart = match.index! + 1
        const labelEnd = labelStart + maskedLabel.length
        const rawLabel = raw.slice(labelStart, labelEnd)
        const trimmed = rawLabel.trim()
        if (trimmed.length === 0 || trimmed === rawLabel)
          continue
        edits.push({ start: labelStart, end: labelEnd, replacement: trimmed })
      }
      if (edits.length > 0) {
        let fixed = raw
        for (let k = edits.length - 1; k >= 0; k--) {
          const e = edits[k]!
          fixed = fixed.slice(0, e.start) + e.replacement + fixed.slice(e.end)
        }
        lines[i] = fixed
        changed = true
      }
    }

    return changed ? lines.join(eol) : text
  },
}
