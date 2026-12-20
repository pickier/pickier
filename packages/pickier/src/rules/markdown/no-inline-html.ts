import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines } from './_fence-tracking'

/**
 * MD033 - Inline HTML
 */
export const noInlineHtmlRule: RuleModule = {
  meta: {
    docs: 'Inline HTML should not be used',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)

    const options = (ctx.options as { allowed_elements?: string[] }) || {}
    const allowedElements = options.allowed_elements || []

    for (let i = 0; i < lines.length; i++) {
      if (codeLines.has(i))
        continue
      const line = lines[i]

      // Strip inline code spans (handle multi-backtick spans like `` `code` ``)
      let stripped = line
      stripped = stripped.replace(/``[^`]+``/g, m => ' '.repeat(m.length))
      stripped = stripped.replace(/`[^`]+`/g, m => ' '.repeat(m.length))

      // Simple HTML tag detection
      const matches = stripped.matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi)

      for (const match of matches) {
        const tagName = match[1].toLowerCase()
        const idx = match.index!

        // Skip URL and email autolinks like <https://...>, <mailto:...>, <user@example.com>
        const afterTag = stripped.slice(idx + 1 + tagName.length)
        if (afterTag.startsWith('://') || (tagName === 'mailto' && afterTag.startsWith(':')))
          continue
        if (/^<[^@\s<>]+@[^@\s<>]+>$/.test(match[0]))
          continue

        // Skip generic type syntax directly attached to an identifier (e.g. `Array<string>`, `Promise<void>`)
        if (!match[0].startsWith('</') && idx > 0 && /[\w$]/.test(stripped[idx - 1]))
          continue

        if (!allowedElements.includes(tagName)) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: idx + 1,
            ruleId: 'markdown/no-inline-html',
            message: `Inline HTML element '<${tagName}>' should not be used`,
            severity: 'warning',
          })
        }
      }
    }

    return issues
  },
}
