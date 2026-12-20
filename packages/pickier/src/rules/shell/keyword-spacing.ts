import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

/**
 * Enforce proper spacing around shell keywords.
 * Flags: `if(`, `then;cmd`, missing space after ; in control flow, etc.
 */
export const keywordSpacingRule: RuleModule = {
  meta: {
    docs: 'Enforce spacing around shell keywords (if, then, do, else, fi, etc.)',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = shellSourceLines(content)

    for (let i = 0; i < lines.length; i++) {
      const { masked, heredoc } = lines[i]
      if (heredoc)
        continue

      // Semicolon followed by non-space (excluding `;;`, `;&`)
      const semiNoSpace = masked.match(/;(?![;&\s$])\S/)
      if (semiNoSpace) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: (semiNoSpace.index || 0) + 1,
          ruleId: 'shell/keyword-spacing',
          message: 'Missing space after semicolon',
          severity: 'warning',
        })
      }

      // Keyword crammed against closing delimiter like `]then` or `)do`
      // (never flag snake_case identifiers like `is_done=1` or `foo_do`)
      const keywordCrammed = masked.match(/[\])](then|do|else|elif|fi|done|esac)\b/)
      if (keywordCrammed) {
        const kw = keywordCrammed[1]
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: (keywordCrammed.index || 0) + 2,
          ruleId: 'shell/keyword-spacing',
          message: `Missing space before keyword '${kw}'`,
          severity: 'warning',
        })
      }
    }
    return issues
  },
}
