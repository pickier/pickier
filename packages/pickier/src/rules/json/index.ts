import type { LintIssue, RuleModule } from '../../types'

const JSONC_PATH_RE = /(?:\.jsonc|(?:^|[/\\])[jt]sconfig(?:\.[^/\\]+)?\.json|(?:^|[/\\])\.vscode[/\\][^/\\]+\.json)$/i

function isJsoncFile(filePath: string): boolean {
  return JSONC_PATH_RE.test(filePath)
}

function offsetToLineCol(source: string, offset: number): { line: number, column: number } {
  let line = 1
  let lastNl = -1
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) {
      line++
      lastNl = i
    }
  }
  return { line, column: offset - lastNl }
}

// ---------------------------------------------------------------------------
// json/valid-json
// ---------------------------------------------------------------------------

export const validJsonRule: RuleModule = {
  meta: {
    docs: 'Validate JSON syntax in strict `.json` files (skips `.jsonc` and `tsconfig*.json`).',
    recommended: true,
  },

  check: (content, ctx) => {
    if (isJsoncFile(ctx.filePath) || !content.trim())
      return []
    try {
      JSON.parse(content)
      return []
    }
    catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // Bun / JSC / V8 often include line/column or position in the SyntaxError message
      let line = 1
      let column = 1
      const lineColMatch = msg.match(/line\s+(\d+)\s+column\s+(\d+)/i)
      const posMatch = msg.match(/position\s+(\d+)/i)
      if (lineColMatch) {
        line = Number(lineColMatch[1]) || 1
        column = Number(lineColMatch[2]) || 1
      }
      else if (posMatch) {
        const pos = offsetToLineCol(content, Number(posMatch[1]) || 0)
        line = pos.line
        column = pos.column
      }
      return [{
        filePath: ctx.filePath,
        line,
        column,
        ruleId: 'json/valid-json',
        message: `Invalid JSON: ${msg}`,
        severity: 'error',
        help: 'Fix the JSON syntax error (check for missing quotes, trailing commas, or unclosed brackets).',
      }]
    }
  },
}

// ---------------------------------------------------------------------------
// json/no-duplicate-keys
// ---------------------------------------------------------------------------

interface JsonScope {
  kind: 'object' | 'array'
  keys: Map<string, number>
  expectKey: boolean
}

export const jsonNoDuplicateKeysRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate keys within the same JSON or JSONC object.',
    recommended: true,
  },

  check: (content, ctx) => {
    const issues: LintIssue[] = []
    const stack: JsonScope[] = []
    const len = content.length
    let i = 0
    let line = 1
    let lineStart = 0

    while (i < len) {
      const ch = content.charCodeAt(i)
      // Whitespace
      if (ch === 10) { // '\n'
        line++
        lineStart = i + 1
        i++
        continue
      }
      if (ch === 32 || ch === 9 || ch === 13) {
        i++
        continue
      }
      // JSONC line comment `// ...`
      if (ch === 47 && content.charCodeAt(i + 1) === 47) {
        const nl = content.indexOf('\n', i + 2)
        if (nl === -1) {
          i = len
        }
        else {
          line++
          lineStart = nl + 1
          i = nl + 1
        }
        continue
      }
      // JSONC block comment `/* ... */`
      if (ch === 47 && content.charCodeAt(i + 1) === 42) {
        const end = content.indexOf('*/', i + 2)
        const stop = end === -1 ? len : end + 2
        let nl = content.indexOf('\n', i + 2)
        while (nl !== -1 && nl < stop) {
          line++
          lineStart = nl + 1
          nl = content.indexOf('\n', nl + 1)
        }
        i = stop
        continue
      }

      if (ch === 123) { // '{'
        stack.push({ kind: 'object', keys: new Map(), expectKey: true })
        i++
        continue
      }
      if (ch === 91) { // '['
        stack.push({ kind: 'array', keys: new Map(), expectKey: false })
        i++
        continue
      }
      if (ch === 125 || ch === 93) { // '}' or ']'
        stack.pop()
        i++
        continue
      }
      if (ch === 44) { // ','
        const top = stack[stack.length - 1]
        if (top && top.kind === 'object')
          top.expectKey = true
        i++
        continue
      }
      if (ch === 58) { // ':'
        const top = stack[stack.length - 1]
        if (top && top.kind === 'object')
          top.expectKey = false
        i++
        continue
      }
      if (ch === 34) { // '"'
        const strStart = i
        const keyLine = line
        const keyCol = strStart - lineStart + 1
        let hasEscape = false
        i++
        while (i < len) {
          const sc = content.charCodeAt(i)
          if (sc === 92) {
            hasEscape = true
            i += 2
            continue
          }
          if (sc === 10) {
            line++
            lineStart = i + 1
          }
          if (sc === 34) {
            i++
            break
          }
          i++
        }
        const top = stack[stack.length - 1]
        if (top && top.kind === 'object' && top.expectKey) {
          // Verify next non-whitespace char is `:`
          let k = i
          while (k < len && (content.charCodeAt(k) === 32 || content.charCodeAt(k) === 9 || content.charCodeAt(k) === 10 || content.charCodeAt(k) === 13))
            k++
          if (content.charCodeAt(k) === 58) {
            let keyText: string
            if (!hasEscape) {
              keyText = content.slice(strStart + 1, i - 1)
            }
            else {
              try {
                keyText = JSON.parse(content.slice(strStart, i))
              }
              catch {
                keyText = content.slice(strStart + 1, i - 1)
              }
            }
            const firstLine = top.keys.get(keyText)
            if (firstLine !== undefined) {
              issues.push({
                filePath: ctx.filePath,
                line: keyLine,
                column: keyCol,
                ruleId: 'json/no-duplicate-keys',
                message: `Duplicate key '${keyText}' (first defined on line ${firstLine})`,
                severity: 'error',
                help: 'Remove or rename the duplicate JSON property; later keys silently overwrite earlier ones.',
              })
            }
            else {
              top.keys.set(keyText, keyLine)
            }
          }
        }
        continue
      }
      i++
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// json/no-trailing-comma
// ---------------------------------------------------------------------------

function findTrailingCommas(content: string): number[] {
  const offsets: number[] = []
  const len = content.length
  let i = 0
  while (i < len) {
    const ch = content.charCodeAt(i)
    if (ch === 34) { // string
      i++
      while (i < len) {
        const sc = content.charCodeAt(i)
        if (sc === 92) {
          i += 2
          continue
        }
        if (sc === 34) {
          i++
          break
        }
        i++
      }
      continue
    }
    if (ch === 47 && content.charCodeAt(i + 1) === 47) {
      const nl = content.indexOf('\n', i + 2)
      i = nl === -1 ? len : nl + 1
      continue
    }
    if (ch === 47 && content.charCodeAt(i + 1) === 42) {
      const end = content.indexOf('*/', i + 2)
      i = end === -1 ? len : end + 2
      continue
    }
    if (ch === 44) { // ','
      let k = i + 1
      while (k < len && (content.charCodeAt(k) === 32 || content.charCodeAt(k) === 9 || content.charCodeAt(k) === 10 || content.charCodeAt(k) === 13))
        k++
      const next = content.charCodeAt(k)
      if (next === 125 || next === 93) // '}' or ']'
        offsets.push(i)
    }
    i++
  }
  return offsets
}

export const jsonNoTrailingCommaRule: RuleModule = {
  meta: {
    docs: 'Disallow trailing commas in strict `.json` files (skips `.jsonc` and `tsconfig*.json`).',
    recommended: true,
  },

  check: (content, ctx) => {
    if (isJsoncFile(ctx.filePath))
      return []
    return findTrailingCommas(content).map((offset) => {
      const pos = offsetToLineCol(content, offset)
      return {
        filePath: ctx.filePath,
        line: pos.line,
        column: pos.column,
        ruleId: 'json/no-trailing-comma',
        message: 'Unexpected trailing comma in JSON',
        severity: 'error' as const,
        help: 'Remove the trailing comma or run with --fix.',
      }
    })
  },

  fix: (content, ctx) => {
    if (isJsoncFile(ctx.filePath))
      return content
    const offsets = findTrailingCommas(content)
    if (offsets.length === 0)
      return content
    let out = content
    for (let i = offsets.length - 1; i >= 0; i--) {
      const idx = offsets[i]!
      out = out.slice(0, idx) + out.slice(idx + 1)
    }
    return out
  },
}

// ---------------------------------------------------------------------------
// json/no-comments
// ---------------------------------------------------------------------------

export const jsonNoCommentsRule: RuleModule = {
  meta: {
    docs: 'Disallow comments in strict `.json` files (skips `.jsonc`, `tsconfig*.json`, and `.vscode/*.json`).',
    recommended: true,
  },

  check: (content, ctx) => {
    if (isJsoncFile(ctx.filePath))
      return []
    const issues: LintIssue[] = []
    const len = content.length
    let i = 0
    while (i < len) {
      const ch = content.charCodeAt(i)
      if (ch === 34) {
        i++
        while (i < len) {
          const sc = content.charCodeAt(i)
          if (sc === 92) {
            i += 2
            continue
          }
          if (sc === 34) {
            i++
            break
          }
          i++
        }
        continue
      }
      if (ch === 47 && (content.charCodeAt(i + 1) === 47 || content.charCodeAt(i + 1) === 42)) {
        const isBlock = content.charCodeAt(i + 1) === 42
        const pos = offsetToLineCol(content, i)
        issues.push({
          filePath: ctx.filePath,
          line: pos.line,
          column: pos.column,
          ruleId: 'json/no-comments',
          message: 'Comments are not permitted in strict JSON',
          severity: 'error',
          help: 'Remove the comment or rename the file to `.jsonc` if comments are intended.',
        })
        if (isBlock) {
          const end = content.indexOf('*/', i + 2)
          i = end === -1 ? len : end + 2
        }
        else {
          const nl = content.indexOf('\n', i + 2)
          i = nl === -1 ? len : nl + 1
        }
        continue
      }
      i++
    }
    return issues
  },
}

// ---------------------------------------------------------------------------
// json/sort-keys (opt-in, fixable)
// ---------------------------------------------------------------------------

function sortJsonValueDeep(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map(sortJsonValueDeep)
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(obj).sort((a, b) => a.localeCompare(b)))
      sorted[key] = sortJsonValueDeep(obj[key])
    return sorted
  }
  return value
}

function findUnsortedKey(value: unknown): { prev: string, curr: string } | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findUnsortedKey(item)
      if (found) return found
    }
    return null
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    const keys = Object.keys(obj)
    for (let i = 1; i < keys.length; i++) {
      if (keys[i - 1].localeCompare(keys[i]) > 0)
        return { prev: keys[i - 1], curr: keys[i] }
    }
    for (const key of keys) {
      const found = findUnsortedKey(obj[key])
      if (found) return found
    }
  }
  return null
}

export const jsonSortKeysRule: RuleModule = {
  meta: {
    docs: 'Enforce alphabetically sorted keys in strict `.json` objects (opt-in, auto-fixable).',
    recommended: false,
  },

  check: (content, ctx) => {
    if (isJsoncFile(ctx.filePath) || !content.trim())
      return []
    let parsed: unknown
    try {
      parsed = JSON.parse(content)
    }
    catch {
      return []
    }
    const unsorted = findUnsortedKey(parsed)
    if (!unsorted)
      return []

    const keyPattern = new RegExp(`"${unsorted.curr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*:`)
    const m = keyPattern.exec(content)
    const pos = m ? offsetToLineCol(content, m.index) : { line: 1, column: 1 }

    return [{
      filePath: ctx.filePath,
      line: pos.line,
      column: pos.column,
      ruleId: 'json/sort-keys',
      message: `Expected object keys to be sorted alphabetically ("${unsorted.curr}" should come before "${unsorted.prev}")`,
      severity: 'warning',
      help: 'Run with `--fix` to sort JSON object keys alphabetically.',
    }]
  },

  fix: (content, ctx) => {
    if (isJsoncFile(ctx.filePath) || !content.trim())
      return content
    let parsed: unknown
    try {
      parsed = JSON.parse(content)
    }
    catch {
      return content
    }
    if (!findUnsortedKey(parsed))
      return content
    const indent = ctx.config.format.indent || 2
    const trailingNl = content.endsWith('\n') ? '\n' : ''
    return `${JSON.stringify(sortJsonValueDeep(parsed), null, indent)}${trailingNl}`
  },
}
