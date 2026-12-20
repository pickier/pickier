import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

function findUnnecessaryTrailingSemi(masked: string, raw: string, protectedEnd: boolean): number {
  if (protectedEnd)
    return -1
  const trimmed = masked.trimEnd()
  if (!trimmed.endsWith(';'))
    return -1
  // Skip case terminators (`;;`, `;&`, `;;&`) and control-flow headers
  if (/;;\s*$/.test(trimmed) || /;\s*&/.test(trimmed))
    return -1
  if (/\b(?:for|while|until)\b/.test(trimmed))
    return -1
  if (/;\s*(?:then|do|else|elif|fi|done|esac)\s*$/.test(trimmed))
    return -1
  const semiIdx = trimmed.length - 1
  // Skip escaped `\;` (e.g. `find . -exec rm {} \;`)
  if (semiIdx > 0 && raw[semiIdx - 1] === '\\')
    return -1
  return semiIdx
}

/**
 * Disallow unnecessary trailing semicolons on simple commands.
 * In shell, semicolons separate commands on the same line but are unnecessary at end of line.
 */
export const noTrailingSemicolonsRule: RuleModule = {
  meta: {
    docs: 'Disallow unnecessary trailing semicolons',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = shellSourceLines(content)

    for (let i = 0; i < lines.length; i++) {
      const { text, masked, heredoc, protectedEnd } = lines[i]
      if (heredoc)
        continue
      const col = findUnnecessaryTrailingSemi(masked, text, protectedEnd)
      if (col !== -1) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: col + 1,
          ruleId: 'shell/no-trailing-semicolons',
          message: 'Unnecessary trailing semicolon',
          severity: 'warning',
        })
      }
    }
    return issues
  },
  fix(content) {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = shellSourceLines(content)
    let changed = false
    const result = lines.map(({ text, masked, heredoc, protectedEnd }) => {
      if (heredoc)
        return text
      const col = findUnnecessaryTrailingSemi(masked, text, protectedEnd)
      if (col === -1)
        return text
      changed = true
      return `${text.slice(0, col)}${text.slice(col + 1)}`
    })
    return changed ? result.join(eol) : content
  },
}
