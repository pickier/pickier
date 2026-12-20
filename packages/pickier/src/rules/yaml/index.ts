import type { LintIssue, RuleModule } from '../../types'

let _lastYamlContent: string | null = null
let _lastYamlBlockLines: Set<number> | null = null

/**
 * Compute line indices (0-based) that belong to YAML block scalar bodies (`|`, `>`, `|-`, `|2-`, etc.).
 * Uses a 1-entry cache keyed by exact content string.
 */
function blockScalarLinesForContent(content: string): Set<number> {
  if (_lastYamlContent === content && _lastYamlBlockLines !== null)
    return _lastYamlBlockLines

  const lines = content.split('\n')
  const skip = new Set<number>()
  let blockIndent = -1

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]!
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    const trimmed = line.trim()
    const indent = line.length - line.trimStart().length

    if (blockIndent !== -1) {
      if (trimmed === '' || indent > blockIndent) {
        skip.add(i)
        continue
      }
      blockIndent = -1
    }

    if (trimmed === '' || trimmed.startsWith('#'))
      continue

    // Match block scalar header: `key: |`, `key: |2-`, `- |`, `- key: |`, etc.
    const blockHeaderRe = /(?:^-\s*|:\s*)[|>](?:[+-]\d*|\d+[+-]?)?\s*(?:#.*)?$/
    if (blockHeaderRe.test(trimmed)) {
      // For `- key: |`, the mapping key starts after `- `, so sibling keys at `indent + 2` exit the block
      const seqMappingMatch = /^(-\s+)[^:\s#][^:#]*:\s*[|>]/.exec(trimmed)
      blockIndent = seqMappingMatch ? indent + seqMappingMatch[1]!.length : indent
    }
  }

  _lastYamlContent = content
  _lastYamlBlockLines = skip
  return skip
}

// ---------------------------------------------------------------------------
// yaml/valid-yaml
// ---------------------------------------------------------------------------

export const validYamlRule: RuleModule = {
  meta: {
    docs: 'Validate YAML syntax using Bun\'s built-in YAML parser.',
    recommended: true,
  },

  check: (content, ctx) => {
    if (!content.trim())
      return []
    // Guard for non-Bun runtimes (e.g. Node.js / VS Code extension host)
    if (typeof Bun === 'undefined' || !Bun.YAML || typeof Bun.YAML.parse !== 'function')
      return []
    // Ignore Helm/Go template YAML files containing `{{ ... }}` directives (not preceded by `$`)
    if (/(?<!\$)\{\{[- ]/.test(content))
      return []
    // Mask GitHub Actions expressions so real YAML syntax errors in workflows are still caught
    const sanitized = content.includes(`$${'{{'}`)
      ? content.replace(/\$\{\{[\s\S]*?\}\}/g, '__gha_expr__')
      : content
    try {
      Bun.YAML.parse(sanitized)
      return []
    }
    catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const lineMatch = msg.match(/line\s+(\d+)/i)
      const line = lineMatch ? Math.max(1, Number(lineMatch[1])) : 1
      return [{
        filePath: ctx.filePath,
        line,
        column: 1,
        ruleId: 'yaml/valid-yaml',
        message: `Invalid YAML: ${msg}`,
        severity: 'error',
        help: 'Fix the YAML syntax error (check indentation, colons, and quoting).',
      }]
    }
  },
}

// ---------------------------------------------------------------------------
// yaml/no-duplicate-keys
// ---------------------------------------------------------------------------

const YAML_KEY_RE = /^([ \t]*)(?:-\s+)?(?:"([^"]+)"|'([^']+)'|([^:\s#][^:#]*?))\s*:(?:\s|$)/

export const yamlNoDuplicateKeysRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate mapping keys at the same scope in YAML files.',
    recommended: true,
  },

  check: (content, ctx) => {
    const lines = content.split('\n')
    const inBlock = blockScalarLinesForContent(content)
    const issues: LintIssue[] = []
    // Stack of `{ indent, keys }` representing active YAML mapping scopes
    const scopes: Array<{ indent: number, keys: Map<string, number> }> = []

    for (let i = 0; i < lines.length; i++) {
      if (inBlock.has(i))
        continue
      const rawLine = lines[i]!
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#'))
        continue

      // Document boundary resets all scopes
      if (trimmed === '---' || trimmed === '...') {
        scopes.length = 0
        continue
      }

      const rawIndent = line.length - line.trimStart().length
      const isSeqItem = /^-\s+/.test(trimmed) || trimmed === '-'

      // Pop any scopes deeper than the current indentation
      while (scopes.length > 0 && scopes[scopes.length - 1]!.indent > rawIndent)
        scopes.pop()

      if (isSeqItem) {
        // Starting a new sequence element starts a fresh mapping scope at the item's key column
        while (scopes.length > 0 && scopes[scopes.length - 1]!.indent >= rawIndent)
          scopes.pop()
      }

      const m = YAML_KEY_RE.exec(line)
      if (!m)
        continue

      const keyIndent = isSeqItem ? rawIndent + 2 : rawIndent
      const key = (m[2] ?? m[3] ?? m[4] ?? '').trim()
      if (!key)
        continue

      let scope = scopes[scopes.length - 1]
      if (!scope || scope.indent < keyIndent) {
        scope = { indent: keyIndent, keys: new Map() }
        scopes.push(scope)
      }
      else if (scope.indent > keyIndent) {
        while (scopes.length > 0 && scopes[scopes.length - 1]!.indent > keyIndent)
          scopes.pop()
        scope = scopes[scopes.length - 1]
        if (!scope || scope.indent < keyIndent) {
          scope = { indent: keyIndent, keys: new Map() }
          scopes.push(scope)
        }
      }

      const firstLine = scope.keys.get(key)
      if (firstLine !== undefined) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: keyIndent + 1,
          ruleId: 'yaml/no-duplicate-keys',
          message: `Duplicate YAML key '${key}' (first defined on line ${firstLine})`,
          severity: 'error',
          help: 'Remove or rename the duplicate YAML key; later definitions overwrite earlier ones.',
        })
      }
      else {
        scope.keys.set(key, i + 1)
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// yaml/no-tabs
// ---------------------------------------------------------------------------

export const yamlNoTabsRule: RuleModule = {
  meta: {
    docs: 'Disallow tab characters in YAML indentation (tabs are forbidden by the YAML specification).',
    recommended: true,
  },

  check: (content, ctx) => {
    const lines = content.split('\n')
    const inBlock = blockScalarLinesForContent(content)
    const issues: LintIssue[] = []

    for (let i = 0; i < lines.length; i++) {
      if (inBlock.has(i))
        continue
      const rawLine = lines[i]!
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
      const leading = line.match(/^[ \t]*/)?.[0] ?? ''
      const tabIdx = leading.indexOf('\t')
      if (tabIdx !== -1) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: tabIdx + 1,
          ruleId: 'yaml/no-tabs',
          message: 'Tab character is not allowed in YAML indentation',
          severity: 'error',
          help: 'Replace leading tabs with spaces or run with --fix.',
        })
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    const indentSize = ctx.config?.format?.indent ?? 2
    const spaces = ' '.repeat(indentSize)
    const lines = content.split('\n')
    const inBlock = blockScalarLinesForContent(content)
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      if (inBlock.has(i))
        continue
      const rawLine = lines[i]!
      const hasCr = rawLine.endsWith('\r')
      const line = hasCr ? rawLine.slice(0, -1) : rawLine
      const leading = line.match(/^[ \t]*/)?.[0] ?? ''
      if (leading.includes('\t')) {
        const next = leading.replace(/\t/g, spaces) + line.slice(leading.length)
        lines[i] = hasCr ? `${next}\r` : next
        changed = true
      }
    }

    return changed ? lines.join('\n') : content
  },
}

// ---------------------------------------------------------------------------
// yaml/no-trailing-spaces
// ---------------------------------------------------------------------------

export const yamlNoTrailingSpacesRule: RuleModule = {
  meta: {
    docs: 'Disallow trailing whitespace in YAML files (preserving block scalars).',
    recommended: true,
  },

  check: (content, ctx) => {
    const lines = content.split('\n')
    const inBlock = blockScalarLinesForContent(content)
    const issues: LintIssue[] = []

    for (let i = 0; i < lines.length; i++) {
      if (inBlock.has(i))
        continue
      const rawLine = lines[i]!
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
      const trimmed = line.replace(/[ \t]+$/, '')
      if (trimmed.length < line.length) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: trimmed.length + 1,
          ruleId: 'yaml/no-trailing-spaces',
          message: 'Trailing spaces not allowed in YAML',
          severity: 'warning',
          help: 'Remove trailing whitespace or run with --fix.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const lines = content.split('\n')
    const inBlock = blockScalarLinesForContent(content)
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      if (inBlock.has(i))
        continue
      const rawLine = lines[i]!
      const hasCr = rawLine.endsWith('\r')
      const line = hasCr ? rawLine.slice(0, -1) : rawLine
      const trimmed = line.replace(/[ \t]+$/, '')
      if (trimmed.length < line.length) {
        lines[i] = hasCr ? `${trimmed}\r` : trimmed
        changed = true
      }
    }

    return changed ? lines.join('\n') : content
  },
}
