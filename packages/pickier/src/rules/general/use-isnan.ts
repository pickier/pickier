import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const NAN_COMPARE_RE = /\b([\w.[\]]+)\s*(===|!==|==|!=)\s*NaN\b|\bNaN\s*(===|!==|==|!=)\s*([\w.[\]]+)/g

export const useIsNaNRule: RuleModule = {
  meta: {
    docs: 'Require isNaN() when checking for NaN',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('NaN'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('NaN'))
        continue

      NAN_COMPARE_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = NAN_COMPARE_RE.exec(line); match !== null; match = NAN_COMPARE_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/use-isnan',
          message: 'Use isNaN() to compare with NaN',
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes('NaN'))
      return text

    return transformCodeRegions(text, (slice) => {
      if (!slice.includes('NaN'))
        return slice
      return slice.replace(NAN_COMPARE_RE, (_m, lhs: string | undefined, op1: string | undefined, op2: string | undefined, rhs: string | undefined) => {
        const expr = lhs ?? rhs ?? ''
        const op = op1 ?? op2 ?? ''
        return op.startsWith('!') ? `!isNaN(${expr})` : `isNaN(${expr})`
      })
    })
  },
}
