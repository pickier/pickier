import type { RuleModule } from '../../types'
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { maskSource } from '../../lexer'

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false
}

/**
 * The file a relative import resolves to, as Bun and Node look for it: the
 * path with a code extension or as written, TS ESM `.js` -> `.ts`/`.tsx`
 * mapping, then a directory's index file.
 * Null when there is none - a directory is never read as a file.
 */
function resolveImport(fromDir: string, importPath: string): string | null {
  const base = resolve(fromDir, importPath)
  for (const ext of [...EXTENSIONS, '']) {
    if (isFile(base + ext))
      return base + ext
  }
  // TypeScript ESM convention: `./foo.js` -> `./foo.ts` / `./foo.tsx`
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

export const namedRule: RuleModule = {
  meta: {
    docs: 'Ensure named imports correspond to a named export in the remote file',
    recommended: true,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskSource(text, { comments: true }).split(/\r?\n/)

    const currentDir = dirname(ctx.filePath)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Match named imports: import { foo, bar } from './module' or import type { Foo } from './module'
      const namedImportMatch = line.match(/\bimport(?:\s+type)?\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/)

      if (namedImportMatch) {
        const namedImports = namedImportMatch[1]
          .split(',')
          .map(s => s.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim())
          .filter(Boolean)
        const importPath = namedImportMatch[2]

        // Skip non-relative imports
        if (!importPath.startsWith('.') && !importPath.startsWith('/')) {
          continue
        }

        // Try to resolve and read the imported file
        const target = resolveImport(currentDir, importPath)
        let targetContent = ''
        if (target) {
          try {
            targetContent = readFileSync(target, 'utf8')
          }
          catch {
            // Unreadable: nothing to check against
          }
        }

        if (targetContent) {
          // If the target uses `export * from '...'`, we can't statically rule out a re-exported name
          if (/\bexport\s+\*\s+from\s+['"]/.test(targetContent))
            continue

          // Check if each named import is exported
          for (const importName of namedImports) {
            const esc = importName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            const exportDecl = new RegExp(`\\bexport\\s+(?:declare\\s+)?(?:abstract\\s+)?(?:async\\s+)?(?:const|let|var|function\\*?|class|interface|type|enum|namespace)\\s+(?<![$\\w])${esc}(?![$\\w])`)
            const exportReExport = new RegExp(`\\bexport\\s+(?:type\\s+)?\\{[^}]*(?<![$\\w])${esc}(?![$\\w])[^}]*\\}`)
            const exportDefault = importName === 'default' && /\bexport\s+default\b/.test(targetContent)

            const isExported = exportDefault || exportDecl.test(targetContent) || exportReExport.test(targetContent)

            if (!isExported) {
              issues.push({
                filePath: ctx.filePath,
                line: i + 1,
                column: 1,
                ruleId: 'import/named',
                message: `'${importName}' not found in '${importPath}'`,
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
