import type { RuleModule } from '../../types'
import { maskSource } from '../../lexer'

export const firstRule: RuleModule = {
  meta: {
    docs: 'Ensure all imports appear before other statements',
    recommended: false,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskSource(text, { comments: true }).split(/\r?\n/)

    let seenNonImport = false
    let inMultiLineImport = false
    let braceDepth = 0

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()

      // Skip empty lines and shebang
      if (!line || (i === 0 && line.startsWith('#!')))
        continue

      // Continue an open multi-line import statement
      if (inMultiLineImport) {
        if (/\bfrom\s*['"][^'"]+['"]/.test(line)) {
          inMultiLineImport = false
          braceDepth = 0
        }
        else {
          for (const ch of line) {
            if (ch === '{') braceDepth++
            else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1)
          }
          if (braceDepth === 0 && line.endsWith(';'))
            inMultiLineImport = false
        }
        continue
      }

      // Allow leading directive prologues ('use strict', 'use client', 'use server') before imports
      if (!seenNonImport && /^['"]use [a-z-]+['"];?$/.test(line))
        continue

      // Match static ES import declarations (not dynamic `import(...)` or `import.meta`)
      const isStaticImport = /^import(?:\s+type)?(?:\s+[{*$A-Z_]|(?:\s*['"]))/.test(line)
        || /^import\s*\{/.test(line)
        || /^import\s+\*\s+as\s+/.test(line)

      if (isStaticImport) {
        if (seenNonImport) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: 1,
            ruleId: 'import/first',
            message: 'Import statement must appear before other statements',
            severity: 'error',
          })
        }
        // Check if this import spans multiple lines (no `from '...'` and not side-effect `import '...'`)
        const isSingleLine = /\bfrom\s*['"][^'"]+['"]/.test(line) || /^import\s*['"][^'"]+['"]/.test(line)
        if (!isSingleLine) {
          inMultiLineImport = true
          braceDepth = 0
          for (const ch of line) {
            if (ch === '{') braceDepth++
            else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1)
          }
        }
        continue
      }

      seenNonImport = true
    }

    return issues
  },
}
