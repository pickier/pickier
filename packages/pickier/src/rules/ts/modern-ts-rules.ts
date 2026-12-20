import type { LintIssue, RuleModule } from '../../types'
import { lexSource, maskNonCode } from '../../lexer'

const TS_EXT_RE = /\.(?:ts|tsx|mts|cts)$/i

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
// ts/no-non-null-assertion
// ---------------------------------------------------------------------------

export const noNonNullAssertionRule: RuleModule = {
  meta: {
    docs: 'Disallow non-null assertions using the `!` postfix operator.',
    recommended: false,
  },

  check: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes('!'))
      return []
    const masked = maskNonCode(content)
    const issues: LintIssue[] = []
    const len = masked.length

    for (let i = 0; i < len; i++) {
      if (masked.charCodeAt(i) !== 33) // '!'
        continue
      // Skip `!=`, `!==`
      if (masked.charCodeAt(i + 1) === 61)
        continue
      // Look backwards past spaces for the preceding token char
      let prev = i - 1
      while (prev >= 0 && (masked.charCodeAt(prev) === 32 || masked.charCodeAt(prev) === 9))
        prev--
      if (prev < 0)
        continue
      const prevCh = masked.charCodeAt(prev)
      // Postfix `!` follows an identifier, `)`, `]`, or another `!`
      const isPostfixTarget = (prevCh >= 65 && prevCh <= 90)
        || (prevCh >= 97 && prevCh <= 122)
        || (prevCh >= 48 && prevCh <= 57)
        || prevCh === 95 || prevCh === 36 // _ $
        || prevCh === 41 || prevCh === 93 // ) ]
      if (!isPostfixTarget)
        continue

      // Skip definite assignment assertion (`prop!: Type`) inside class/interface body:
      // `ident!:` followed by type annotation
      if (masked.charCodeAt(i + 1) === 58) // ':'
        continue

      // Skip keywords that can precede unary `!`: `return !x`, `typeof !x`, `throw !x`, `in !x`, `of !x`, `yield !x`, `await !x`, `case !x`, `else !x`
      if ((prevCh >= 65 && prevCh <= 90) || (prevCh >= 97 && prevCh <= 122)) {
        let wordStart = prev
        while (wordStart > 0 && /[\w$]/.test(masked[wordStart - 1]!))
          wordStart--
        const word = masked.slice(wordStart, prev + 1)
        if (/^(?:return|throw|typeof|void|delete|in|of|yield|await|case|else|do|new|export|default)$/.test(word))
          continue
      }

      const pos = offsetToLineCol(content, i)
      issues.push({
        filePath: ctx.filePath,
        line: pos.line,
        column: pos.column,
        ruleId: 'ts/no-non-null-assertion',
        message: 'Forbidden non-null assertion (`!`)',
        severity: 'warning',
        help: 'Replace `!` with optional chaining (`?.`), a null check, or a nullish coalescing fallback (`??`).',
      })
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// ts/no-empty-interface
// ---------------------------------------------------------------------------

const EMPTY_INTERFACE_RE = /\binterface\s+([\w$]+)(?:\s*<[^>]*>)?\s*\{\s*\}/g

export const noEmptyInterfaceRule: RuleModule = {
  meta: {
    docs: 'Disallow declaration of empty TypeScript interfaces.',
    recommended: false,
  },

  check: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes('interface'))
      return []
    const masked = maskNonCode(content)
    const issues: LintIssue[] = []
    EMPTY_INTERFACE_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = EMPTY_INTERFACE_RE.exec(masked)) !== null) {
      const pos = offsetToLineCol(content, m.index)
      issues.push({
        filePath: ctx.filePath,
        line: pos.line,
        column: pos.column,
        ruleId: 'ts/no-empty-interface',
        message: `An empty interface '${m[1]}' is equivalent to \`{}\``,
        severity: 'warning',
        help: 'Add members to the interface, extend another interface, or replace it with a type alias.',
      })
    }
    return issues
  },
}

// ---------------------------------------------------------------------------
// ts/prefer-as-const
// ---------------------------------------------------------------------------

const REDUNDANT_AS_STRING_RE = /(['"])([^'"\\\n]+)\1\s+as\s+(['"])\2\3/g
const REDUNDANT_AS_NUMBER_RE = /\b(\d+(?:\.\d+)?)\s+as\s+\1\b/g

export const preferAsConstRule: RuleModule = {
  meta: {
    docs: 'Enforce the use of `as const` over redundant literal type assertions (e.g. `\'foo\' as \'foo\'`).',
    recommended: false,
  },

  check: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes(' as '))
      return []
    const issues: LintIssue[] = []
    const lexed = lexSource(content)
    const masked = maskNonCode(content)
    const stringStarts = new Set<number>()
    for (const r of lexed.regions) {
      if (r.kind === 'string')
        stringStarts.add(r.start - 1)
    }

    REDUNDANT_AS_STRING_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = REDUNDANT_AS_STRING_RE.exec(content)) !== null) {
      if (!stringStarts.has(m.index))
        continue
      const pos = offsetToLineCol(content, m.index)
      issues.push({
        filePath: ctx.filePath,
        line: pos.line,
        column: pos.column,
        ruleId: 'ts/prefer-as-const',
        message: 'Expected `as const` instead of a redundant literal type assertion',
        severity: 'warning',
        help: 'Replace the repeated literal type with `as const`, or run with --fix.',
      })
    }

    REDUNDANT_AS_NUMBER_RE.lastIndex = 0
    while ((m = REDUNDANT_AS_NUMBER_RE.exec(masked)) !== null) {
      const pos = offsetToLineCol(content, m.index)
      issues.push({
        filePath: ctx.filePath,
        line: pos.line,
        column: pos.column,
        ruleId: 'ts/prefer-as-const',
        message: 'Expected `as const` instead of a redundant literal type assertion',
        severity: 'warning',
        help: 'Replace the repeated literal type with `as const`, or run with --fix.',
      })
    }

    return issues
  },

  fix: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes(' as '))
      return content
    const lexed = lexSource(content)
    const masked = maskNonCode(content)
    const stringStarts = new Set<number>()
    for (const r of lexed.regions) {
      if (r.kind === 'string')
        stringStarts.add(r.start - 1)
    }
    const edits: Array<{ start: number, end: number, replacement: string }> = []

    REDUNDANT_AS_STRING_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = REDUNDANT_AS_STRING_RE.exec(content)) !== null) {
      if (!stringStarts.has(m.index))
        continue
      edits.push({ start: m.index, end: m.index + m[0].length, replacement: `${m[1]}${m[2]}${m[1]} as const` })
    }

    REDUNDANT_AS_NUMBER_RE.lastIndex = 0
    while ((m = REDUNDANT_AS_NUMBER_RE.exec(masked)) !== null) {
      edits.push({ start: m.index, end: m.index + m[0].length, replacement: `${m[1]} as const` })
    }

    if (edits.length === 0)
      return content
    edits.sort((a, b) => b.start - a.start)
    let out = content
    for (const e of edits) {
      out = out.slice(0, e.start) + e.replacement + out.slice(e.end)
    }
    return out
  },
}

// ---------------------------------------------------------------------------
// ts/array-type
// ---------------------------------------------------------------------------

const SIMPLE_ARRAY_TYPE_RE = /\b(ReadonlyArray|Array)\s*<\s*([A-Za-z_$][\w$.]*)\s*>/g

export const arrayTypeRule: RuleModule = {
  meta: {
    docs: 'Enforce `T[]` / `readonly T[]` shorthand over `Array<T>` / `ReadonlyArray<T>` for simple types.',
    recommended: false,
  },

  check: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes('Array'))
      return []
    const masked = maskNonCode(content)
    const issues: LintIssue[] = []
    SIMPLE_ARRAY_TYPE_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = SIMPLE_ARRAY_TYPE_RE.exec(masked)) !== null) {
      // Skip `new Array<string>()` constructor invocations and `class X extends Array<string>`
      const before = masked.slice(Math.max(0, m.index - 12), m.index)
      if (/\b(?:new|extends)\s+$/.test(before))
        continue
      const pos = offsetToLineCol(content, m.index)
      const expected = m[1] === 'ReadonlyArray' ? `readonly ${m[2]}[]` : `${m[2]}[]`
      issues.push({
        filePath: ctx.filePath,
        line: pos.line,
        column: pos.column,
        ruleId: 'ts/array-type',
        message: `Use '${expected}' instead of '${m[0]}'`,
        severity: 'warning',
        help: `Replace '${m[0]}' with '${expected}' or run with --fix.`,
      })
    }
    return issues
  },

  fix: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes('Array'))
      return content
    const masked = maskNonCode(content)
    const edits: Array<{ start: number, end: number, replacement: string }> = []
    SIMPLE_ARRAY_TYPE_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = SIMPLE_ARRAY_TYPE_RE.exec(masked)) !== null) {
      const before = masked.slice(Math.max(0, m.index - 12), m.index)
      if (/\b(?:new|extends)\s+$/.test(before))
        continue
      const expected = m[1] === 'ReadonlyArray' ? `readonly ${m[2]}[]` : `${m[2]}[]`
      edits.push({ start: m.index, end: m.index + m[0].length, replacement: expected })
    }
    if (edits.length === 0)
      return content
    let out = content
    for (let i = edits.length - 1; i >= 0; i--) {
      const e = edits[i]!
      out = out.slice(0, e.start) + e.replacement + out.slice(e.end)
    }
    return out
  },
}

// ---------------------------------------------------------------------------
// ts/consistent-type-imports
// ---------------------------------------------------------------------------

const VALUE_NAMED_IMPORT_RE = /^([ \t]*import)(\s+\{([^}]+)\}\s+from\s+['"][^'"]+['"][ \t]*;?)$/

function isUsedOnlyAsType(localName: string, bodyMasked: string): boolean {
  const escaped = localName.replace(/\$/g, '\\$')
  const re = new RegExp(`\\b${escaped}\\b`, 'g')
  let foundAny = false
  let m: RegExpExecArray | null

  while ((m = re.exec(bodyMasked)) !== null) {
    foundAny = true
    const before = bodyMasked.slice(Math.max(0, m.index - 32), m.index)
    const after = bodyMasked.slice(m.index + m[0].length, Math.min(bodyMasked.length, m.index + m[0].length + 16))

    // Unambiguous runtime value usages
    if (/^\s*\(/.test(after)) // call: `Foo()`
      return false
    if (/\bnew\s+$/.test(before)) // constructor: `new Foo`
      return false
    if (/\binstanceof\s+$/.test(before)) // `x instanceof Foo`
      return false
    if (/\btypeof\s+$/.test(before)) // `typeof Foo`
      return false
    if (/\bclass\s+[\w$]+(?:\s*<[^>]*>)?\s+extends\s+$/.test(before)) // `class X extends Foo`
      return false
    if (/^\s*\./.test(after)) // member access: `Foo.bar`
      return false

    // Only accept unambiguous type positions (never bare `,`, `)`, `]`, or `class extends`)
    const lineStart = bodyMasked.lastIndexOf('\n', m.index) + 1
    const lineBefore = bodyMasked.slice(lineStart, m.index)
    const isColonType = /:\s*(?:readonly\s+)?$/.test(before)
      && !/\?[^:]*:\s*$/.test(lineBefore)
      && !/^\s*(?:const|let|var|return)?\s*\{[^}]*$/.test(lineBefore.trimStart())
    const isTypeContext = isColonType
      || /\b(?:as|satisfies|implements)\s+(?:readonly\s+)?$/.test(before)
      || /\btype\s+[\w$]+(?:\s*<[^>]*>)?\s*=\s*(?:readonly\s+)?$/.test(lineBefore)
      || /\binterface\s+[\w$]+(?:\s*<[^>]*>)?\s+extends\s+(?:[\w$.,\s<>]+,\s*)?$/.test(lineBefore)
      || /(?:[|&]|<\s*)(?:readonly\s+)?$/.test(before)
    if (!isTypeContext)
      return false
  }

  return foundAny
}

export const consistentTypeImportsRule: RuleModule = {
  meta: {
    docs: 'Enforce `import type` when all imported named specifiers are used exclusively as TypeScript types.',
    recommended: false,
  },

  check: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes('import'))
      return []
    const lines = content.split('\n')
    const maskedLines = maskNonCode(content).split('\n')
    const issues: LintIssue[] = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      if (!line.includes('import') || /^\s*import\s+type\b/.test(line))
        continue
      const m = VALUE_NAMED_IMPORT_RE.exec(line)
      if (!m)
        continue
      const items = m[3]!.split(',').map(s => s.trim()).filter(Boolean)
      if (items.length === 0)
        continue

      const bodyMasked = maskedLines.filter((_, idx) => idx !== i).join('\n')
      const allTypeOnly = items.every((spec) => {
        if (/^type\s+/.test(spec))
          return true
        const asMatch = spec.match(/^[\w$]+\s+as\s+([\w$]+)$/)
        const localName = asMatch ? asMatch[1]! : spec
        if (!/^[\w$]+$/.test(localName))
          return false
        return isUsedOnlyAsType(localName, bodyMasked)
      })

      if (allTypeOnly) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: 1,
          ruleId: 'ts/consistent-type-imports',
          message: 'All imports in this declaration are only used as types; use `import type`',
          severity: 'warning',
          help: 'Change `import { ... }` to `import type { ... }` or run with --fix.',
        })
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    if (!TS_EXT_RE.test(ctx.filePath) || !content.includes('import'))
      return content
    const lines = content.split('\n')
    const maskedLines = maskNonCode(content).split('\n')
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      if (!line.includes('import') || /^\s*import\s+type\b/.test(line))
        continue
      const m = VALUE_NAMED_IMPORT_RE.exec(line)
      if (!m)
        continue
      const items = m[3]!.split(',').map(s => s.trim()).filter(Boolean)
      if (items.length === 0)
        continue

      const bodyMasked = maskedLines.filter((_, idx) => idx !== i).join('\n')
      const allTypeOnly = items.every((spec) => {
        if (/^type\s+/.test(spec))
          return true
        const asMatch = spec.match(/^[\w$]+\s+as\s+([\w$]+)$/)
        const localName = asMatch ? asMatch[1]! : spec
        if (!/^[\w$]+$/.test(localName))
          return false
        return isUsedOnlyAsType(localName, bodyMasked)
      })

      if (allTypeOnly) {
        // Strip redundant inline `type ` prefixes inside `import type { ... }`
        const cleanedItems = items.map(s => s.replace(/^type\s+/, ''))
        const afterBrace = line.slice(line.indexOf('}'))
        const beforeBrace = line.slice(0, line.indexOf('{') + 1).replace(/\bimport\b/, 'import type')
        lines[i] = `${beforeBrace} ${cleanedItems.join(', ')} ${afterBrace}`
        changed = true
      }
    }

    return changed ? lines.join('\n') : content
  },
}
