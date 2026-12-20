import type { RuleModule } from '../../types'
import { maskSource } from '../../lexer'

export const noDuplicateImportsRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate module imports - all imports from the same module should be combined',
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskSource(text, { comments: true }).split(/\r?\n/)

    // Track imports separately for type-only vs value imports so Pickier's own
    // `import type` + value split does not conflict with this rule.
    const importMap = new Map<string, number[]>()

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim()
      if (!trimmed)
        continue

      // Match import statements: import ... from 'module'
      const importMatch = trimmed.match(/^import\s+(type\s+)?(?:\{[^}]*\}|[\w$]+(?:\s*,\s*\{[^}]*\})?|\*\s+as\s+[\w$]+)\s+from\s+(['"`])(.+?)\2/)

      if (importMatch) {
        const isType = Boolean(importMatch[1])
        const modulePath = importMatch[3]
        const key = `${isType ? 'import:type:' : 'import:value:'}${modulePath}`

        if (importMap.has(key)) {
          const previousLines = importMap.get(key)!
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: 1,
            ruleId: 'no-duplicate-imports',
            message: `'${modulePath}' imported multiple times (also imported on line${previousLines.length > 1 ? 's' : ''} ${previousLines.join(', ')})`,
            severity: 'error',
            help: `Combine all imports from '${modulePath}' into a single import statement`,
          })
          previousLines.push(i + 1)
        }
        else {
          importMap.set(key, [i + 1])
        }
      }

      // Also check for export ... from statements
      const exportMatch = trimmed.match(/^export\s+(type\s+)?(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?)\s+from\s+(['"`])(.+?)\2/)

      if (exportMatch) {
        const isType = Boolean(exportMatch[1])
        const modulePath = exportMatch[3]
        const key = `${isType ? 'export:type:' : 'export:value:'}${modulePath}`

        if (importMap.has(key)) {
          const previousLines = importMap.get(key)!
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: 1,
            ruleId: 'no-duplicate-imports',
            message: `'${modulePath}' re-exported multiple times (also exported on line${previousLines.length > 1 ? 's' : ''} ${previousLines.join(', ')})`,
            severity: 'error',
            help: `Combine all re-exports from '${modulePath}' into a single export statement`,
          })
          previousLines.push(i + 1)
        }
        else {
          importMap.set(key, [i + 1])
        }
      }
    }

    return issues
  },
}
