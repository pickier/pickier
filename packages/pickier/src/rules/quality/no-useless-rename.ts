import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

export const noUselessRenameRule: RuleModule = {
  meta: {
    docs: 'Disallow renaming import, export, and destructured assignments to the same name',
    recommended: true,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Match import { foo as foo }
      const importPattern = /\bimport(?:\s+type)?\s*\{[^}]*\b(\w+)\s+as\s+\1\b[^}]*\}/g
      let match

      for (match = importPattern.exec(line); match !== null; match = importPattern.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: Math.max(1, match.index + 1),
          ruleId: 'eslint/no-useless-rename',
          message: `Renaming import '${match[1]}' to '${match[1]}' is redundant`,
          severity: 'error',
        })
      }

      // Match export { foo as foo }
      const exportPattern = /\bexport(?:\s+type)?\s*\{[^}]*\b(\w+)\s+as\s+\1\b[^}]*\}/g
      for (match = exportPattern.exec(line); match !== null; match = exportPattern.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: Math.max(1, match.index + 1),
          ruleId: 'eslint/no-useless-rename',
          message: `Renaming export '${match[1]}' to '${match[1]}' is redundant`,
          severity: 'error',
        })
      }

      // Match const/let/var { foo: foo } = obj
      const destructPattern = /\b(?:const|let|var)\s*\{[^}]*\b(\w+)\s*:\s*\1\b[^}]*\}\s*=/g
      for (match = destructPattern.exec(line); match !== null; match = destructPattern.exec(line)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: Math.max(1, match.index + 1),
          ruleId: 'eslint/no-useless-rename',
          message: `Renaming destructured property '${match[1]}' to '${match[1]}' is redundant`,
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    return transformCodeRegions(text, (slice) => {
      let fixed = slice
      // Only fix redundant `as` inside import/export specifier lists
      fixed = fixed.replace(/(\b(?:import|export)(?:\s+type)?\s*\{)([^}]*)(\})/g, (_m, open, inner: string, close) =>
        `${open}${inner.replace(/\b(\w+)\s+as\s+\1\b/g, '$1')}${close}`)
      // Only fix redundant `key: key` inside destructuring declarations (`const/let/var { ... } =`)
      fixed = fixed.replace(/(\b(?:const|let|var)\s*\{)([^}]*)(\}\s*=)/g, (_m, open, inner: string, close) =>
        `${open}${inner.replace(/\b(\w+)\s*:\s*\1\b/g, '$1')}${close}`)
      return fixed
    })
  },
}
