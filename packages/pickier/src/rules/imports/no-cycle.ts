import type { RuleModule } from '../../types'
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { maskSource } from '../../lexer'

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
const MAX_GRAPH_CACHE = 2000
const importGraphCache = new Map<string, { mtimeMs: number, imports: string[] }>()

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false
}

function resolveImportFile(baseDir: string, importPath: string): string | null {
  const base = resolve(baseDir, importPath)
  for (const ext of [...EXTENSIONS, '']) {
    if (isFile(base + ext))
      return base + ext
  }
  if (/\.(?:m|c)?js$/.test(importPath)) {
    const stem = base.replace(/\.(?:m|c)?js$/, '')
    for (const ext of ['.ts', '.tsx', '.mts', '.cts']) {
      if (isFile(stem + ext))
        return stem + ext
    }
  }
  for (const ext of EXTENSIONS) {
    const index = join(base, `index${ext}`)
    if (isFile(index))
      return index
  }
  return null
}

function extractImports(content: string, baseDir: string): string[] {
  const imports: string[] = []
  const cleaned = maskSource(content, { comments: true })
  const importRegex = /\bimport(?:\s{2,}|\s+\S.*?(?:[\n\r\u2028\u2029]\s*|[\t\v\f \xA0\u1680\u2000-\u200A\u202F\u205F\u3000\uFEFF]))from\s+['"]([^'"]+)['"]/g

  let match
  for (match = importRegex.exec(cleaned); match !== null; match = importRegex.exec(cleaned)) {
    const importPath = match[1]
    if (importPath.startsWith('.') || importPath.startsWith('/')) {
      const fullPath = resolveImportFile(baseDir, importPath)
      if (fullPath)
        imports.push(fullPath)
    }
  }
  return imports
}

function getCachedImports(filePath: string): string[] {
  const st = statSync(filePath, { throwIfNoEntry: false })
  if (!st || !st.isFile())
    return []
  const cached = importGraphCache.get(filePath)
  if (cached && cached.mtimeMs === st.mtimeMs)
    return cached.imports
  try {
    const content = readFileSync(filePath, 'utf8')
    const imports = extractImports(content, dirname(filePath))
    if (importGraphCache.size >= MAX_GRAPH_CACHE) {
      const firstKey = importGraphCache.keys().next().value
      if (firstKey !== undefined)
        importGraphCache.delete(firstKey)
    }
    importGraphCache.set(filePath, { mtimeMs: st.mtimeMs, imports })
    return imports
  }
  catch {
    return []
  }
}

export const noCycleRule: RuleModule = {
  meta: {
    docs: 'Ensure imports don\'t create circular dependencies',
    recommended: true,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const cleaned = maskSource(text, { comments: true })
    const lines = cleaned.split(/\r?\n/)
    const currentFile = resolve(ctx.filePath)
    const visited = new Set<string>()

    // Only report a cycle if walking from an imported file actually reaches back to `currentFile`.
    // Downstream cycles between unrelated modules (B <-> C when A -> B) should be blamed on B/C, not A.
    function reachesCurrentFile(filePath: string): boolean {
      if (filePath === currentFile)
        return true
      if (visited.has(filePath))
        return false
      visited.add(filePath)
      const imports = getCachedImports(filePath)
      for (const imp of imports) {
        if (reachesCurrentFile(imp))
          return true
      }
      return false
    }

    // Check all imports from current file
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      const importMatch = line.match(/\bimport(?:\s{2,}|\s+\S.*?(?:[\n\r\u2028\u2029]\s*|[\t\v\f \xA0\u1680\u2000-\u200A\u202F\u205F\u3000\uFEFF]))from\s+['"]([^'"]+)['"]/)
      if (importMatch) {
        const importPath = importMatch[1]

        // Only check relative imports
        if (importPath.startsWith('.') || importPath.startsWith('/')) {
          const resolvedPath = resolveImportFile(dirname(currentFile), importPath)
          if (resolvedPath) {
            visited.clear()
            if (reachesCurrentFile(resolvedPath)) {
              issues.push({
                filePath: ctx.filePath,
                line: i + 1,
                column: 1,
                ruleId: 'import/no-cycle',
                message: 'Dependency cycle detected',
                severity: 'error',
              })
            }
          }
        }
      }
    }

    return issues
  },
}
