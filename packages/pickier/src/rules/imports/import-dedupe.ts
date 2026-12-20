import type { RuleModule } from '../../types'

function parseImportSpecifier(spec: string): { isType: boolean, localName: string } {
  const isType = /^type\s+/.test(spec)
  const stripped = isType ? spec.replace(/^type\s+/, '').trim() : spec.trim()
  const asParts = stripped.split(/\s+as\s+/i)
  const localName = (asParts.length > 1 ? asParts[asParts.length - 1] : asParts[0])!.trim()
  return { isType, localName }
}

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
      const m = line.match(/^\s*import(?:\s+type)?\s*\{([^}]*)\}\s*from\s*['"][^'"]+['"]/)
      if (!m)
        continue
      const inner = m[1]
      const items = inner.split(',').map(s => s.trim()).filter(Boolean)
      const seen = new Set<string>()
      for (const item of items) {
        const { localName } = parseImportSpecifier(item)
        if (!localName)
          continue
        if (seen.has(localName)) {
          issues.push({ filePath: ctx.filePath, line: i + 1, column: Math.max(1, line.indexOf(localName) + 1), ruleId: 'pickier/import-dedupe', message: 'Expect no duplication in imports', severity: 'warning' })
          break
        }
        seen.add(localName)
      }
    }

    return issues
  },

  fix: (text) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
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
      const seenIdx = new Map<string, { idx: number, isType: boolean }>()
      const deduped: string[] = []
      for (const item of items) {
        const { isType, localName } = parseImportSpecifier(item)
        if (!localName)
          continue
        const prev = seenIdx.get(localName)
        if (prev) {
          changed = true
          // If the earlier entry was `type Foo` and the duplicate is value `Foo`,
          // upgrade the kept entry to the value import so runtime usage doesn't break.
          if (prev.isType && !isType) {
            deduped[prev.idx] = item
            prev.isType = false
          }
          continue
        }
        seenIdx.set(localName, { idx: deduped.length, isType })
        deduped.push(item)
      }
      if (changed) {
        lines[i] = `${m[1]} ${deduped.join(', ')} ${m[3]}`
      }
    }

    return changed ? lines.join(eol) : text
  },
}
