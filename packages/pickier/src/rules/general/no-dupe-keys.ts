import type { RuleModule } from '../../types'
import { maskSource } from '../../lexer'

const PROPERTY_RE = /^\s*(?:(['"])([^'"]+)\1|([$A-Z_][\w$]*))\s*:(?!:)/i
const NON_OBJECT_HEADER_RE = /\b(?:if|else|for|while|switch|try|catch|finally|function|class|interface|namespace|enum|do)\b|=>\s*\{/

export const noDupeKeysRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate keys in object literals',
    recommended: true,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskSource(text, { comments: true }).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      // Only start tracking on lines that open an object literal (`= {`, `({`, `: {`, `return {`, `, {`)
      if (!/(?:[=(:,[]|\breturn)\s*\{\s*$/.test(line) || NON_OBJECT_HEADER_RE.test(line))
        continue

      const seenKeys = new Map<string, number>()
      let braceDepth = 1

      for (let j = i + 1; j < lines.length && braceDepth > 0; j++) {
        const propLine = lines[j]
        // Only inspect direct properties of THIS object literal (depth === 1 before updating depth)
        if (braceDepth === 1) {
          const match = propLine.match(PROPERTY_RE)
          if (match) {
            const key = match[2] || match[3]
            if (key) {
              const previousLine = seenKeys.get(key)
              if (previousLine !== undefined) {
                issues.push({
                  filePath: ctx.filePath,
                  line: j + 1,
                  column: Math.max(1, propLine.search(/\S/) + 1),
                  ruleId: 'eslint/no-dupe-keys',
                  message: `Duplicate key '${key}'`,
                  severity: 'error',
                })
              }
              else {
                seenKeys.set(key, j)
              }
            }
          }
        }

        for (let k = 0; k < propLine.length; k++) {
          if (propLine[k] === '{') braceDepth++
          else if (propLine[k] === '}') braceDepth--
        }
        if (braceDepth <= 0)
          break
      }
    }

    return issues
  },
}
