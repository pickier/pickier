/* eslint-disable regexp/no-super-linear-backtracking */
import type { RuleModule } from '../../types'
import { lexSource, lineStartsInTemplate as lineStartsInTemplateBody, maskComments, maskSource, REGEX_AFTER_WORD } from '../../lexer'

/**
 * Characters that mean a `{` continues a type annotation rather than opening a
 * function body: the members of a union or intersection, the start of an
 * annotation, a separator inside one, and the opening of a generic's argument
 * list.
 */
const TYPE_CONTINUATION = new Set(['|', '&', ':', ',', '<'])

/**
 * Blank out the prose inside comments, keeping every offset where it was.
 *
 * This rule finds declarations and their uses with a dozen small hand-written
 * scanners, and each one tracks whether it is inside a string by watching for
 * a quote character. None of them knew about comments, so an apostrophe in
 * English prose opened a string that nothing ever closed:
 *
 *     const markup = createWriter()
 *     \/** The document's raw HTML. *\/
 *     const prose = (c) => markup.write(c, t => linkify(t, context))
 *
 * Everything after `document'` read as string content, the uses of `context`
 * and of the parameters below it were never seen, and the rule reported them
 * as unused - on a file that compiles and runs. Worse, the autofix then offers
 * to rename them to `_name` while the body still says `name`.
 *
 * Only the *contents* are blanked, and only with spaces. The `/*`, `*\/` and
 * `//` delimiters stay, so the scanners that look for them still work; the
 * length and the line breaks are unchanged, so every reported column still
 * points where it did; and a name that appears only in a comment is now
 * correctly not a use, which is what the rule meant all along.
 *
 * Finding the comments is the shared lexer's job ({@link maskComments}): it
 * is the one place that knows a regex ending in `\/` is not a line comment, a
 * template nested in `${}` is not the end of its parent, and a backtick or an
 * apostrophe inside a comment is prose. This used to be a scanner of its own
 * here, and every rule that had one got a different subset of that wrong.
 */
export function maskCommentText(text: string): string {
  return maskComments(text)
}

/**
 * Whether a `/` at `at` in `text` can open a regex, for the line scanners below.
 *
 * Looser than the shared lexer, and deliberately kept that way: these
 * scanners are string-and-brace counters rather than parsers, and widening what
 * they treat as a pattern makes them misread ordinary code (a `/` after a
 * backtick is a closing delimiter, not an opening one). This adds the single
 * position they all missed — after an arrow.
 *
 * `line => /^…/.test(line)` is the commonest place a regex appears in this
 * codebase, and none of them recognised it. A pattern left unstripped is read
 * as code, so a quote inside a character class (`/["']/`) opened a string that
 * ran to the end of the line and swallowed every identifier after it: the rule
 * then called a used parameter unused, and `--fix` renamed it, turning the
 * false positive into a runtime error.
 */
function scannerStartsRegex(text: string, at: number): boolean {
  // A comment can follow anything a regex can, so it is ruled out first.
  if (text[at + 1] === '/' || text[at + 1] === '*')
    return false

  const before = text.slice(0, at).trimEnd()

  // `value! / 2`: TypeScript's non-null assertion leaves a value, so the
  // slash divides. Prefix `!` (`(!/x/.test(s))`, `return !/x/`) still opens
  // a pattern: it follows an operator, a keyword or whitespace.
  const bang = /([\w$)\]])!$/.exec(before)
  if (bang && !(/[\w$]$/.test(bang[1]!) && REGEX_AFTER_WORD.has(/[\w$]+$/.exec(before.slice(0, -1))![0])))
    return false

  return !before
    || /[=([{,:;!&|?]$/.test(before)
    || before.endsWith('=>')
    || before.endsWith('return')
}

/**
 * Past the regex literal whose opening `/` is at `start`, and its flags.
 *
 * A `/` inside a character class does not close the pattern, and an escaped
 * one never does. Unterminated, it runs to the end of the text.
 */
function regexLiteralEnd(text: string, start: number): number {
  let i = start + 1
  let inClass = false
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2
      continue
    }
    if (text[i] === '[')
      inClass = true
    else if (text[i] === ']')
      inClass = false
    else if (text[i] === '/' && !inClass) {
      i++
      while (i < text.length && /[gimsuvy]/.test(text[i]))
        i++
      return i
    }
    i++
  }
  return text.length
}

export const noUnusedVarsRule: RuleModule = {
  meta: { docs: 'Report variables and parameters that are declared/assigned but never used' },
  check: (text, ctx) => {
    // Skip this rule's own source file to avoid self-referential complexity
    if (ctx.filePath.endsWith('/no-unused-vars.ts')) {
      return []
    }

    // Ambient declaration files declare globals that aren't necessarily
    // referenced in the same file — that's the whole point of `.d.ts`.
    // Skip the unused-vars heuristic for them.
    if (ctx.filePath.endsWith('.d.ts')) {
      return []
    }

    if (!text.includes('const') && !text.includes('let') && !text.includes('var') && !text.includes('function') && !text.includes('=>')) {
      return []
    }

    const issues: ReturnType<RuleModule['check']> = []
    const opts: any = ctx.options || {}
    const varsIgnorePattern = typeof opts.varsIgnorePattern === 'string' ? opts.varsIgnorePattern : '^_'
    const argsIgnorePattern = typeof opts.argsIgnorePattern === 'string' ? opts.argsIgnorePattern : '^_'
    const varIgnoreRe = new RegExp(varsIgnorePattern, 'u')
    const argIgnoreRe = new RegExp(argsIgnorePattern, 'u')

    // Comments are blanked before anything reads the file. Every scanner below
    // tracks strings by watching for a quote, and an apostrophe in English
    // prose is a quote - see `maskCommentText`. Offsets and line breaks are
    // preserved, so reported positions are unaffected.
    const lexed = lexSource(text)
    const code = maskSource(text, { comments: true }, lexed)
    const lines = code.split(/\r?\n/)
    const full = code
    const executableLines = maskSource(text, { comments: true, strings: true, templates: true, regex: true }, lexed).split(/\r?\n/)

    // Which lines start inside a multi-line template literal body, from the
    // same lexical pass. Used to skip analysis of generated code inside
    // template content in both loops.
    const lineStartsInTemplate = lineStartsInTemplateBody(text, lexed)

    // `\bname\b` anywhere but line `i`. That was a regex over the other lines
    // joined afresh for every declaration - quadratic in file length. The
    // lines are joined once instead, and a match counts unless it lies on
    // line `i`: a name never spans a line break, and the characters around
    // each kept match are the same in both texts. A `$` in the name is an
    // anchor in this pattern and depends on where the text ends, so those
    // names keep the original construction.
    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    let joined: string | null = null
    let lineStarts: number[] = []
    const referencedOutsideLine = (name: string, i: number): boolean => {
      const refRe = new RegExp(`(?<![$\\w])${escapeRegex(name)}(?![$\\w])`, 'g')
      if (joined === null) {
        joined = lines.join('\n')
        lineStarts = Array.from({ length: lines.length })
        let at = 0
        for (let k = 0; k < lines.length; k++) {
          lineStarts[k] = at
          at += lines[k].length + 1
        }
      }
      const start = lineStarts[i]
      const end = start + lines[i].length
      for (let m = refRe.exec(joined); m !== null; m = refRe.exec(joined)) {
        if (m.index < start || m.index >= end)
          return true
        if (m[0].length === 0)
          refRe.lastIndex++
      }
      return false
    }

    const declRe = new RegExp('^\\s*(?:const|let|var)\\s+(.+?)' + ';' + '?\\s*$')
    for (let i = 0; i < lines.length; i++) {
      // Skip lines inside template literal body (generated code, not real code)
      if (lineStartsInTemplate[i])
        continue
      const line = lines[i]
      const decl = line.match(declRe)
      if (!decl)
        continue
      const after = decl[1]

      // Smart comma split: ignore commas inside < >, [ ], { }, ( ), and strings
      const parts: string[] = []
      let current = ''
      let depth = 0
      let angleDepth = 0
      let inString: 'single' | 'double' | 'template' | null = null
      let escaped = false
      for (let k = 0; k < after.length; k++) {
        const ch = after[k]

        // Handle escape sequences in strings
        if (escaped) {
          escaped = false
          current += ch
          continue
        }

        if (ch === '\\' && inString) {
          escaped = true
          current += ch
          continue
        }

        // Track string boundaries
        if (!inString) {
          // Stop at a trailing line comment, and skip inline block comments —
          // their text (and any commas in it) must not be read as declarators.
          // `//` inside a string is handled by the `inString` branch below, so
          // URLs like 'http://…' are safe.
          if (ch === '/' && after[k + 1] === '/')
            break
          if (ch === '/' && after[k + 1] === '*') {
            k += 2
            while (k < after.length && !(after[k] === '*' && after[k + 1] === '/'))
              k++
            k++ // skip the closing '/'
            continue
          }
          // A regex literal is one value: the commas and brackets in its
          // pattern are not code. `/^m=(\d+),t=(\d+)$/` was split into a
          // declarator `t`, and `/\(/` left the depth at 1, so every
          // declarator after it went unchecked.
          if (ch === '/' && scannerStartsRegex(after, k)) {
            const end = regexLiteralEnd(after, k)
            current += after.slice(k, end)
            k = end - 1
            continue
          }
          if (ch === '\'') {
            inString = 'single'
          }
          else if (ch === '"') {
            inString = 'double'
          }
          else if (ch === '`') {
            inString = 'template'
          }
          else if (ch === '<') {
            angleDepth++
          }
          else if (ch === '>') {
            angleDepth--
          }
          else if (ch === '(' || ch === '[' || ch === '{') {
            depth++
          }
          else if (ch === ')' || ch === ']' || ch === '}') {
            depth--
          }
          else if (ch === ',' && depth === 0 && angleDepth === 0) {
            parts.push(current)
            current = ''
            continue
          }
        }
        else {
          // Inside string - check for end
          if ((inString === 'single' && ch === '\'')
            || (inString === 'double' && ch === '"')
            || (inString === 'template' && ch === '`')) {
            inString = null
          }
        }
        current += ch
      }
      if (current)
        parts.push(current)

      for (const partRaw of parts) {
        const part = partRaw.trim()
        if (!part)
          continue
        const simple = part.match(/^([$A-Z_][\w$]*)/i)
        const names: string[] = []
        if (simple) {
          names.push(simple[1])
        }
        else if (part.startsWith('{') || part.startsWith('[')) {
          // Find matching closing brace/bracket (not greedy)
          const openChar = part[0]
          const closeChar = openChar === '{' ? '}' : ']'
          let dDepth = 0
          let endIdx = -1
          let dStr: 'single' | 'double' | 'template' | null = null
          let dEsc = false
          for (let ci = 0; ci < part.length; ci++) {
            const ch = part[ci]
            if (dEsc) {
              dEsc = false
              continue
            }
            if (ch === '\\' && dStr) {
              dEsc = true
              continue
            }
            if (!dStr) {
              if (ch === '\'' || ch === '"' || ch === '`') {
                dStr = ch === '\'' ? 'single' : ch === '"' ? 'double' : 'template'
              }
              else if (ch === openChar) {
                dDepth++
              }
              else if (ch === closeChar) {
                dDepth--
                if (dDepth === 0) {
                  endIdx = ci
                  break
                }
              }
            }
            else {
              if ((dStr === 'single' && ch === '\'') || (dStr === 'double' && ch === '"') || (dStr === 'template' && ch === '`')) dStr = null
            }
          }
          if (endIdx > 0) {
            const inner = part.slice(1, endIdx)
            // Split inner content on commas at depth 0
            const fields: string[] = []
            let fCurrent = ''
            let fDepth = 0
            let fStr: 'single' | 'double' | 'template' | null = null
            let fEsc = false
            for (let ci = 0; ci < inner.length; ci++) {
              const ch = inner[ci]
              if (fEsc) {
                fEsc = false
                fCurrent += ch
                continue
              }
              if (ch === '\\' && fStr) {
                fEsc = true
                fCurrent += ch
                continue
              }
              if (!fStr) {
                if (ch === '\'' || ch === '"' || ch === '`') {
                  fStr = ch === '\'' ? 'single' : ch === '"' ? 'double' : 'template'
                  fCurrent += ch
                  continue
                }
                if (ch === '(' || ch === '{' || ch === '[') fDepth++
                if (ch === ')' || ch === '}' || ch === ']') fDepth--
                if (ch === ',' && fDepth === 0) {
                  fields.push(fCurrent.trim())
                  fCurrent = ''
                  continue
                }
              }
              else {
                if ((fStr === 'single' && ch === '\'') || (fStr === 'double' && ch === '"') || (fStr === 'template' && ch === '`')) fStr = null
              }
              fCurrent += ch
            }
            if (fCurrent.trim()) fields.push(fCurrent.trim())

            for (const field of fields) {
              // Handle rest elements: ...rest
              if (field.startsWith('...')) {
                const restName = field.slice(3).match(/^([$A-Z_][\w$]*)/i)
                if (restName) names.push(restName[1])
                continue
              }
              // Handle alias: key: value (only take the value as the variable name)
              // Be careful: nested destructuring { a: { b } } has colon too
              const colonIdx = field.indexOf(':')
              if (colonIdx !== -1) {
                let value = field.slice(colonIdx + 1).trim()
                // Strip default value (after = at depth 0)
                let eqDepth = 0
                for (let ci = 0; ci < value.length; ci++) {
                  const ch = value[ci]
                  if (ch === '(' || ch === '{' || ch === '[') eqDepth++
                  else if (ch === ')' || ch === '}' || ch === ']') eqDepth--
                  else if (ch === '=' && eqDepth === 0) {
                    value = value.slice(0, ci).trim()
                    break
                  }
                }
                const nameMatch = value.match(/^([$A-Z_][\w$]*)/i)
                if (nameMatch) names.push(nameMatch[1])
              }
              else {
                // Simple field: name or name = default
                let fieldName = field
                // Strip default value
                let eqDepth = 0
                for (let ci = 0; ci < fieldName.length; ci++) {
                  const ch = fieldName[ci]
                  if (ch === '(' || ch === '{' || ch === '[') eqDepth++
                  else if (ch === ')' || ch === '}' || ch === ']') eqDepth--
                  else if (ch === '=' && eqDepth === 0) {
                    fieldName = fieldName.slice(0, ci).trim()
                    break
                  }
                }
                const nameMatch = fieldName.match(/^([$A-Z_][\w$]*)/i)
                if (nameMatch) names.push(nameMatch[1])
              }
            }
          }
        }
        for (const name of names) {
          if (varIgnoreRe.test(name))
            continue
          // The whole file except this line, not just what follows it.
          //
          // It used to look forwards only, so a `const` declared at the bottom
          // of a module and used by a function above it read as unused - which
          // is a perfectly ordinary way to write a file, and the autofix for it
          // renames the declaration and leaves the use pointing at nothing.
          // A line may declare several values, or consume one after a semicolon.
          // Ignore the binding itself, literal contents and unrelated member keys.
          const executable = executableLines[i]
          const identifier = new RegExp(`(?<![\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$])`, 'g')
          let sameLineUse = false
          const bindingColumn = line.indexOf(name, line.indexOf(partRaw))
          for (const match of executable.matchAll(identifier)) {
            const before = executable.slice(0, match.index).trimEnd()
            const after = executable.slice(match.index + name.length).trimStart()
            if (match.index === bindingColumn || before.endsWith('.') || after.startsWith(':')) continue
            sameLineUse = true
            break
          }
          if (!sameLineUse && !referencedOutsideLine(name, i)) {
            issues.push({ filePath: ctx.filePath, line: i + 1, column: Math.max(1, line.indexOf(name) + 1), ruleId: 'pickier/no-unused-vars', message: `'${name}' is assigned a value but never used. Allowed unused vars must match pattern: ${varsIgnorePattern}`, severity: 'error', help: `Either use this variable in your code, remove it, or prefix it with an underscore (_${name}) to mark it as intentionally unused` })
          }
        }
      }
    }

    // Function parameters: function foo(a,b) { ... } | const f = (a,b)=>{...} | const f=(x)=>x
    const getParamNames = (raw: string): string[] => {
      // First, strip default values, wherever they are: after a parameter
      // (`a = 1`) and inside a destructuring pattern (`{ terms = true } = {}`,
      // `[c = false]`). A default is an expression, not a name: reading its
      // words as parameters reported `true`, `'x'` or `2` as unused. Each
      // default runs to the next comma or closing bracket at its own depth,
      // so the parameters after it are still checked.
      const QUOTES: Record<string, 'single' | 'double' | 'template'> = { '\'': 'single', '"': 'double', '`': 'template' }
      const CLOSE: Record<string, string> = { single: '\'', double: '"', template: '`' }
      const isAssignment = (s: string, i: number): boolean =>
        s[i] === '=' && s[i + 1] !== '=' && s[i + 1] !== '>' && !'=!<>'.includes(s[i - 1] ?? '')
      // The index just past a default value that starts at `start`.
      const skipDefault = (s: string, start: number): number => {
        let depth = 0
        let angle = 0
        let inStr: 'single' | 'double' | 'template' | null = null
        let escaped = false
        for (let i = start; i < s.length; i++) {
          const ch = s[i]
          if (inStr) {
            if (escaped) escaped = false
            else if (ch === '\\') escaped = true
            else if (ch === CLOSE[inStr]) inStr = null
            continue
          }
          if (QUOTES[ch]) inStr = QUOTES[ch]
          else if (ch === '(' || ch === '{' || ch === '[') depth++
          else if (ch === ')' || ch === '}' || ch === ']') {
            if (depth === 0) return i
            depth--
          }
          // Type arguments (`new Map<string, number>()`) hold commas too.
          else if (ch === '<' && /[\w$]/.test(s[i - 1] ?? '')) angle++
          else if (ch === '>' && angle > 0 && s[i - 1] !== '=') angle--
          else if (ch === ',' && depth === 0 && angle === 0) return i
        }
        return s.length
      }
      const stripDefaults = (s: string): string => {
        let result = ''
        let inStr: 'single' | 'double' | 'template' | null = null
        let escaped = false
        for (let i = 0; i < s.length; i++) {
          const ch = s[i]
          if (inStr) {
            if (escaped) escaped = false
            else if (ch === '\\') escaped = true
            else if (ch === CLOSE[inStr]) inStr = null
            result += ch
            continue
          }
          if (QUOTES[ch]) inStr = QUOTES[ch]
          else if (isAssignment(s, i)) {
            i = skipDefault(s, i + 1) - 1
            continue
          }
          result += ch
        }
        return result
      }

      const withoutDefaults = stripDefaults(raw)

      // Strip TypeScript type annotations while respecting nested structures
      // Example: 'data: Array<{ line: number, message: string }>' -> 'data'
      const stripTypes = (s: string): string => {
        let result = ''
        let i = 0
        const brackets: string[] = []
        while (i < s.length) {
          const ch = s[i]

          if (ch === '{' || ch === '[' || ch === '(') brackets.push(ch)
          else if (ch === '}' || ch === ']' || ch === ')') brackets.pop()

          // Types are skipped whole below, so a brace seen here opens a
          // destructuring pattern. Its colon renames a property (`{ a: b }`)
          // or opens a nested pattern (`{ a: { b } }`): the names come after it
          // and the key before it is not one.
          if (ch === ':' && brackets.at(-1) === '{') {
            result = result.replace(/(?:[$\w]+|'[^']*'|"[^"]*"|\[[^\]]*\])\s*$/, '')
            i++
            continue
          }

          // Found a type annotation
          if (ch === ':') {
            // Skip the colon and whitespace
            i++
            while (i < s.length && /\s/.test(s[i])) i++

            // Skip the type annotation by tracking bracket/angle depth
            let depth = 0
            let angleDepth = 0
            let inStr: 'single' | 'double' | 'template' | null = null
            let escaped = false

            while (i < s.length) {
              const c = s[i]

              if (escaped) {
                escaped = false
                i++
                continue
              }

              if (c === '\\' && inStr) {
                escaped = true
                i++
                continue
              }

              if (!inStr) {
                if (c === '\'') {
                  inStr = 'single'
                }
                else if (c === '"') {
                  inStr = 'double'
                }
                else if (c === '`') {
                  inStr = 'template'
                }
                else if (c === '<') {
                  angleDepth++
                }
                // The `>` of a function type's `=>` closes no type argument.
                else if (c === '>' && s[i - 1] !== '=') {
                  angleDepth--
                }
                else if (c === '(' || c === '{' || c === '[') {
                  depth++
                }
                else if (c === ')' || c === '}' || c === ']') {
                  if (depth > 0)
                    depth--
                  else break // End of parameter list
                }
                else if (c === ',' && depth === 0 && angleDepth === 0) {
                  // Found comma at top level - end of this parameter's type
                  break
                }
              }
              else {
                if ((inStr === 'single' && c === '\'')
                  || (inStr === 'double' && c === '"')
                  || (inStr === 'template' && c === '`')) {
                  inStr = null
                }
              }

              i++
            }
            continue
          }

          result += ch
          i++
        }
        return result
      }

      const cleaned = stripTypes(withoutDefaults)
      return cleaned.split(/[^$\w]+/).filter(name => name && name !== 'undefined')
    }
    /*
     * Whether a signature that ends here has no body - a TypeScript overload
     * declaration, or an ambient/interface method.
     *
     * `findBodyRange` scans forward for the next `{`, and an overload has none
     * of its own, so it used to find the IMPLEMENTATION's body and check the
     * overload's parameters against it. An overload's parameter names do not
     * have to match the implementation's - that is the whole point of an
     * overload - so any name that differed was reported as unused, on a
     * signature that has no body to use anything in. TypeScript never reports
     * these, and neither should this.
     *
     * The signal is what comes between the closing paren and that `{`: if a new
     * declaration starts first, the `{` belongs to it and not to us.
     */
    const signatureHasNoBody = (closeLine: number, closeCol: number): boolean => {
      const startsDeclaration = /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\b|class\b|const\b|let\b|var\b|interface\b|type\b)/

      for (let ln = closeLine; ln < lines.length; ln++) {
        const text = ln === closeLine ? lines[ln].slice(closeCol + 1) : lines[ln]
        const code = text.replace(/\/\/.*$/, '')

        /*
         * The next declaration beginning, checked BEFORE the brace, because
         * that line usually contains one - the implementation's own body, or
         * even a default like `p: Opts = {}` in its parameter list. Reading
         * that brace as "our body opened" is what let the overload through.
         * A line that starts a declaration cannot be a continuation of our
         * return type, so reaching one means our signature ended unterminated.
         */
        if (ln !== closeLine && startsDeclaration.test(code))
          return true
        // Our own body opened: there IS one.
        if (code.includes('{'))
          return false
        // An explicit terminator: there is not.
        if (code.includes(';'))
          return true
      }

      return true
    }

    const findBodyRange = (startLine: number, startColFrom?: number, knownOpenCol?: number): { from: number, to: number, openCol: number } | null => {
      // `=> {` already identifies a block, so its comparisons and nested
      // expressions must never be interpreted as return-type annotations.
      let openCol = knownOpenCol ?? 0
      let openFound = knownOpenCol !== undefined
      let depth = openFound ? 1 : 0
      // Persistent state for multi-line return type annotation detection
      let bodyBraceDepth = 0
      let bodySawBracePair = false
      let bodyAngleDepth = 0
      let bodyInStr: 'single' | 'double' | 'template' | null = null
      let bodyEsc = false
      let isFirstSearchLine = true
      let lastNonWhitespaceBeforeBrace = '' // Tracks char before first '{' to detect object return types
      // Persistent string/template state for the depth-tracking second pass (must survive across lines)
      let depthInSingle = false
      let depthInDouble = false
      const depthTmplStack: number[] = [] // -1 = in template body, >= 0 = in ${} expr with that brace depth
      let depthEscaped = false
      for (let ln = startLine; ln < lines.length; ln++) {
        // The shared lexer already distinguishes nested-template URLs from
        // comments. Re-scanning raw `https://` with a single quote state cuts
        // off the closing template and makes a real function look bodyless.
        const s = executableLines[ln]

        // Strip comments from this line before processing.
        // Skip when inside a multi-line template body — `//` in template content
        // (e.g., URLs like https://) is literal text, not a JS comment.
        let lineToProcess = s
        const inMultiLineTmplBody = depthTmplStack.length > 0 && depthTmplStack[depthTmplStack.length - 1] === -1
        let commentIdx = -1
        let inStr: 'single' | 'double' | 'template' | null = null
        let esc = false
        if (!inMultiLineTmplBody)
          for (let i = 0; i < s.length - 1; i++) {
          const c = s[i]
          const next = s[i + 1]

          if (esc) {
            esc = false
            continue
          }
          if (c === '\\' && inStr) {
            esc = true
            continue
          }
          if (!inStr) {
            if (c === '\'') {
              inStr = 'single'
            }
            else if (c === '"') {
              inStr = 'double'
            }
            else if (c === '`') {
              inStr = 'template'
            }
            else if (c === '/' && next === '/') {
              commentIdx = i
              break
            }
          }
          else {
            if ((inStr === 'single' && c === '\'')
              || (inStr === 'double' && c === '"')
              || (inStr === 'template' && c === '`')) {
              inStr = null
            }
          }
        }
        if (commentIdx >= 0) {
          lineToProcess = s.slice(0, commentIdx)
        }

        // Also strip regex literals to avoid matching braces inside regex patterns
        const stripRegexFromLine = (str: string): string => {
          let result = ''
          let i = 0
          let inString: 'single' | 'double' | 'template' | null = null
          let escaped = false
          while (i < str.length) {
            const ch = str[i]
            if (escaped) {
              escaped = false
              result += ch
              i++
              continue
            }
            if (ch === '\\' && inString) {
              escaped = true
              result += ch
              i++
              continue
            }
            if (!inString) {
              if (ch === '\'') {
                inString = 'single'
              }
              else if (ch === '"') {
                inString = 'double'
              }
              else if (ch === '`') {
                inString = 'template'
              }
              else if (ch === '/') {
                if (scannerStartsRegex(str, i)) {
                  // Preserve offsets while skipping the complete pattern.
                  const regexStart = i
                  let inClass = false
                  i++ // skip opening /
                  while (i < str.length) {
                    if (str[i] === '\\') {
                      i += 2
                      continue
                    }
                    if (str[i] === '[') inClass = true
                    else if (str[i] === ']') inClass = false
                    if (str[i] === '/' && !inClass) {
                      i++ // skip closing /
                      while (i < str.length && /[gimsuvy]/.test(str[i])) {
                        i++
                      }
                      break
                    }
                    i++
                  }
                  result += ' '.repeat(Math.min(i, str.length) - regexStart)
                  continue
                }
              }
            }
            else {
              if ((inString === 'single' && ch === '\'')
                || (inString === 'double' && ch === '"')
                || (inString === 'template' && ch === '`')) {
                inString = null
              }
            }
            result += ch
            i++
          }
          return result
        }
        if (!inMultiLineTmplBody)
          lineToProcess = stripRegexFromLine(lineToProcess)

        let startIdx = ln === startLine && knownOpenCol !== undefined ? knownOpenCol + 1 : 0
        if (!openFound) {
          // Find function body '{' outside of strings and angle brackets
          // Handle return type annotations like ': { text: string }' by tracking brace pairs
          // State is persisted across lines to handle multi-line return types
          let foundIdx = -1
          let searchStart = isFirstSearchLine ? (typeof startColFrom === 'number' ? startColFrom : 0) : 0
          isFirstSearchLine = false
          // If searchStart is past lineToProcess (can happen when regex stripping shortens the line),
          // find => in the processed line and search from there instead
          if (searchStart >= lineToProcess.length) {
            const arrowInProcessed = lineToProcess.indexOf('=>')
            searchStart = arrowInProcessed >= 0 ? arrowInProcessed + 2 : 0
          }
          for (let i = searchStart; i < lineToProcess.length; i++) {
            const c = lineToProcess[i]
            if (bodyEsc) {
              bodyEsc = false
              continue
            }
            if (c === '\\' && bodyInStr) {
              bodyEsc = true
              continue
            }
            if (!bodyInStr) {
              // Track last non-whitespace char before first '{' at depth 0
              // Exclude '{' and '}' themselves so the tracker captures the char BEFORE a brace
              if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r' && c !== '{' && c !== '}' && bodyBraceDepth === 0) {
                lastNonWhitespaceBeforeBrace = c
              }
              if (c === '\'') {
                bodyInStr = 'single'
              }
              else if (c === '"') {
                bodyInStr = 'double'
              }
              else if (c === '`') {
                bodyInStr = 'template'
              }
              // A generic's brackets can only be open outside braces: inside
              // one, `<` and `>` are an object type's own generics (balanced
              // within it) or the body's shifts and comparisons. Counting the
              // body's `n << 1` left two angles open, so the line's real body
              // read as an unfinished return type, the body was never found,
              // and every parameter looked unused.
              else if (c === '<' && bodyBraceDepth === 0) {
                bodyAngleDepth++
              }
              else if (c === '>' && bodyBraceDepth === 0) {
                bodyAngleDepth = Math.max(0, bodyAngleDepth - 1)
              }
              else if (c === '{') {
                // Track braces even inside angle brackets for return type annotations
                if (bodyBraceDepth === 0) {
                  // Found a '{' at depth 0
                  //
                  // Having seen one brace pair is not enough to call this the
                  // body: a union of object types has several, and the ones
                  // after the first are still the return type. What separates
                  // them is the character in front - a type operator continues
                  // the annotation, anything else starts the body.
                  //
                  //   ): { ok: true, value: T } | { ok: false, error: string } {
                    //                              ^ union, not the body        ^ body
                    //
                    // Taking the union's second object as the body made the whole
                    // function read as empty, so every parameter looked unused -
                    // and the autofix then renamed them to `_name` while leaving
                    // the body referring to `name`, which does not compile.
                    if (bodySawBracePair && bodyAngleDepth === 0 && !TYPE_CONTINUATION.has(lastNonWhitespaceBeforeBrace)) {
                      foundIdx = i
                      break
                    }
                    // This is the first '{' - could be inside return type or function body
                  }
                  bodyBraceDepth++
                }
                else if (c === '}') {
                  if (bodyBraceDepth > 0) {
                    bodyBraceDepth--
                    if (bodyBraceDepth === 0) {
                      // We've closed a brace pair (likely in return type annotation)
                      bodySawBracePair = true
                      // Recorded because the tracker above skips braces, and
                      // without this the character in front of the next candidate
                      // is whatever preceded the pair - the union's `|`, forever.
                      lastNonWhitespaceBeforeBrace = '}'
                    }
                  }
                }
              }
              else {
                if ((bodyInStr === 'single' && c === '\'')
                  || (bodyInStr === 'double' && c === '"')
                  || (bodyInStr === 'template' && c === '`')) {
                  bodyInStr = null
                }
              }
            }
            // If we didn't find it with the brace pair logic:
            // - If inside a brace pair AND the '{' directly followed ':' (object return type), continue to next line
            // - Otherwise, use the first '{' on this line (common case: no return type)
            if (foundIdx === -1) {
              /*
             * An unclosed `<` means the return type is still open, whatever
             * else this line contained.
             *
             * A union written across lines inside a generic closes each of its
             * object types on the line it opens:
             *
             *     ): Promise<
             *       | { ok: true, value: T }
             *       | { ok: false, reason: string }
             *     > {
             *
             * so by the end of the second line the brace depth is back to zero
             * and the fallback below took that line's `{` for the body. The
             * body then read as one union member, every parameter looked
             * unused, and `--fix` renamed them while the real body still used
             * them.
             */
              if (bodyAngleDepth > 0)
                continue

              if (bodyBraceDepth > 0 && TYPE_CONTINUATION.has(lastNonWhitespaceBeforeBrace)) {
                // An open brace that began the return type, still unclosed when
                // the line ended: a multi-line object type. Keep reading.
                //
                // The test used to be `=== ':'` alone, which covered `): {` and
                // missed `): Promise<{`. Falling through on that one took the
                // generic's own brace for the body, so the body read as the
                // annotation, every parameter looked unused, and `--fix` renamed
                // them out from under the code that used them.
                continue
              }
              // No brace pair in progress, find the first '{' (common case: no
              // return type annotation) outside a string. This pass keeps its
              // own string state: `bodyInStr` describes the end of the line,
              // so the `{` of a template literal type's `${...}` - as in
              // `): `team:${string}` {` - read as the body, which then ended
              // at its `}` and left every parameter looking unused.
              let fallbackInStr: '\'' | '"' | '`' | null = null
              for (let i = searchStart; i < lineToProcess.length; i++) {
                const c = lineToProcess[i]
                if (fallbackInStr) {
                  if (c === '\\')
                    i++
                  else if (c === fallbackInStr)
                    fallbackInStr = null
                  continue
                }
                if (c === '\'' || c === '"' || c === '`') {
                  fallbackInStr = c
                  continue
                }
                if (c === '{') {
                  foundIdx = i
                  break
                }
              }
            }
            if (foundIdx === -1)
              continue
            openFound = true
            depth = 1
            startIdx = foundIdx + 1
            openCol = foundIdx
            startLine = ln // Update startLine to where body '{' was actually found
          }
          // Track string state to skip braces inside strings and template literals.
          // Template literals with ${} expressions need stack-based tracking because
          // nested templates (e.g., `${cond ? `inner` : ''}`) require knowing the
          // brace depth at each nesting level.
          // NOTE: State persists across lines via depthInSingle/depthInDouble/depthTmplStack/depthEscaped
          // which are declared before the outer loop.
          for (let k = startIdx; k < lineToProcess.length; k++) {
            const ch = lineToProcess[k]

            if (depthEscaped) {
              depthEscaped = false
              continue
            }

            const inTmplBody = depthTmplStack.length > 0 && depthTmplStack[depthTmplStack.length - 1] === -1
            const inTmplExpr = depthTmplStack.length > 0 && depthTmplStack[depthTmplStack.length - 1] >= 0

            if (ch === '\\' && (depthInSingle || depthInDouble || inTmplBody)) {
              depthEscaped = true
              continue
            }

            if (depthInSingle) {
              // eslint-disable-next-line style/max-statements-per-line
              if (ch === '\'') depthInSingle = false
              continue
            }
            if (depthInDouble) {
              // eslint-disable-next-line style/max-statements-per-line
              if (ch === '"') depthInDouble = false
              continue
            }

            if (inTmplBody) {
              // eslint-disable-next-line style/max-statements-per-line
              if (ch === '`') { depthTmplStack.pop() }
              else if (ch === '$' && k + 1 < lineToProcess.length && lineToProcess[k + 1] === '{') {
                // eslint-disable-next-line style/max-statements-per-line
                depthTmplStack[depthTmplStack.length - 1] = 0
                // eslint-disable-next-line style/max-statements-per-line
                k++ // skip the {
                }
                continue
              }

              if (inTmplExpr) {
                if (ch === '/') {
                  if (scannerStartsRegex(lineToProcess, k)) {
                    k++
                    while (k < lineToProcess.length) {
                      if (lineToProcess[k] === '\\') {
                        k += 2
                        continue
                      }
                      if (lineToProcess[k] === '/') {
                        while (k + 1 < lineToProcess.length && /[gimsuvy]/.test(lineToProcess[k + 1])) {
                          k++
                        }
                        break
                      }
                      k++
                    }
                    continue
                  }
                }
                if (ch === '`') {
                  depthTmplStack.push(-1)
                  continue
                }
                if (ch === '\'') {
                  depthInSingle = true
                  continue
                }
                if (ch === '"') {
                  depthInDouble = true
                  continue
                }
                if (ch === '{') {
                  depthTmplStack[depthTmplStack.length - 1]++
                  continue
                }
                if (ch === '}') {
                  if (depthTmplStack[depthTmplStack.length - 1] > 0) {
                    depthTmplStack[depthTmplStack.length - 1]--
                  }
                  else {
                    depthTmplStack[depthTmplStack.length - 1] = -1 // back to template body
                  }
                }
                continue
              }

              // Outside any string/template
              if (ch === '\'') { depthInSingle = true }
              else if (ch === '"') { depthInDouble = true }
              else if (ch === '`') { depthTmplStack.push(-1) }
              else if (ch === '{') { depth++ }
              else if (ch === '}') {
                depth--
                if (depth === 0)
                  return { from: startLine, to: ln, openCol }
              }
            }
          }
          return null
        }
        const collectArrowExpressionBody = (startLine: number, arrowCol: number): string => {
          const state = {
            parenDepth: 0,
            braceDepth: 0,
            bracketDepth: 0,
            inTemplate: false,
          }
          const updateState = (text: string): void => {
            for (let k = 0; k < text.length; k++) {
              const ch = text[k]
              if (ch === '`')
                state.inTemplate = !state.inTemplate
              else if (ch === '(')
                state.parenDepth++
              else if (ch === ')')
                state.parenDepth--
              else if (ch === '{')
                state.braceDepth++
              else if (ch === '}')
                state.braceDepth--
              else if (ch === '[')
                state.bracketDepth++
              else if (ch === ']')
                state.bracketDepth--
            }
          }
          const isOpen = (): boolean =>
          state.parenDepth > 0 || state.braceDepth > 0 || state.bracketDepth > 0 || state.inTemplate
          const endsWithContinuation = (text: string): boolean =>
          /(?:\?|:|\.|,|&&|\|\||\?\?|\+|-|\*|\/|%|\*\*)$/.test(text.trimEnd())
          const startsWithContinuation = (text: string): boolean =>
          /^(?:\?|:|\.|,|&&|\|\||\?\?|\+|-|\*|\/|%|\*\*)/.test(text.trimStart())

          let bodyText = lines[startLine].slice(arrowCol + 2)
          updateState(bodyText)
          // Whether bodyText.trim() is non-empty, kept up to date as lines are
          // appended instead of trimming the whole growing body every time.
          let bodyHasContent = bodyText.trim() !== ''

          let nextLine = startLine + 1
          while (nextLine < lines.length) {
            const previousLine = nextLine === startLine + 1 ? bodyText : lines[nextLine - 1]
            const shouldContinue = !bodyHasContent
              || isOpen()
              || endsWithContinuation(previousLine)
              || startsWithContinuation(lines[nextLine])

            if (!shouldContinue)
              break

            bodyText += `\n${lines[nextLine]}`
            bodyHasContent ||= lines[nextLine].trim() !== ''
            updateState(lines[nextLine])
            nextLine++
          }

          return bodyText
        }

        // Multi-line template literal state tracking for main processing loop.
        // Persists across lines to correctly mask generated code inside template body content.
        const mainTmplStack: number[] = [] // -1 = in template body, >= 0 = in ${} expr with that brace depth
        let mainInSingle = false
        let mainInDouble = false
        let mainEscaped = false

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i]

          // Skip comment-only lines
          if (/^\s*\/\//.test(line))
          continue

          // Skip lines that start inside a template literal body — that's
          // generated code (e.g. injected <script> blobs), not real TS, and
          // a `function(a)` pattern there is not a real declaration whose
          // parameter we can analyze for usage.
          if (lineStartsInTemplate[i])
            continue

          // Strip inline comments for processing (but keep original line for column reporting)
          // Need to be careful not to strip // inside strings or regex literals
          let codeOnly = line
          // Find // that's outside of strings and regex
          let inStr: 'single' | 'double' | 'template' | null = null
          let inRegex = false
          let escaped = false
          for (let idx = 0; idx < line.length - 1; idx++) {
            const ch = line[idx]
            const next = line[idx + 1]

            if (escaped) {
              escaped = false
              continue
            }

            if (ch === '\\' && (inStr || inRegex)) {
              escaped = true
              continue
            }

            if (!inStr && !inRegex) {
              if (ch === '\'') {
                inStr = 'single'
              }
              else if (ch === '"') {
                inStr = 'double'
              }
              else if (ch === '`') {
                inStr = 'template'
              }
              else if (ch === '/') {
                // Check if this is a regex or a comment
                // Regex can appear after: = ( [ { , : ; ! & | ? or at start of line
                if (scannerStartsRegex(line, idx)) {
                  inRegex = true
                }
                else if (next === '/') {
                  codeOnly = line.slice(0, idx)
                  break
                }
              }
            }
            else if (inStr) {
              if ((inStr === 'single' && ch === '\'')
                || (inStr === 'double' && ch === '"')
                || (inStr === 'template' && ch === '`')) {
                inStr = null
              }
            }
            else if (inRegex && ch === '/') {
              inRegex = false
            }
          }

          // Also strip regex literals to avoid matching => inside regex patterns
          // Use the same helper function from linter.ts
          // Every mask below keeps the line's length: the parameter check
          // finds `function` in the cleaned line and its `(` in the real one,
          // so a shorter cleaned line pointed at an earlier `(` (a `.then(`),
          // read the whole callback as its parameter list, and `--fix`
          // renamed used names (craft's bridge lost `r`, `o` and `manifest`).
          const stripRegex = (str: string): string => {
            let result = ''
            let i = 0
            while (i < str.length) {
              if (str[i] === '/') {
                if (scannerStartsRegex(str, i)) {
                  const start = i
                  i++ // skip opening /
                  while (i < str.length) {
                    if (str[i] === '\\') {
                      i += 2
                      continue
                    }
                    if (str[i] === '/') {
                      i++ // skip closing /
                      while (i < str.length && /[gimsuvy]/.test(str[i])) {
                        i++
                      }
                      break
                    }
                    i++
                  }
                  result += ' '.repeat(Math.min(i, str.length) - start)
                  continue
                }
              }
              result += str[i]
              i++
            }
            return result
          }
          const codeNoRegex = stripRegex(codeOnly)
          // Also strip string contents to avoid matching keywords inside strings (e.g., 'no-empty-function')
          const blank = (literal: string): string => `${literal[0]}${' '.repeat(literal.length - 2)}${literal[literal.length - 1]}`
          let codeClean = codeNoRegex.replace(/'(?:[^'\\]|\\.)*'/g, blank).replace(/"(?:[^"\\]|\\.)*"/g, blank)
          // Mask template literal body content using stack-based tracking that persists across lines.
          // Content inside ${} expressions is preserved (it's real code), body content is masked.
          // This handles both single-line and multi-line templates correctly, including nested templates.
          // Outside every string and template, a line without a quote or a
          // backtick passes through the loop below unchanged; skip it.
          const plainLine = !mainEscaped && !mainInSingle && !mainInDouble && mainTmplStack.length === 0
            && !codeClean.includes('`') && !codeClean.includes('\'') && !codeClean.includes('"')
          if (!plainLine) {
            let masked = ''
            for (let ci = 0; ci < codeClean.length; ci++) {
              const ch = codeClean[ci]

              if (mainEscaped) {
                mainEscaped = false
                const inBody = mainTmplStack.length > 0 && mainTmplStack[mainTmplStack.length - 1] === -1
                masked += inBody ? ' ' : ch
                continue
              }

              const inBody = mainTmplStack.length > 0 && mainTmplStack[mainTmplStack.length - 1] === -1
              const inExpr = mainTmplStack.length > 0 && mainTmplStack[mainTmplStack.length - 1] >= 0

              if (ch === '\\' && (mainInSingle || mainInDouble || inBody)) {
                mainEscaped = true
                masked += inBody ? ' ' : ch
                continue
              }

              if (mainInSingle) {
                if (ch === '\'') mainInSingle = false
                masked += ch
                continue
              }

              if (mainInDouble) {
                if (ch === '"') mainInDouble = false
                masked += ch
                continue
              }

              // Inside template body (literal content — not real code)
              if (inBody) {
                if (ch === '`') {
                  mainTmplStack.pop()
                }
                else if (ch === '$' && ci + 1 < codeClean.length && codeClean[ci + 1] === '{') {
                  mainTmplStack[mainTmplStack.length - 1] = 0
                  masked += '  '
                  ci++
                }
                else {
                  masked += ' '
                }
                continue
              }

              // Inside ${} expression (real code inside template)
              if (inExpr) {
                if (ch === '`') {
                  mainTmplStack.push(-1)
                  masked += ' '
                }
                else if (ch === '\'') {
                  mainInSingle = true
                  masked += ch
                }
                else if (ch === '"') {
                  mainInDouble = true
                  masked += ch
                }
                else if (ch === '{') {
                  mainTmplStack[mainTmplStack.length - 1]++
                  masked += ch
                }
                else if (ch === '}') {
                  if (mainTmplStack[mainTmplStack.length - 1] > 0) {
                    mainTmplStack[mainTmplStack.length - 1]--
                    masked += ch
                  }
                  else {
                    mainTmplStack[mainTmplStack.length - 1] = -1
                    masked += ' '
                  }
                }
                else {
                  masked += ch
                }
                continue
              }

              // Outside any template/string
              if (ch === '`') {
                mainTmplStack.push(-1)
                masked += ' '
              }
              else if (ch === '\'') {
                mainInSingle = true
                masked += ch
              }
              else if (ch === '"') {
                mainInDouble = true
                masked += ch
              }
              else {
                masked += ch
              }
            }
            codeClean = masked
          }

          // function declarations or expressions
          const functionCode = executableLines[i]
          const m = functionCode.match(/\bfunction\b/)
          if (m) {
            // Skip known complex functions with deep nesting that cause false positives
            if (line.includes('function scanContent') || line.includes('function findMatching')) {
              continue
            }
            // Skip 'function' used as a property name in destructuring: { function: value }
            const afterFunc = functionCode.slice(m.index! + 8).trimStart()
            if (afterFunc.startsWith(':')) {
              continue
            }
            // Skip property access — `obj.function` / `obj?.function` is not a declaration.
            const beforeFunc = functionCode.slice(0, m.index!).trimEnd()
            if (beforeFunc.endsWith('.') || beforeFunc.endsWith('?.')) {
              continue
            }
            // Find the opening ( for parameters
            const funcIdx = m.index!
            const openParenIdx = line.indexOf('(', funcIdx)
            if (openParenIdx === -1)
              continue

            // Find matching closing ) by counting parentheses - may span multiple lines
            let depth = 0
            let closeParenIdx = -1
            let closeParenLine = i
            let paramStr = ''

            // Start from the opening parenthesis
            for (let ln = i; ln < lines.length; ln++) {
              const searchLine = ln === i ? lines[ln] : lines[ln]
              const startIdx = ln === i ? openParenIdx : 0

              for (let k = startIdx; k < searchLine.length; k++) {
                if (searchLine[k] === '(') {
                  depth++
                }
                else if (searchLine[k] === ')') {
                  depth--
                  if (depth === 0) {
                    closeParenIdx = k
                    closeParenLine = ln
                    // Collect parameter text across all lines
                    if (i === ln) {
                      // Single line function
                      paramStr = line.slice(openParenIdx + 1, closeParenIdx)
                    }
                    else {
                      // Multi-line function - collect all parameter text
                      paramStr = line.slice(openParenIdx + 1) // rest of first line
                      for (let j = i + 1; j < ln; j++) {
                        paramStr += ` ${lines[j]}` // middle lines
                      }
                      paramStr += ` ${searchLine.slice(0, closeParenIdx)}` // last line up to )
                    }
                    break
                  }
                }
              }
              if (closeParenIdx !== -1)
                break
            }

            if (closeParenIdx === -1)
              continue

            // An overload declaration has no body of its own, so there is nothing
            // its parameters could be used in. See `signatureHasNoBody`.
            if (signatureHasNoBody(closeParenLine, closeParenIdx))
              continue

            // Extract parameters from the collected parameter string
            const params = getParamNames(paramStr)
            // Start searching for function body after the closing parenthesis to avoid matching braces in type annotations
            // Use closeParenLine since the closing ) might be on a different line
            const bodyRange = findBodyRange(closeParenLine, closeParenIdx)
            // Get body text starting from the line after opening '{' to avoid matching parameter declarations
            let bodyText = ''
            if (bodyRange) {
              // If body is on the same line as the closing paren, get content after '{'
              if (bodyRange.from === closeParenLine) {
                const bodyStartLine = lines[bodyRange.from]
                const braceIdx = bodyRange.openCol
                const restOfFirstLine = braceIdx >= 0 ? bodyStartLine.slice(braceIdx + 1) : ''
                if (bodyRange.to > bodyRange.from) {
                  bodyText = `${restOfFirstLine}\n${lines.slice(bodyRange.from + 1, bodyRange.to + 1).join('\n')}`
                }
                else {
                  bodyText = restOfFirstLine
                }
              }
              else {
                bodyText = lines.slice(bodyRange.from, bodyRange.to + 1).join('\n')
              }
            }
            for (const name of params) {
              if (!name || argIgnoreRe.test(name) || name === 'undefined')
                continue
              const re = new RegExp(`(?<![$\\w])${escapeRegex(name)}(?![$\\w])`, 'g')
              if (!re.test(bodyText)) {
                issues.push({ filePath: ctx.filePath, line: i + 1, column: Math.max(1, line.indexOf(name) + 1), ruleId: 'pickier/no-unused-vars', message: `'${name}' is defined but never used (function parameter). Allowed unused args must match pattern: ${argsIgnorePattern}`, severity: 'error' })
              }
            }
            continue
          }

          // arrow functions (parenthesized params) - match patterns like: const f = (a,b) => ..., or standalone (a,b) => ...
          // Find arrow first, then work backwards to find the parameters
          const arrowIdx = executableLines[i].indexOf('=>')
          if (arrowIdx !== -1 && codeClean.includes('=>')) {
            // Work backwards from => to find the closing ) of parameters
            let closeParenIdx = -1
            for (let k = arrowIdx - 1; k >= 0; k--) {
              const ch = line[k]
              if (ch === ')') {
                closeParenIdx = k
                break
              }
              // Skip whitespace and type annotations (colon followed by type)
              if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== ':' && ch !== '>' && !/\w/.test(ch)) {
                break
              }
            }

            // Only process if we found a closing paren (otherwise let single-param handler deal with it)
            if (closeParenIdx !== -1) {
              // Now find the matching opening (
                let openParenIdx = -1
                let depth = 1
                for (let k = closeParenIdx - 1; k >= 0; k--) {
                  const ch = line[k]
                  if (ch === ')') {
                    depth++
                  }
                  else if (ch === '(') {
                    depth--
                    if (depth === 0) {
                      openParenIdx = k
                      break
                    }
                  }
                }

                if (openParenIdx !== -1) {
                  // Check if there's a colon or angle bracket before the opening paren (type signature vs function)
                  // Look backwards from opening paren to find if this is a type annotation
                  // Continue past commas to find `<` for generics like Map<string, (...args) => any>
                  // Continue past balanced nested parens (for `: boolean | ((args) => T)`)
                  // and past type-union/intersection markers `|` `&`.
                  let isTypeSignature = false
                  let angleDepthBack = 0
                  let parenDepthBack = 0
                  for (let k = openParenIdx - 1; k >= 0; k--) {
                    const ch = line[k]
                    if (ch === '>') {
                      angleDepthBack++
                      continue
                    }
                    if (ch === '<') {
                      if (angleDepthBack > 0) {
                        angleDepthBack--
                        continue
                      }
                      if (parenDepthBack <= 0) {
                        isTypeSignature = true
                        break
                      }
                      continue
                    }
                    /*
               * `<= 0` rather than `=== 0`, and the difference is a whole shape
               * of TypeScript: `header?: ((name: string) => string) | undefined`.
               * Walking back from that inner `(` crosses the wrapping `(` first,
               * which takes the depth to -1, and the colon that proves this is a
               * type annotation is on the other side of it. Requiring depth 0
               * meant the colon was never seen, the function type read as a
               * value arrow, and its parameter - a name that is documentation in
               * a type position and cannot be "used" by anything - was reported
               * as unused. Negative depth means we are outside an enclosing
               * paren, which is exactly where the annotation lives; positive
               * depth means we are inside a balanced inner group, where a colon
               * could belong to a ternary instead.
               */
                    if (ch === ':' && angleDepthBack === 0 && parenDepthBack <= 0) {
                      isTypeSignature = true
                      break
                    }
                    if (angleDepthBack > 0)
                      continue
                    // Continue past commas to check if we're inside a generic type parameter
                    if (ch === ',')
                      continue
                    // Walk through nested parens. When we descend BELOW the
                    // starting depth (parenDepthBack goes negative), we're
                    // looking at characters BEFORE an enclosing `(`. We keep
                    // walking — the type-context check just needs to find a
                    // marker like `:`, `|`, `&`, `<` somewhere.
                    if (ch === ')') {
                      parenDepthBack++
                      continue
                    }
                    if (ch === '(') {
                      parenDepthBack--
                      continue
                    }
                    // Type-union / intersection markers — strong signal we're in
                    // a type context like `string | (...) => T`.
                    if (ch === '|' || ch === '&') {
                      isTypeSignature = true
                      break
                    }
                    // Stop at these characters that indicate we've gone too far
                    // into a value context (only at our starting depth, not inside
                    // a balanced inner paren).
                    if (ch === '=' || ch === '{' || ch === '[') {
                      if (parenDepthBack >= 0)
                        break
                      continue
                    }
                    // Skip whitespace, identifiers, and dots (for dotted type names)
                    if (ch !== ' ' && ch !== '\t' && !/[\w.]/.test(ch)) {
                      if (parenDepthBack >= 0)
                        break
                    }
                  }

                  // Three more type-signature contexts the backward scan above
                  // doesn't catch on its own:
                  //
                  // 1. `type Foo = (x: T) => U` / `export type Foo = ...`
                  //    The walk back stops at `=` before reaching `type`. Detect
                  //    the type-alias prefix on the line directly.
                  //
                  // 2. `(x as (...a: T) => U)(...)` — type assertion wrapping a
                  //    callable. The walk back stops at the outer `(`. Look for
                  //    a `\bas\b` keyword in the slice between the outer `(`
                  //    and the inner one we're inspecting.
                  if (!isTypeSignature) {
                    const beforeParen = line.slice(0, openParenIdx)
                    if (/^\s*(?:export\s+)?(?:declare\s+)?type\s+\w[\w$]*\s*(?:<[^>]*>)?\s*=\s*$/.test(beforeParen)) {
                      isTypeSignature = true
                    }
                    else if (/\bas\s+$/.test(beforeParen)) {
                      isTypeSignature = true
                    }
                    // 3. `new (...args: any[]) => T` (or `abstract new`): a
                    //    constructor type. `new (x) =>` is not a value
                    //    expression, so this holds wherever it appears.
                    else if (/\bnew\s+$/.test(beforeParen)) {
                      isTypeSignature = true
                    }
                  }

                  // Skip type signatures
                  if (isTypeSignature) {
                    continue
                  }

                  // Extract parameter text
                  const paramText = line.slice(openParenIdx + 1, closeParenIdx)

                  // Skip if this is an async arrow function with no parameters
                  if (!(paramText.trim() === '' && line.slice(Math.max(0, openParenIdx - 10), openParenIdx).includes('async'))) {
                    const params = getParamNames(paramText)
                    if (params.length > 0) {
                      let bodyText = ''
                      // Check if there's a function body with braces (not just object literals in the expression)
                      // Function body braces appear immediately after => with only whitespace in between
                      const afterArrow = line.slice(arrowIdx + 2).trimStart()
                      if (afterArrow.startsWith('{')) {
                        const bodyRange = findBodyRange(i, arrowIdx, line.indexOf('{', arrowIdx + 2))
                        // Get body text, avoiding parameter declarations
                        if (bodyRange) {
                          if (bodyRange.from === i) {
                            const bodyStartLine = lines[bodyRange.from]
                            const braceIdx = bodyStartLine.indexOf('{', arrowIdx)
                            const restOfFirstLine = braceIdx >= 0 ? bodyStartLine.slice(braceIdx + 1) : ''
                            if (bodyRange.to > bodyRange.from) {
                              bodyText = `${restOfFirstLine}\n${lines.slice(bodyRange.from + 1, bodyRange.to + 1).join('\n')}`
                            }
                            else {
                              bodyText = restOfFirstLine
                            }
                          }
                          else {
                            bodyText = lines.slice(bodyRange.from, bodyRange.to + 1).join('\n')
                          }
                        }
                      }
                      else {
                        bodyText = collectArrowExpressionBody(i, arrowIdx)
                      }
                      for (const name of params) {
                        if (!name || argIgnoreRe.test(name) || name === 'undefined')
                          continue
                        const re = new RegExp(`(?<![$\\w])${escapeRegex(name)}(?![$\\w])`, 'g')
                        if (!re.test(bodyText)) {
                          issues.push({ filePath: ctx.filePath, line: i + 1, column: Math.max(1, line.indexOf(name) + 1), ruleId: 'pickier/no-unused-vars', message: `'${name}' is defined but never used (function parameter). Allowed unused args must match pattern: ${argsIgnorePattern}`, severity: 'error' })
                        }
                      }
                      continue
                    }
                  }
                }
              }
            }

            // arrow functions (single identifier param without parentheses): x => ... possibly embedded, e.g., arr.map(x=>x)
            {
              const reSingleArrow = /(?:^|[=,:({\s])\s*([$A-Z_][\w$]*)\s*=>/gi
              let match: RegExpExecArray | null
              // eslint-disable-next-line no-cond-assign
              while ((match = reSingleArrow.exec(executableLines[i])) !== null) {
                const name = match[1]
                if (!name || argIgnoreRe.test(name) || name === 'undefined')
                  continue
                // Skip return type annotations like ): ReturnType => or ): string =>
                // When : precedes the identifier and ) precedes the :, it's a return type
                const beforeMatch = executableLines[i].slice(0, match.index + match[0].indexOf(name)).trimEnd()
                if (/\)\s*:$/.test(beforeMatch) || /\)\s*:\s*$/.test(beforeMatch)) {
                  continue
                }
                // A type predicate is a return type too: `(entry): entry is Thing =>`
                // put `Thing` immediately before the arrow, and it was read as a
                // bare-identifier parameter and reported unused. The check above only
                // knew the `): Type =>` form.
                if (/\)\s*:\s*[$A-Z_][\w$]*\s+is$/i.test(beforeMatch)) {
                  continue
                }
                // Also skip if the matched name is a TypeScript keyword used as type
                if (/^(?:string|number|boolean|void|never|any|unknown|object|bigint|symbol|undefined|null)$/.test(name)) {
                  continue
                }
                // The shared lexer preserves offsets while hiding literals.
                // Validate the existing parameter spelling on this executable
                // match, rather than finding an earlier quoted arrow in line.
                const arrowPattern = new RegExp(`(?<![$\\w])${escapeRegex(name)}\\s*=>`)
                if (!arrowPattern.test(match[0]))
                  continue
                const arrowIdx = match.index + match[0].lastIndexOf('=>')
                let bodyText = ''
                // Check if there's a function body with braces (not just object literals in the expression)
                const afterArrow = line.slice(arrowIdx + 2).trimStart()
                if (afterArrow.startsWith('{')) {
                  const bodyRange = findBodyRange(i, arrowIdx, line.indexOf('{', arrowIdx + 2))
                  // Get body text, avoiding parameter declarations
                  if (bodyRange) {
                    if (bodyRange.from === i) {
                      const bodyStartLine = lines[bodyRange.from]
                      const braceIdx = bodyStartLine.indexOf('{', arrowIdx)
                      const restOfFirstLine = braceIdx >= 0 ? bodyStartLine.slice(braceIdx + 1) : ''
                      if (bodyRange.to > bodyRange.from) {
                        bodyText = `${restOfFirstLine}\n${lines.slice(bodyRange.from + 1, bodyRange.to + 1).join('\n')}`
                      }
                      else {
                        bodyText = restOfFirstLine
                      }
                    }
                    else {
                      bodyText = lines.slice(bodyRange.from, bodyRange.to + 1).join('\n')
                    }
                  }
                }
                else {
                  bodyText = collectArrowExpressionBody(i, arrowIdx)
                }
                const useRe = new RegExp(`(?<![$\\w])${escapeRegex(name)}(?![$\\w])`, 'g')
                if (!useRe.test(bodyText)) {
                  issues.push({ filePath: ctx.filePath, line: i + 1, column: Math.max(1, line.indexOf(name) + 1), ruleId: 'pickier/no-unused-vars', message: `'${name}' is defined but never used (function parameter). Allowed unused args must match pattern: ${argsIgnorePattern}`, severity: 'error' })
                }
              }
            }
          }

          return issues
        },

        /**
   * Auto-fix function-parameter issues by prefixing the parameter name
   * with `_` so it matches the configured `argsIgnorePattern` (default
   * `^_`). We deliberately don't auto-fix variable issues — those
   * typically want deletion, which is too risky without scope info.
   *
   * The reported column is unreliable (it comes from `line.indexOf(name)`
   * which can hit a coincidental occurrence in a string literal earlier
   * on the line). We re-find the parameter by pinning the match to a
   * function-parameter context: preceded by `(` or `,` (with optional
   * whitespace), followed by `,`, `)`, `:`, or `=`. This avoids
   * string-literal hits and `let x = ...` style declarations.
   *
   * The rule's `check` already skips lines inside template-literal
   * bodies, so by the time we look at issues here we've already filtered
   * out generated-code false positives.
   */
        fix: (text, ctx) => {
          const issues = noUnusedVarsRule.check(text, ctx)
          if (issues.length === 0)
            return text

          const paramIssues = issues.filter(i => i.message.includes('(function parameter)'))
          if (paramIssues.length === 0)
            return text

          // Pre-compute which lines are suppressed by `// eslint-disable-next-line`
          // / `// pickier-disable-next-line` directives on the line above. The
          // linter normally applies this filter at the issue-collection layer, but
          // when we re-run `check` here we bypass it — so we must do the same
          // filtering ourselves before rewriting code.
          const allSrcLines = text.split(/\r?\n/)
          const disabledLines = new Set<number>()
          const disableNextRe = /(?:eslint|pickier)-disable-next-line\b([^*\n]*)/
          for (let i = 0; i < allSrcLines.length; i++) {
            const m = allSrcLines[i].match(disableNextRe)
            if (!m)
              continue
            const ruleList = m[1].trim()
            // Empty list means "disable all rules" for the next line.
            if (ruleList === ''
              || /\bno-unused-vars\b/.test(ruleList)
              || /\bpickier\/no-unused-vars\b/.test(ruleList)) {
              disabledLines.add(i + 2) // 1-indexed line directly below
            }
          }

          const byLine = new Map<number, Set<string>>()
          for (const issue of paramIssues) {
            if (disabledLines.has(issue.line))
              continue
            const nameMatch = issue.message.match(/^'([^']+)'/)
            if (!nameMatch)
              continue
            const name = nameMatch[1]
            if (name.startsWith('_'))
              continue
            let names = byLine.get(issue.line)
            if (!names) {
              names = new Set()
              byLine.set(issue.line, names)
            }
            names.add(name)
          }
          if (byLine.size === 0)
            return text

          // Never rename inside a template literal - a template that opens and
          // closes on one line has `lineStartsInTemplate` = false, but its contents
          // are still embedded code we shouldn't rewrite - nor inside a string or a
          // comment. Both come from the shared lexer over the whole file, so a
          // backtick or a quote in a comment on some other line cannot shift them.
          const lines = text.split(/\r?\n/)
          const lexed = lexSource(text)
          const lineOffsets: number[] = [0]
          for (let at = 0; at < text.length; at++) {
            if (text[at] === '\n')
              lineOffsets.push(at + 1)
          }
          const protectedAt = (offset: number): boolean =>
          lexed.templates.some(([open, close]) => offset > open && offset < close)
            || lexed.regions.some(region => region.kind !== 'template' && offset >= region.start && offset < region.end)
          const findParamSpans = (line: string, lineOffset: number): Array<[number, number]> => {
            const spans: Array<[number, number]> = []
            // Match balanced (...) parameter lists belonging to functions, methods, or arrows
            let i = 0
            while (i < line.length) {
              if (line[i] === '(' && !protectedAt(lineOffset + i)) {
                let depth = 1
                let j = i + 1
                while (j < line.length && depth > 0) {
                  if (!protectedAt(lineOffset + j)) {
                    if (line[j] === '(') depth++
                    else if (line[j] === ')') depth--
                  }
                  if (depth === 0) break
                  j++
                }
                if (depth === 0) {
                  const before = line.slice(0, i).trimEnd()
                  const after = line.slice(j + 1).trimStart()
                  const isFuncDecl = /\bfunction(?:\s*\*|\s+[$A-Z_][\w$]*)?(?:\s*<[^>]*>)?$/i.test(before)
                  const isArrow = /^(?::\s*[^=>{]+)?=>/.test(after)
                  const isMethod = /(?:^|[\s;{])(?:(?:public|private|protected|static|readonly|override|async|get|set)\s+)*[$A-Z_][\w$]*(?:\s*<[^>]*>)?$/i.test(before)
                    && !/\b(?:if|for|while|switch|catch|with|return|throw|new|typeof|delete|void|await)\s*$/.test(before)
                    && /^(?::\s*[^{=]+)?\{/.test(after)
                  if (isFuncDecl || isArrow || isMethod) {
                    spans.push([i, j + 1])
                    i = j + 1
                    continue
                  }
                }
              }
              i++
            }
            return spans
          }
          let changed = false
          for (const [lineNum, names] of byLine) {
            const lineIdx = lineNum - 1
            const line = lines[lineIdx]
            if (line === undefined)
              continue
            const lineOffset = lineOffsets[lineIdx] ?? 0
            const paramSpans = findParamSpans(line, lineOffset)
            const edits: Array<{ start: number, end: number, name: string }> = []
            for (const name of names) {
              const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
              const re = new RegExp(`(?<=[(,]\\s*)(?<![$\\w])${escaped}(?![$\\w])(?=\\s*[,):=])`, 'g')
              let matchedInSpan = false
              for (const [spanStart, spanEnd] of paramSpans) {
                const slice = line.slice(spanStart, spanEnd)
                re.lastIndex = 0
                let m: RegExpExecArray | null
                // eslint-disable-next-line no-cond-assign
                while ((m = re.exec(slice)) !== null) {
                  const absIdx = spanStart + m.index
                  if (protectedAt(lineOffset + absIdx))
                    continue
                  edits.push({ start: absIdx, end: absIdx + name.length, name })
                  matchedInSpan = true
                }
              }
              if (!matchedInSpan) {
                // Single unparenthesized arrow param: `x => ...`
                const singleRe = new RegExp(`(?<=^|[=,:({\\s])(?<![$\\w])${escaped}(?![$\\w])(?=\\s*=>)`, 'g')
                let m: RegExpExecArray | null
                // eslint-disable-next-line no-cond-assign
                while ((m = singleRe.exec(line)) !== null) {
                  if (protectedAt(lineOffset + m.index))
                    continue
                  edits.push({ start: m.index, end: m.index + name.length, name })
                }
              }
            }
            if (edits.length === 0)
              continue
            edits.sort((a, b) => b.start - a.start)
            let next = line
            for (const e of edits) {
              next = `${next.slice(0, e.start)}_${e.name}${next.slice(e.end)}`
            }
            if (next !== line) {
              lines[lineIdx] = next
              changed = true
            }
          }
          return changed ? lines.join('\n') : text
        },
      }
