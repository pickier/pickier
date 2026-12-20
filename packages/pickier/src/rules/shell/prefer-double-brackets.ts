import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

/**
 * SC2292: Prefer [[ ]] over [ ] for tests in bash/zsh.
 * [[ ]] is safer: no word splitting, no pathname expansion, supports && || and regex.
 */
export const preferDoubleBracketsRule: RuleModule = {
  meta: {
    docs: 'Prefer [[ ]] over [ ] for test expressions in bash/zsh',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []

    const firstLine = content.split(/\r?\n/)[0] || ''
    const isBashOrZsh = /bash|zsh/.test(firstLine)
    const isPosix = /^#!.*\bsh\b/.test(firstLine) && !isBashOrZsh
    if (isPosix || !isBashOrZsh)
      return issues

    const lines = shellSourceLines(content)
    for (let i = 0; i < lines.length; i++) {
      const { masked, heredoc } = lines[i]
      if (heredoc)
        continue

      const testMatch = masked.match(/(?:^|\s|;)\[\s(?!\[)/)
      if (testMatch) {
        if (/(?<!\])\](?!\])/.test(masked)) {
          const col = masked.indexOf('[')
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: col + 1,
            ruleId: 'shell/prefer-double-brackets',
            message: 'Use [[ ]] instead of [ ] for test expressions in bash/zsh',
            severity: 'warning',
            help: '[[ ]] prevents word splitting and supports && || regex; [ ] is only needed for POSIX sh',
          })
        }
      }
    }
    return issues
  },
  fix(content) {
    const firstLine = content.split(/\r?\n/)[0] || ''
    const isBashOrZsh = /bash|zsh/.test(firstLine)
    if (!isBashOrZsh)
      return content

    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = shellSourceLines(content)
    let changed = false

    const result = lines.map(({ text, masked, heredoc }) => {
      if (heredoc)
        return text
      // Find `[ ... ]` spans on the masked line (outside strings, comments, heredocs)
      const re = /(?:^|(?<=\s|;))\[(\s(?!\[).*?(?<!\]))\](?!\])/g
      const edits: Array<{ open: number, close: number }> = []
      let m: RegExpExecArray | null
      while ((m = re.exec(masked)) !== null) {
        const inner = m[1]
        // `-a` and `-o` binary operators are invalid inside bash `[[ ... ]]`
        if (/\s-(?:a|o)\s/.test(inner))
          continue
        edits.push({ open: m.index, close: m.index + m[0].length - 1 })
      }
      if (edits.length === 0)
        return text
      let fixed = text
      for (let k = edits.length - 1; k >= 0; k--) {
        const { open, close } = edits[k]!
        fixed = `${fixed.slice(0, open)}[[${fixed.slice(open + 1, close)}]]${fixed.slice(close + 1)}`
      }
      changed = true
      return fixed
    })
    return changed ? result.join(eol) : content
  },
}
