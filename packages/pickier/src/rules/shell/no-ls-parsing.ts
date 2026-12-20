import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

/**
 * SC2012: Don't parse the output of ls.
 * ls output is not safe for parsing — filenames can contain newlines, spaces, and special chars.
 * Use globs, find, or stat instead.
 */
export const noLsParsingRule: RuleModule = {
  meta: {
    docs: 'Disallow parsing ls output — use globs or find instead',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = shellSourceLines(content)

    for (let i = 0; i < lines.length; i++) {
      const { masked, heredoc } = lines[i]
      if (heredoc)
        continue

      // Pattern 1: ls piped to something: `ls | while`, `ls -la | grep` (not `||` logical OR)
      const lsPipeMatch = masked.match(/\bls\b[^|]*\|(?!\|)/)
      if (lsPipeMatch) {
        const col = masked.indexOf('ls')
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: col + 1,
          ruleId: 'shell/no-ls-parsing',
          message: 'Don\'t parse ls output — filenames can contain special characters',
          severity: 'warning',
          help: 'Use globs (for f in *.txt), find (find . -name "*.txt"), or stat instead',
        })
        continue
      }

      // Pattern 2: command substitution with ls: `$(ls)`, `for f in $(ls)`
      const lsSubstMatch = lines[i].text.match(/\$\(\s*ls\b/)
      if (lsSubstMatch && !masked.trim().startsWith('#')) {
        const col = lsSubstMatch.index! + 1
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: col,
          ruleId: 'shell/no-ls-parsing',
          message: 'Don\'t use ls in command substitution — use globs instead',
          severity: 'warning',
          help: 'Replace $(ls *.txt) with glob patterns: for f in *.txt; do ...; done',
        })
        continue
      }

      // Pattern 3: backtick ls: `ls`
      const lsBacktickMatch = lines[i].text.match(/`\s*ls\b/)
      if (lsBacktickMatch && !masked.trim().startsWith('#')) {
        const col = lsBacktickMatch.index! + 1
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: col,
          ruleId: 'shell/no-ls-parsing',
          message: 'Don\'t use ls in command substitution — use globs instead',
          severity: 'warning',
          help: 'Replace `ls` with glob patterns',
        })
      }
    }
    return issues
  },
}
