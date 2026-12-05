import type { RuleModule } from '../../types'

export const importDedupeRule: RuleModule = {
  meta: { docs: 'Disallow duplicate specifier names in a single import declaration' },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = text.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      // The pattern needs the word; most lines do not have it
      if (!line.includes('import'))
        continue
      const m = line.match(/^\s*import\s*\{([^}]*)\}\s*from\s*['"][^'"]+['"]/)
      if (!m)
        continue
      const inner = m[1]
      const names = inner.split(',').map(s => s.trim()).filter(Boolean).map(s => s.split(/\s+as\s+/i)[0].trim())
      const seen = new Set<string>()
      for (const n of names) {
        if (seen.has(n)) {
          issues.push({ filePath: ctx.filePath, line: i + 1, column: Math.max(1, line.indexOf(n) + 1), ruleId: 'pickier/import-dedupe', message: 'Expect no duplication in imports', severity: 'warning' })
          break
        }
        seen.add(n)
      }
    }

    return issues
  },

  fix: (text) => {
    const lines = text.split('\n')
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      if (!line.includes('import'))
        continue
      const m = line.match(/^([ \t]*import(?:\s+type)?\s*\{)([^}]*)(\}\s*from\s*['"][^'"]+['"].*)$/)
      if (!m)
        continue
      const items = m[2]!.split(',').map(s => s.trim()).filter(Boolean)
      if (items.length <= 1)
        continue
      const seen = new Set<string>()
      const deduped: string[] = []
      for (const item of items) {
        const key = item.replace(/^type\s+/, '').split(/\s+as\s+/i)[0]!.trim()
        if (seen.has(key)) {
          changed = true
          continue
        }
        seen.add(key)
        deduped.push(item)
      }
      if (deduped.length < items.length) {
        lines[i] = `${m[1]} ${deduped.join(', ')} ${m[3]}`
      }
    }

    return changed ? lines.join('\n') : text
  },
}
