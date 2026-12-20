import type { RuleModule } from '../../types'
import { statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { maskSource } from '../../lexer'

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json', '']

function isFile(p: string): boolean {
  return statSync(p, { throwIfNoEntry: false })?.isFile() ?? false
}

function canResolveRelative(currentDir: string, importPath: string): boolean {
  const base = resolve(currentDir, importPath)
  for (const ext of EXTENSIONS) {
    if (isFile(base + ext))
      return true
  }
  if (/\.(?:m|c)?js$/.test(importPath)) {
    const stem = base.replace(/\.(?:m|c)?js$/, '')
    for (const ext of ['.ts', '.tsx', '.mts', '.cts']) {
      if (isFile(stem + ext))
        return true
    }
  }
  for (const ext of EXTENSIONS) {
    if (ext && isFile(join(base, `index${ext}`)))
      return true
  }
  return false
}

export const noUnresolvedRule: RuleModule = {
  meta: {
    docs: 'Ensure imports point to a file/module that can be resolved',
    recommended: true,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskSource(text, { comments: true }).split(/\r?\n/)

    const currentDir = dirname(ctx.filePath)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Match import statements
      const importMatches = [
        ...line.matchAll(/\bimport(?:\s{2,}|\s+\S.*?(?:[\n\r\u2028\u2029]\s*|[\t\v\f \xA0\u1680\u2000-\u200A\u202F\u205F\u3000\uFEFF]))from\s+['"]([^'"]+)['"]/g),
        ...line.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
        ...line.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
      ]

      for (const match of importMatches) {
        const importPath = match[1]

        // Skip node built-ins and npm packages (don't start with . or /)
        if (!importPath.startsWith('.') && !importPath.startsWith('/')) {
          continue
        }

        if (!canResolveRelative(currentDir, importPath)) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: 1,
            ruleId: 'import/no-unresolved',
            message: `Unable to resolve path to module '${importPath}'`,
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
}
