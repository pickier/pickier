import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const PROTO_RE = /__proto__/g
// Do not rewrite assignment targets (`obj.__proto__ = p`), which would produce invalid `Object.getPrototypeOf(obj) = p`
const PROTO_FIX_RE = /(\w+)\.__proto__(?![ \t]*=(?!=))/g

export const noProtoRule: RuleModule = {
  meta: {
    docs: 'Disallow use of __proto__',
    recommended: true,
  },
  check: (text, ctx) => {
    if (!text.includes('__proto__'))
      return []

    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.includes('__proto__'))
        continue

      PROTO_RE.lastIndex = 0
      let match: RegExpExecArray | null
      for (match = PROTO_RE.exec(line); match !== null; match = PROTO_RE.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'eslint/no-proto',
          message: 'The \'__proto__\' property is deprecated',
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes('__proto__'))
      return text

    return transformCodeRegions(text, (slice) => {
      if (!slice.includes('__proto__'))
        return slice
      return slice.replace(PROTO_FIX_RE, 'Object.getPrototypeOf($1)')
    })
  },
}
