import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const BOOLEAN_CONTEXT_PATTERNS = [
  /\bif\s*\(\s*(?:Boolean\s*\(|!!)/g,
  /\bwhile\s*\(\s*(?:Boolean\s*\(|!!)/g,
  /!\s*Boolean\s*\(/g,
]

export const noExtraBooleanCastRule: RuleModule = {
  meta: {
    docs: 'Disallow unnecessary boolean casts',
    recommended: true,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      for (const pattern of BOOLEAN_CONTEXT_PATTERNS) {
        pattern.lastIndex = 0
        let match
        for (match = pattern.exec(line); match !== null; match = pattern.exec(line)) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: Math.max(1, match.index + 1),
            ruleId: 'eslint/no-extra-boolean-cast',
            message: 'Redundant Boolean call or double negation',
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
  fix: (text) => {
    return transformCodeRegions(text, (slice) => {
      let fixed = slice

      // Remove Boolean() casts in if/while conditions
      fixed = fixed.replace(/\b(if|while)\s*\(\s*Boolean\s*\(([^()]+)\)\s*\)/g, '$1 ($2)')

      // Remove redundant `!!` inside if/while conditions (never outside boolean contexts)
      fixed = fixed.replace(/\b(if|while)\s*\(\s*!!\s*([\w$.]+)\s*\)/g, '$1 ($2)')

      // Remove ! before Boolean() — parenthesize compound expressions to preserve precedence
      fixed = fixed.replace(/!\s*Boolean\s*\(([^()]+)\)/g, (_m, expr: string) => {
        const trimmed = expr.trim()
        return /^[\w$.[\]]+$/.test(trimmed) ? `!${trimmed}` : `!(${trimmed})`
      })

      return fixed
    })
  },
}
