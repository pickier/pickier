import type { LintIssue, RuleModule } from '../../types'

/**
 * MD040 - Fenced code blocks should have a language specified
 */
export const fencedCodeLanguageRule: RuleModule = {
  meta: {
    docs: 'Fenced code blocks should have a language specified',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    let fenceChar: '`' | '~' | null = null
    let fenceLen = 0

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim()

      if (fenceChar === null) {
        const open = trimmed.match(/^(`{3,}|~{3,})(.*)$/)
        if (!open)
          continue
        const ch = open[1][0] as '`' | '~'
        const info = open[2]
        // CommonMark: backtick fence info strings cannot contain backticks
        if (ch === '`' && info.includes('`'))
          continue
        fenceChar = ch
        fenceLen = open[1].length
        if (info.trim().length === 0) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: 1,
            ruleId: 'markdown/fenced-code-language',
            message: 'Fenced code blocks should have a language specified',
            severity: 'error',
          })
        }
      }
      else {
        const close = trimmed.match(/^(`{3,}|~{3,})\s*$/)
        if (close && close[1][0] === fenceChar && close[1].length >= fenceLen) {
          fenceChar = null
          fenceLen = 0
        }
      }
    }

    return issues
  },
}
