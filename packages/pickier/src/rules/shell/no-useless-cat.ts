import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

/**
 * SC2002: Useless use of cat. Instead of `cat file | cmd`, use `cmd < file` or `cmd file`.
 * Avoids spawning an unnecessary process.
 */
export const noUselessCatRule: RuleModule = {
  meta: {
    docs: 'Detect useless use of cat (UUOC)',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = shellSourceLines(content)

    for (let i = 0; i < lines.length; i++) {
      const { text, masked, heredoc } = lines[i]
      if (heredoc)
        continue

      // Pattern: cat <single-file> | command (must be single pipe `|`, never logical OR `||`)
      if (!/\bcat\b[^|]*\|(?!\|)/.test(masked))
        continue
      const catPipeMatch = text.match(/\bcat\s+(["']?[\w./~${}*?-]+["']?)\s*\|(?!\|)/)
      if (catPipeMatch) {
        const col = masked.indexOf('cat')
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: col + 1,
          ruleId: 'shell/no-useless-cat',
          message: `Useless use of cat — pipe the file directly instead of \`cat ${catPipeMatch[1]} | ...\``,
          severity: 'warning',
          help: `Use \`cmd < ${catPipeMatch[1]}\` or pass the file as an argument to the command`,
        })
      }
    }
    return issues
  },
}
