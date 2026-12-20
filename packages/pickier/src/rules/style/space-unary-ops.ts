import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const WORD_OP_RE = /(?<!\.)\b(typeof|void|delete|new|throw|yield|await)([^\s;,):.\]])/g
const UNARY_PRECEDE_RE = /[=(<[{,;|&\?:+\-*/!~^%]$/

function isPrefixBang(source: string, idx: number): boolean {
  const before = source.slice(0, idx).trimEnd()
  if (!before)
    return true
  return UNARY_PRECEDE_RE.test(before) || /\b(?:return|case|throw|yield|await)$/.test(before)
}

export const spaceUnaryOpsRule: RuleModule = {
  meta: {
    docs: 'Require space after word unary operators, disallow space after symbol unary operators',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.trim())
        continue

      WORD_OP_RE.lastIndex = 0
      let match
      while ((match = WORD_OP_RE.exec(line)) !== null) {
        const op = match[1]
        if (op === 'new' && match[2] === '.')
          continue
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: match.index + op.length + 1,
          ruleId: 'style/space-unary-ops',
          message: `Missing space after '${op}'`,
          severity: 'warning',
        })
      }

      const bangSpaceRe = /![ \t]+([a-zA-Z_$({[])/g
      while ((match = bangSpaceRe.exec(line)) !== null) {
        if (isPrefixBang(line, match.index)) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: match.index + 2,
            ruleId: 'style/space-unary-ops',
            message: 'Unexpected space after \'!\'',
            severity: 'warning',
          })
        }
      }

      const tildeSpaceRe = /~[ \t]+([a-zA-Z_$({[])/g
      while ((match = tildeSpaceRe.exec(line)) !== null) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: match.index + 2,
          ruleId: 'style/space-unary-ops',
          message: 'Unexpected space after \'~\'',
          severity: 'warning',
        })
      }
    }

    return issues
  },
  fix(content: string): string {
    return transformCodeRegions(content, (slice) => {
      // Add space after word operators (preserving `map.delete(k)` and `new.target`)
      let fixed = slice.replace(WORD_OP_RE, (m, op: string, after: string) => {
        if (op === 'new' && after === '.')
          return m
        return `${op} ${after}`
      })
      // Only remove space after prefix unary `!` (never TS postfix non-null assertion `foo! as string`)
      fixed = fixed.replace(/![ \t]+([a-zA-Z_$({[])/g, (m, after: string, offset: number, str: string) => {
        if (!isPrefixBang(str, offset))
          return m
        return `!${after}`
      })
      fixed = fixed.replace(/~[ \t]+([a-zA-Z_$({[])/g, '~$1')
      return fixed
    })
  },
}
