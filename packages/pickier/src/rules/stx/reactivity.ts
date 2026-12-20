import type { LintIssue, RuleContext, RuleModule } from '../../types'
import type { ParsedStx, StxBlock, StxTagToken, TextEdit } from './_parser'
import { maskNonCode } from '../../lexer'
import { createPathGlobMatcher } from '../../utils'
import { applyTextEdits, createLineIndex, isInsidePreformatted, parseStx } from './_parser'

const RULE_ID = 'stx/no-inline-dom-access'

const STX_EXT_RE = /\.stx$/i
const BROWSER_CODE_EXT_RE = /\.(?:ts|js|tsx|jsx|mts|mjs|cts|cjs)$/i

export interface NoInlineDomAccessOptions {
  /**
   * Globs, relative to the project root, whose `.ts`/`.js` files are browser
   * code: a store, a composable, anything that runs in the page but lives
   * outside a `.stx` template. Matching files get the same checks a client
   * `<script>` block gets, over the whole file.
   *
   * Lint only — these files are never auto-fixed. The fix for a DOM selector
   * declares a ref signal and stamps `ref="..."` on the element, and a module
   * has no template to stamp.
   *
   * Empty by default, so nothing outside `.stx` is checked unless a project
   * opts in.
   */
  browserGlobs?: string[]
}

function resolveBrowserGlobs(options: unknown): string[] {
  if (!options || typeof options !== 'object')
    return []
  const raw = (options as NoInlineDomAccessOptions).browserGlobs
  if (!Array.isArray(raw))
    return []
  return raw.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
}

/**
 * Whether this rule's options opt any browser-side module in at all.
 *
 * The native engine needs to know: it is handed only TS/JS files and assumes
 * no `stx` rule can apply to one, so without this it would skip the
 * TypeScript pass that runs this rule (`nativePlan` in native.ts).
 */
export function hasBrowserGlobs(options: unknown): boolean {
  return resolveBrowserGlobs(options).length > 0
}

/**
 * Compiling the globs is the expensive part, and a run asks the same question
 * for every file, so keep the last matcher.
 */
let browserMatcher: { key: string, match: (filePath: string) => boolean } | null = null

/**
 * Whether this file is a browser-side module the rule's `browserGlobs` option
 * opts in. Exported because the lint plan gates the whole `stx` plugin to
 * `.stx` files (`shouldRunPlannedRule` in linter.ts), and this rule is the one
 * exception to that.
 */
export function isBrowserSideModule(filePath: string, options: unknown): boolean {
  if (!BROWSER_CODE_EXT_RE.test(filePath))
    return false
  const globs = resolveBrowserGlobs(options)
  if (globs.length === 0)
    return false
  const cwd = process.cwd()
  const key = `${cwd}\0${globs.join('\n')}`
  if (!browserMatcher || browserMatcher.key !== key)
    browserMatcher = { key, match: createPathGlobMatcher(globs, cwd) }
  return browserMatcher.match(filePath)
}

const NON_JS_SCRIPT_TYPES = new Set([
  'application/json',
  'application/ld+json',
  'importmap',
  'speculationrules',
  'text/plain',
  'text/html',
  'text/x-template',
])

function isCustomElementSfc(parsed: ParsedStx): boolean {
  return parsed.blocks.some(b => b.kind === 'script' && b.attrs.component !== undefined)
}

function extractClientJsScriptBlocks(parsed: ParsedStx): StxBlock[] {
  // Files with `<script component>` compile to standalone Web Components
  // (HTMLElement subclasses) without the STX reactive client runtime, so
  // rewriting DOM listeners/selectors there to `useEventListener` / `state`
  // would break them at runtime.
  if (isCustomElementSfc(parsed))
    return []

  return parsed.blocks.filter((b) => {
    if (b.kind !== 'script')
      return false
    if (b.attrs.server !== undefined || b.attrs.src !== undefined || b.attrs.component !== undefined)
      return false
    const type = typeof b.attrs.type === 'string' ? b.attrs.type.trim().toLowerCase() : ''
    if (type && NON_JS_SCRIPT_TYPES.has(type))
      return false
    return b.body.trim().length > 0
  })
}

const STX_STRICT_IGNORE_RE = /(?:\/\/|\/\*)\s*stx-strict-ignore(-next-line)?([^\n*]*)/g

/**
 * Extract only comment text from a JS/TS script body (replacing non-comment
 * characters with spaces while preserving newlines) so `stx-strict-ignore`
 * directives inside string literals are never treated as comments.
 */
function scriptCommentsOnly(code: string): string {
  const out: string[] = Array.from(code, ch => ch === '\n' ? '\n' : ' ')
  let i = 0
  let quote = ''
  while (i < code.length) {
    const ch = code[i]!
    const next = code[i + 1]
    if (quote) {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === quote)
        quote = ''
      i++
      continue
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      quote = ch
      i++
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') {
        out[i] = code[i]!
        i++
      }
      continue
    }
    if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2)
      const stop = end === -1 ? code.length : end + 2
      for (; i < stop; i++)
        out[i] = code[i]!
      continue
    }
    i++
  }
  return out.join('')
}

/**
 * Parse STX's own `// stx-strict-ignore` / `// stx-strict-ignore-next-line`
 * directives in a script body. Maps 1-based line number (within `body`) to a
 * set of suppressed pattern substrings (empty set = suppress all matches on
 * that line).
 */
function parseStxStrictIgnores(body: string): Map<number, Set<string>> {
  const suppressed = new Map<number, Set<string>>()
  if (!body.includes('stx-strict-ignore'))
    return suppressed

  const commentLines = scriptCommentsOnly(body).split('\n')
  const sourceLines = body.split('\n')
  for (let index = 0; index < commentLines.length; index++) {
    const line = commentLines[index]!
    if (!line.includes('stx-strict-ignore'))
      continue
    STX_STRICT_IGNORE_RE.lastIndex = 0
    for (const match of line.matchAll(STX_STRICT_IGNORE_RE)) {
      const nextLine = match[1] === '-next-line'
      const beforeDirective = (sourceLines[index] ?? '').slice(0, match.index ?? 0).trim()
      const targetLine = (nextLine || beforeDirective === '') ? index + 2 : index + 1
      const candidates = (match[2] ?? '').split('--')[0]!.split(/[\s,]+/).filter(Boolean)
      const named = candidates.filter(name => /\w/.test(name))
      if (candidates.length > 0 && named.length === 0)
        continue
      const existing = suppressed.get(targetLine)
      if (existing && existing.size === 0)
        continue
      if (named.length === 0) {
        suppressed.set(targetLine, new Set())
        continue
      }
      if (existing) {
        for (const name of named)
          existing.add(name)
      }
      else {
        suppressed.set(targetLine, new Set(named))
      }
    }
  }
  return suppressed
}

function isStrictIgnored(suppressed: Map<number, Set<string>>, bodyLine: number, label: string): boolean {
  if (suppressed.size === 0)
    return false
  const names = suppressed.get(bodyLine)
  if (!names)
    return false
  if (names.size === 0)
    return true
  for (const name of names) {
    if (label.includes(name))
      return true
  }
  return false
}

/** Whole-file fast pre-filter so clean STX files pay zero parser cost. */
const QUICK_PREFILTER_RE = /\b(?:document|window|history|location)\./

const SAFE_REF_NAME_RE = /^[A-Za-z_$][\w$-]*$/
const JS_IDENTIFIER_RE = /^[A-Za-z_$][\w$]*$/
/** A selector call chained straight into `.addEventListener(`. */
const SELECTOR_LISTENER_CHAIN_RE = /^\s*(?:\?\.|\.)addEventListener\s*\(/
const SIMPLE_ID_SELECTOR_RE = /^#([A-Za-z_][\w:-]*)$/
const SIMPLE_TAG_ID_SELECTOR_RE = /^([A-Za-z][A-Za-z0-9-]*)#([A-Za-z_][\w:-]*)$/
const SIMPLE_CLASS_SELECTOR_RE = /^\.([A-Za-z_-][\w-]*)$/
const SIMPLE_DATA_ATTR_SELECTOR_RE = /^\[(data-[A-Za-z0-9_-]+)(?:=(?:"([^"\\]*)"|'([^'\\]*)'|([A-Za-z0-9_-]+)))?\]$/

/**
 * Words a generated `const <name> = state(...)` must not use: reserved words,
 * and the STX runtime globals / DOM names a shadowing declaration would break.
 */
const UNSAFE_REF_IDENTIFIERS = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if',
  'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package',
  'private', 'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
  'Infinity', 'NaN', 'undefined', 'document', 'window', 'history', 'location', 'globalThis',
  'computed', 'derived', 'effect', 'goBack', 'goForward', 'navigate', 'onDestroy', 'onMount',
  'onMounted', 'onUnmounted', 'reactive', 'ref', 'refresh', 'state', 'useClickOutside',
  'useColorMode', 'useCookie', 'useDark', 'useDocumentVisibility', 'useEventListener', 'useFocus',
  'useHead', 'useLocalStorage', 'useMediaQuery', 'useRef', 'useRoute', 'useScrollLock',
  'useSearchParams', 'useSeoMeta', 'useSessionStorage', 'useStore', 'useTitle', 'watch',
  'watchEffect',
])

/**
 * Turn a template `id` / `class` / `data-*` name into a JS identifier.
 *
 * STX fills a signal from the same-named `ref`, so the `ref="..."` value and
 * the signal's variable name are one and the same string — `save-btn` cannot
 * be both. The ref attribute is ours to choose, so it becomes `saveBtn`.
 */
function toRefIdentifier(name: string): string | null {
  if (!name)
    return null
  const camel = name
    .replace(/[-_:.]+([A-Za-z0-9])/g, (_, c: string) => c.toUpperCase())
    .replace(/[-_:.]+/g, '')
  if (!JS_IDENTIFIER_RE.test(camel))
    return null
  if (UNSAFE_REF_IDENTIFIERS.has(camel))
    return null
  return camel
}

/**
 * Ref names to try for a tag, best first.
 *
 * An element's `id` very often matches the name of the signal holding its
 * value (`<input id="password">` beside `const password = state<string>('')`),
 * which is a different variable — hence the suffixed second choice.
 */
function refNameCandidates(name: string): string[] {
  const ident = toRefIdentifier(name)
  if (!ident)
    return []
  const suffixed = `${ident}Ref`
  return UNSAFE_REF_IDENTIFIERS.has(suffixed) ? [ident] : [ident, suffixed]
}

function escapeForRegExp(name: string): string {
  return name.replace(/[$\\^*+?.()|[\]{}]/g, '\\$&')
}

/** `name` already appears as an identifier (not a property) in this script. */
function scriptUsesIdentifier(maskedBody: string, name: string): boolean {
  return new RegExp(`(?<![.\\w$])${escapeForRegExp(name)}(?![\\w$])`).test(maskedBody)
}

/**
 * This script already declares `name` as a *ref* signal we can reuse — either
 * from an earlier fix pass or written by hand.
 *
 * Deliberately narrow: a same-named signal of another type is a different
 * variable that happens to share the name. Reusing `const fullName =
 * state<string>('')` as a ref produced `fullName()?.focus()` against a string,
 * which throws at runtime. Only `state(null)`, optionally annotated with an
 * Element/Node type, counts.
 */
function scriptDeclaresRefSignal(maskedBody: string, name: string): boolean {
  return new RegExp(
    `(?:^|\\n)[ \\t]*(?:const|let|var)[ \\t]+${escapeForRegExp(name)}[ \\t]*=[ \\t]*state[ \\t]*`
    + `(?:<[^>\\n]*(?:Element|Node)[^>\\n]*>[ \\t]*)?\\([ \\t]*null[ \\t]*\\)`,
  ).test(maskedBody)
}

/** The script's own indentation, taken from its first non-blank line. */
/**
 * Whether the script binds `name` itself — an import, a declaration, a
 * function, a class, a parameter — rather than inheriting it from the page.
 *
 * Deliberately coarse: a binding anywhere in the block counts, whatever its
 * real scope. The two mistakes are not equal. Missing a genuine global access
 * costs one warning; rewriting someone's own `document` breaks their page, and
 * emitting `useEventListener(...)` into a block that defines its own
 * `useEventListener` calls the wrong function.
 */
function scriptBindsName(maskedBody: string, name: string): boolean {
  const bound = `(?<![.\\w$])${escapeForRegExp(name)}(?![\\w$])`
  const alternatives = [
    // `const name`, `let a, name`, `for (const name of …)`. The span cannot
    // cross `=`, so `const el = document.body` is a read, not a binding.
    `(?:^|[\\s;{}(,])(?:const|let|var)[ \t]+[^=;\\n]*?${bound}`,
    // A destructuring pattern, which may run over several lines:
    // `const { name } = shim`. Still stops at `=`.
    `(?:^|[\\s;{}(,])(?:const|let|var)[ \t]*[{[][^=;]{0,200}?${bound}`,
    // `function name()`, `class name`
    `(?:^|[\\s;{}])(?:function|class)[ \t*]+${bound}`,
    // A parameter of a function, an arrow function, or a catch clause
    `\\bfunction[ \t*]*[\\w$]*[ \t]*\\([^)\\n]*${bound}`,
    `\\([^)\\n]*${bound}[^)\\n]*\\)[ \t]*=>`,
    `(?:^|[\\s;{}(,=:])${bound}[ \t]*=>`,
    `\\bcatch[ \t]*\\([^)\\n]*${bound}`,
    // `import name from`, `import { name } from`, `import * as name from`
    `(?:^|\\n)[ \t]*import[^;\\n]*${bound}[^;\\n]*\\bfrom\\b`,
  ]
  return new RegExp(alternatives.join('|'), 'm').test(maskedBody)
}

/**
 * One binding lookup per script block: `scanDomPatterns` asks about the same
 * handful of names for every match it finds.
 */
function createBindingLookup(maskedBody: string): (name: string) => boolean {
  const known = new Map<string, boolean>()
  return (name: string): boolean => {
    let answer = known.get(name)
    if (answer === undefined) {
      answer = scriptBindsName(maskedBody, name)
      known.set(name, answer)
    }
    return answer
  }
}

/** The global a match hangs off: `document.body.title` is `document`. */
function domBaseName(target: DomPatternMatch['target']): string {
  const dot = target.indexOf('.')
  return dot === -1 ? target : target.slice(0, dot)
}

/**
 * The STX composables the fixer writes for each kind of match. A block that
 * binds one of these names gets no rewrite: the emitted call would resolve to
 * the block's own binding, not to the runtime's.
 */
const EMITTED_COMPOSABLES: Partial<Record<DomPatternMatch['kind'], readonly string[]>> = {
  // `DOMContentLoaded` becomes `onMount(fn)`; every other event a
  // `useEventListener(...)` call.
  addEventListener: ['useEventListener', 'onMount'],
  getElementById: ['state'],
  querySelector: ['state'],
  historyBack: ['goBack'],
  historyForward: ['goForward'],
  historyGoBack: ['goBack'],
  historyGoForward: ['goForward'],
  locationAssign: ['navigate'],
  locationReplace: ['navigate'],
  locationReload: ['refresh'],
  locationHref: ['navigate'],
  title: ['useHead'],
}

function scriptBodyIndent(raw: string): string {
  for (const line of raw.split('\n')) {
    if (line.trim() === '')
      continue
    return /^[ \t]*/.exec(line)?.[0] ?? ''
  }
  return ''
}

/**
 * Where hoisted ref declarations go inside a script body: after a leading run
 * of blank lines, `'use strict'` and `import` statements, and before every
 * statement that could read a ref. A leading comment belongs to the statement
 * under it, so declarations go above it rather than between the two.
 */
function refDeclarationInsertOffset(raw: string, masked: string): number {
  let offset = raw.startsWith('\r\n') ? 2 : raw[0] === '\n' ? 1 : 0
  let scan = offset
  while (scan < raw.length) {
    const lineEndIdx = raw.indexOf('\n', scan)
    const lineEnd = lineEndIdx === -1 ? raw.length : lineEndIdx
    const next = lineEnd === raw.length ? raw.length : lineEnd + 1
    const line = masked.slice(scan, lineEnd).trim()
    if (line === '') {
      scan = next
      continue
    }
    if (/^import\b/.test(line) || /^['"]use strict['"];?$/.test(line)) {
      scan = next
      offset = next
      continue
    }
    break
  }
  return offset
}

interface DomPatternMatch {
  start: number
  end: number
  kind:
  | 'addEventListener'
  | 'removeEventListener'
  | 'getElementById'
  | 'querySelector'
  | 'querySelectorAll'
  | 'getElementsBy'
  | 'createElement'
  | 'activeElement'
  | 'title'
  | 'cookie'
  | 'historyBack'
  | 'historyForward'
  | 'historyGoBack'
  | 'historyGoForward'
  | 'locationAssign'
  | 'locationReplace'
  | 'locationReload'
  | 'locationHref'
  target: 'document' | 'document.body' | 'document.documentElement' | 'window' | 'history' | 'location'
  label: string
  /** Index of the opening `(` for call-based patterns, or `-1`. */
  openParen: number
}

interface TemplateElementIndex {
  byId: Map<string, StxTagToken[]>
  byClass: Map<string, StxTagToken[]>
  byDataAttr: Map<string, StxTagToken[]>
  byDataAttrValue: Map<string, StxTagToken[]>
  hasDynamicClass: boolean
  usedRefs: Set<string>
}

function decodeStringLiteral(rawArg: string): string | null {
  const trimmed = rawArg.trim()
  if (trimmed.length < 2)
    return null
  const q = trimmed[0]
  if ((q !== '\'' && q !== '"') || trimmed[trimmed.length - 1] !== q)
    return null
  const inner = trimmed.slice(1, -1)
  // Reject unescaped quote of the same kind inside (e.g. `'a' + 'b'`).
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '\\') {
      i++
      continue
    }
    if (inner[i] === q)
      return null
  }
  if (q === '"') {
    try {
      return JSON.parse(trimmed) as string
    }
    catch {
      return null
    }
  }
  const asDouble = inner.replace(/\\'/g, '\'').replace(/(?<!\\)"/g, '\\"')
  try {
    return JSON.parse(`"${asDouble}"`) as string
  }
  catch {
    return null
  }
}

function findMatchingParen(masked: string, openParenIdx: number): number {
  let depth = 0
  for (let i = openParenIdx; i < masked.length; i++) {
    const ch = masked[i]
    if (ch === '(' || ch === '[' || ch === '{') {
      depth++
    }
    else if (ch === ')' || ch === ']' || ch === '}') {
      depth--
      if (depth === 0)
        return ch === ')' ? i : -1
    }
  }
  return -1
}

function splitCallArgs(masked: string, raw: string, openParenIdx: number, closeParenIdx: number): string[] {
  const args: string[] = []
  let depth = 0
  let argStart = openParenIdx + 1

  for (let i = openParenIdx + 1; i < closeParenIdx; i++) {
    const ch = masked[i]
    if (ch === '(' || ch === '[' || ch === '{') {
      depth++
    }
    else if (ch === ')' || ch === ']' || ch === '}') {
      depth--
    }
    else if (ch === ',' && depth === 0) {
      args.push(raw.slice(argStart, i).trim())
      argStart = i + 1
    }
  }

  const tail = raw.slice(argStart, closeParenIdx).trim()
  if (tail.length > 0 || args.length > 0) {
    if (tail.length > 0)
      args.push(tail)
  }

  return args
}

function collectTemplateElements(parsed: ParsedStx): TemplateElementIndex {
  const byId = new Map<string, StxTagToken[]>()
  const byClass = new Map<string, StxTagToken[]>()
  const byDataAttr = new Map<string, StxTagToken[]>()
  const byDataAttrValue = new Map<string, StxTagToken[]>()
  const usedRefs = new Set<string>()
  let hasDynamicClass = false

  const pushUnique = (map: Map<string, StxTagToken[]>, key: string, tok: StxTagToken) => {
    let list = map.get(key)
    if (!list) {
      list = []
      map.set(key, list)
    }
    if (!list.includes(tok))
      list.push(tok)
  }

  for (const tok of parsed.tokens) {
    if (tok.kind !== 'open')
      continue
    if (isInsidePreformatted(parsed, tok.start))
      continue

    for (const attr of tok.attributes) {
      if (attr.name === ':class' || attr.name === 'x-bind:class' || attr.name === '@class') {
        hasDynamicClass = true
      }
      if (attr.name === 'ref' && attr.value && !attr.value.includes('{{') && !attr.value.includes('{!!')) {
        usedRefs.add(attr.value)
      }
      else if (attr.name === 'id' && attr.value && !attr.value.includes('{{') && !attr.value.includes('{!!')) {
        pushUnique(byId, attr.value, tok)
      }
      else if (attr.name === 'class' && attr.value) {
        if (attr.value.includes('{{') || attr.value.includes('{!!')) {
          hasDynamicClass = true
        }
        else {
          for (const cls of attr.value.split(/\s+/)) {
            if (cls)
              pushUnique(byClass, cls, tok)
          }
        }
      }
      else if (attr.name.startsWith('data-') && !attr.name.includes('{{')) {
        pushUnique(byDataAttr, attr.name, tok)
        if (attr.value !== null && !attr.value.includes('{{') && !attr.value.includes('{!!')) {
          pushUnique(byDataAttrValue, `${attr.name}=${attr.value}`, tok)
        }
      }
    }
  }

  return { byId, byClass, byDataAttr, byDataAttrValue, hasDynamicClass, usedRefs }
}

function isObjectLiteral(expr: string): boolean {
  const t = expr.trim()
  return t.startsWith('{') && t.endsWith('}')
}

function rewriteAddEventListener(
  targetExpr: 'document' | 'document.body' | 'document.documentElement' | 'window',
  args: string[],
): string | null {
  if (args.length !== 2 && args.length !== 3)
    return null

  const eventExpr = args[0]!
  const handlerExpr = args[1]!
  const optsExpr = args[2]
  const eventName = decodeStringLiteral(eventExpr)

  // `document.addEventListener('DOMContentLoaded', fn)` or `window.addEventListener('DOMContentLoaded', fn)` -> `onMount(fn)`
  if ((targetExpr === 'document' || targetExpr === 'window') && eventName === 'DOMContentLoaded') {
    if (!optsExpr || optsExpr === 'false')
      return `onMount(${handlerExpr})`
    if (isObjectLiteral(optsExpr)) {
      const inner = maskNonCode(optsExpr.slice(1, -1)).trim()
      if (!inner || /^once\s*:\s*true\s*,?$/.test(inner))
        return `onMount(${handlerExpr})`
    }
    return null
  }

  if (targetExpr === 'window') {
    if (!optsExpr || optsExpr === 'false')
      return `useEventListener(${eventExpr}, ${handlerExpr})`
    if (optsExpr === 'true')
      return `useEventListener(${eventExpr}, ${handlerExpr}, { capture: true })`
    if (isObjectLiteral(optsExpr)) {
      const innerRaw = optsExpr.slice(1, -1).trim()
      const innerMasked = maskNonCode(innerRaw)
      if (/\bsignal\b/.test(innerMasked))
        return null
      if (!innerRaw)
        return `useEventListener(${eventExpr}, ${handlerExpr})`
      return `useEventListener(${eventExpr}, ${handlerExpr}, ${optsExpr})`
    }
    return null
  }

  // Explicit target (`document`, `document.body`, `document.documentElement`, `useRef('...').current`, etc.)
  if (!optsExpr || optsExpr === 'false')
    return `useEventListener(${eventExpr}, ${handlerExpr}, { target: ${targetExpr} })`
  if (optsExpr === 'true')
    return `useEventListener(${eventExpr}, ${handlerExpr}, { target: ${targetExpr}, capture: true })`
  if (isObjectLiteral(optsExpr)) {
    const innerRaw = optsExpr.slice(1, -1).trim()
    const innerMasked = maskNonCode(innerRaw)
    if (/\b(?:signal|target)\b/.test(innerMasked))
      return null
    if (!innerRaw)
      return `useEventListener(${eventExpr}, ${handlerExpr}, { target: ${targetExpr} })`
    return `useEventListener(${eventExpr}, ${handlerExpr}, { target: ${targetExpr}, ${innerRaw} })`
  }

  return null
}

/**
 * Scan masked JS/TS script text for imperative DOM API usage that should use
 * STX reactive primitives (`useRef`, `useEventListener`, `onMount`, `navigate`,
 * `goBack`, `goForward`, `useHead`, `useCookie`, etc.).
 */
function scanDomPatterns(masked: string): DomPatternMatch[] {
  const matches: DomPatternMatch[] = []
  // Match property chains not preceded by `.` or identifier chars (so `foo.document.querySelector` is skipped).
  const re = /(?<![.\w$])(document|window|history|location)\.(addEventListener|removeEventListener|getElementById|getElementsByClassName|getElementsByTagName|getElementsByName|querySelector|querySelectorAll|createElement|activeElement|body|documentElement|title|cookie|history|location|back|forward|go|assign|replace|reload|href)\b/g

  let m: RegExpExecArray | null
  while ((m = re.exec(masked)) !== null) {
    const obj = m[1]!
    const prop = m[2]!
    const start = m.index
    let end = start + m[0].length

    const findCallParen = (from: number): number => {
      let i = from
      while (i < masked.length && (masked[i] === ' ' || masked[i] === '\t')) i++
      return masked[i] === '(' ? i : -1
    }

    if (obj === 'document') {
      if (prop === 'addEventListener' || prop === 'removeEventListener') {
        const paren = findCallParen(end)
        if (paren !== -1)
          matches.push({ start, end, kind: prop, target: 'document', label: `document.${prop}`, openParen: paren })
      }
      else if (prop === 'getElementById' || prop === 'querySelector' || prop === 'querySelectorAll' || prop === 'createElement') {
        const paren = findCallParen(end)
        if (paren !== -1)
          matches.push({ start, end, kind: prop, target: 'document', label: `document.${prop}`, openParen: paren })
      }
      else if (prop === 'getElementsByClassName' || prop === 'getElementsByTagName' || prop === 'getElementsByName') {
        const paren = findCallParen(end)
        if (paren !== -1)
          matches.push({ start, end, kind: 'getElementsBy', target: 'document', label: `document.${prop}`, openParen: paren })
      }
      else if (prop === 'activeElement') {
        matches.push({ start, end, kind: 'activeElement', target: 'document', label: 'document.activeElement', openParen: -1 })
      }
      else if (prop === 'cookie') {
        matches.push({ start, end, kind: 'cookie', target: 'document', label: 'document.cookie', openParen: -1 })
      }
      else if (prop === 'body' || prop === 'documentElement') {
        const sub = /^\.(addEventListener|removeEventListener)\b/.exec(masked.slice(end))
        if (sub) {
          end += sub[0].length
          const paren = findCallParen(end)
          if (paren !== -1) {
            const subTarget = prop === 'body' ? 'document.body' : 'document.documentElement'
            matches.push({
              start,
              end,
              kind: sub[1] as 'addEventListener' | 'removeEventListener',
              target: subTarget,
              label: `${subTarget}.${sub[1]}`,
              openParen: paren,
            })
            re.lastIndex = end
          }
        }
      }
      else if (prop === 'title') {
        // Only flag assignment `document.title = ...` (not `==` or `===`).
        let i = end
        while (i < masked.length && (masked[i] === ' ' || masked[i] === '\t')) i++
        if (masked[i] === '=' && masked[i + 1] !== '=')
          matches.push({ start, end: i + 1, kind: 'title', target: 'document', label: 'document.title =', openParen: -1 })
      }
      continue
    }

    if (obj === 'window') {
      if (prop === 'addEventListener' || prop === 'removeEventListener') {
        const paren = findCallParen(end)
        if (paren !== -1)
          matches.push({ start, end, kind: prop, target: 'window', label: `window.${prop}`, openParen: paren })
      }
      else if (prop === 'history') {
        const sub = /^\.(back|forward|go)\b/.exec(masked.slice(end))
        if (sub) {
          end += sub[0].length
          const paren = findCallParen(end)
          if (paren !== -1) {
            if (sub[1] === 'go') {
              const closeParen = findMatchingParen(masked, paren)
              const delta = closeParen !== -1 ? masked.slice(paren + 1, closeParen).trim() : ''
              if (delta === '-1' || delta === '1' || delta === '+1') {
                matches.push({
                  start,
                  end,
                  kind: delta === '-1' ? 'historyGoBack' : 'historyGoForward',
                  target: 'window',
                  label: `window.history.go(${delta})`,
                  openParen: paren,
                })
                re.lastIndex = end
              }
            }
            else {
              matches.push({
                start,
                end,
                kind: sub[1] === 'back' ? 'historyBack' : 'historyForward',
                target: 'window',
                label: `window.history.${sub[1]}`,
                openParen: paren,
              })
              re.lastIndex = end
            }
          }
        }
      }
      else if (prop === 'location') {
        const sub = /^\.(assign|replace|reload|href)\b/.exec(masked.slice(end))
        if (sub) {
          end += sub[0].length
          if (sub[1] === 'assign' || sub[1] === 'replace' || sub[1] === 'reload') {
            const paren = findCallParen(end)
            if (paren !== -1) {
              matches.push({
                start,
                end,
                kind: sub[1] === 'assign' ? 'locationAssign' : sub[1] === 'replace' ? 'locationReplace' : 'locationReload',
                target: 'window',
                label: `window.location.${sub[1]}`,
                openParen: paren,
              })
              re.lastIndex = end
            }
          }
          else {
            let i = end
            while (i < masked.length && (masked[i] === ' ' || masked[i] === '\t')) i++
            if (masked[i] === '=' && masked[i + 1] !== '=') {
              matches.push({ start, end: i + 1, kind: 'locationHref', target: 'window', label: 'window.location.href =', openParen: -1 })
              re.lastIndex = i + 1
            }
          }
        }
      }
      continue
    }

    if (obj === 'history' && (prop === 'back' || prop === 'forward' || prop === 'go')) {
      const paren = findCallParen(end)
      if (paren !== -1) {
        if (prop === 'go') {
          const closeParen = findMatchingParen(masked, paren)
          const delta = closeParen !== -1 ? masked.slice(paren + 1, closeParen).trim() : ''
          if (delta === '-1' || delta === '1' || delta === '+1') {
            matches.push({
              start,
              end,
              kind: delta === '-1' ? 'historyGoBack' : 'historyGoForward',
              target: 'history',
              label: `history.go(${delta})`,
              openParen: paren,
            })
          }
        }
        else {
          matches.push({
            start,
            end,
            kind: prop === 'back' ? 'historyBack' : 'historyForward',
            target: 'history',
            label: `history.${prop}`,
            openParen: paren,
          })
        }
      }
      continue
    }

    if (obj === 'location') {
      if (prop === 'assign' || prop === 'replace' || prop === 'reload') {
        const paren = findCallParen(end)
        if (paren !== -1) {
          matches.push({
            start,
            end,
            kind: prop === 'assign' ? 'locationAssign' : prop === 'replace' ? 'locationReplace' : 'locationReload',
            target: 'location',
            label: `location.${prop}`,
            openParen: paren,
          })
        }
      }
      else if (prop === 'href') {
        let i = end
        while (i < masked.length && (masked[i] === ' ' || masked[i] === '\t')) i++
        if (masked[i] === '=' && masked[i + 1] !== '=') {
          matches.push({ start, end: i + 1, kind: 'locationHref', target: 'location', label: 'location.href =', openParen: -1 })
        }
      }
    }
  }

  return matches
}

/**
 * `where` names the kind of code this is, for the message: a `.stx` client
 * script, or a browser-side module opted in with `browserGlobs`.
 */
function diagnosticForMatch(
  match: DomPatternMatch,
  raw: string,
  masked: string,
  where: string,
): { message: string, help: string } {
  switch (match.kind) {
    case 'addEventListener': {
      if ((match.target === 'document' || match.target === 'window') && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen !== -1) {
          const args = splitCallArgs(masked, raw, match.openParen, closeParen)
          if (args.length >= 2 && decodeStringLiteral(args[0]!) === 'DOMContentLoaded') {
            return {
              message: `Avoid '${match.label}(\'DOMContentLoaded\', ...)' inside ${where}; use 'onMount()' instead`,
              help: 'Run with --fix to rewrite DOMContentLoaded listeners to STX onMount(), which integrates with component hydration and SPA navigation.',
            }
          }
        }
      }
      return {
        message: `Avoid '${match.label}()' inside ${where}; use STX 'useEventListener()' or template '@event' directives`,
        help: 'STX useEventListener() automatically cleans up listeners on unmount. Run with --fix to convert automatically.',
      }
    }
    case 'removeEventListener':
      return {
        message: `Avoid manual '${match.label}()' inside ${where}; 'useEventListener()' cleans up automatically on unmount`,
        help: 'Use STX useEventListener() or template @event directives instead of manual addEventListener/removeEventListener pairs.',
      }
    case 'getElementById':
    case 'querySelector': {
      if (match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen !== -1 && SELECTOR_LISTENER_CHAIN_RE.test(masked.slice(closeParen + 1))) {
          return {
            message: `Avoid '${match.label}()' + '.addEventListener()' inside ${where}; bind the handler in the template`,
            help: 'Bind the handler on the element itself — @click="onSave" (or the matching @event) — instead of querying the element and attaching a listener. This is deliberately not auto-fixed: a ref read while the listener is registered is still empty, and STX would fall back to `window`.',
          }
        }
      }
      return {
        message: `Avoid DOM selector '${match.label}()' inside ${where}; use an STX ref signal or reactive bindings`,
        help: 'Declare the ref once at the top of the script block — const name = state<HTMLElement | null>(null) — add ref="name" to the element, and read it as name() at the call site. Or bind state directly with :text, :class, :style, or :show.',
      }
    }
    case 'querySelectorAll':
    case 'getElementsBy':
      return {
        message: `Avoid DOM selector '${match.label}()' inside ${where}; use STX reactive state or 'useRef()'`,
        help: 'Drive repeated elements with :for and reactive signals instead of imperatively querying DOM collections.',
      }
    case 'createElement':
      return {
        message: `Avoid '${match.label}()' inside ${where}; use STX template directives or components`,
        help: 'Render dynamic elements declaratively using :if, :for, and STX components instead of document.createElement().',
      }
    case 'activeElement':
      return {
        message: `Avoid direct 'document.activeElement' access inside ${where}; use 'useFocus()' or 'useRef()'`,
        help: 'Track focus state reactively with useFocus() or template refs via useRef().',
      }
    case 'title':
      return {
        message: `Avoid direct 'document.title' mutation inside ${where}; use 'useHead({ title })'`,
        help: 'Run with --fix to rewrite single-line assignments to STX useHead({ title }).',
      }
    case 'cookie':
      return {
        message: `Avoid direct 'document.cookie' access inside ${where}; use 'useCookie()'`,
        help: 'Read and write cookies reactively with STX useCookie().',
      }
    case 'historyBack':
    case 'historyGoBack':
      return {
        message: `Avoid '${match.kind === 'historyBack' ? `${match.label}()` : match.label}' inside ${where}; use STX 'goBack()'`,
        help: 'Run with --fix to replace with STX goBack().',
      }
    case 'historyForward':
    case 'historyGoForward':
      return {
        message: `Avoid '${match.kind === 'historyForward' ? `${match.label}()` : match.label}' inside ${where}; use STX 'goForward()'`,
        help: 'Run with --fix to replace with STX goForward().',
      }
    case 'locationReload':
      return {
        message: `Avoid '${match.label}()' inside ${where}; use STX 'refresh()'`,
        help: 'Run with --fix to replace with STX refresh(), which re-renders the current route without discarding client state.',
      }
    case 'locationAssign':
    case 'locationReplace':
    case 'locationHref':
      return {
        message: `Avoid '${match.label}' inside ${where}; use STX 'navigate()'`,
        help: 'Run with --fix to replace with STX navigate() for SPA-aware routing.',
      }
  }
}

/**
 * The issues one stretch of client JS produces: a `.stx` script block's body,
 * or the whole of an opted-in browser `.ts` file.
 */
function domIssuesIn(
  body: string,
  bodyStart: number,
  lineCol: (offset: number) => { line: number, column: number },
  ctx: RuleContext,
  kind: 'script-block' | 'browser-module' = 'script-block',
): LintIssue[] {
  if (!QUICK_PREFILTER_RE.test(body))
    return []

  const where = kind === 'browser-module' ? 'browser-side code' : 'STX client scripts'
  const masked = maskNonCode(body)
  const binds = createBindingLookup(masked)
  const strictIgnores = parseStxStrictIgnores(body)
  const bodyLines = strictIgnores.size > 0 ? createLineIndex(body) : null
  const issues: LintIssue[] = []
  for (const match of scanDomPatterns(masked)) {
    // Someone's own `document` is not the DOM's.
    if (binds(domBaseName(match.target)))
      continue
    if (bodyLines && isStrictIgnored(strictIgnores, bodyLines.lineCol(match.start).line, match.label))
      continue
    const pos = lineCol(bodyStart + match.start)
    const { message, help } = diagnosticForMatch(match, body, masked, where)
    issues.push({
      filePath: ctx.filePath,
      line: pos.line,
      column: pos.column,
      ruleId: RULE_ID,
      message,
      severity: 'warning',
      help: kind === 'browser-module'
        ? `${help} This file is linted as browser-side code (the rule's 'browserGlobs' option) and is never auto-fixed; move the DOM access into the component that owns the element.`
        : help,
    })
  }
  return issues
}

function tryRewriteSingleLineAssignment(
  raw: string,
  masked: string,
  match: DomPatternMatch,
  formatReplacement: (rhs: string) => string,
): { start: number, end: number, replacement: string } | null {
  // Only auto-rewrite standalone single-line assignment statements.
  const lineStart = raw.lastIndexOf('\n', match.start - 1) + 1
  if (masked.slice(lineStart, match.start).trim() !== '')
    return null

  const lineEndIdx = raw.indexOf('\n', match.end)
  const lineEnd = lineEndIdx === -1 ? raw.length : lineEndIdx
  // Strip any trailing inline comment (works whether maskNonCode blanks `//` or leaves it)
  const maskedTail = masked.slice(match.end, lineEnd)
  const trimmedMaskedTail = maskedTail.replace(/(?:\/\/.*|\/\*[\s\S]*)$/, '').trimEnd()
  const effectiveEnd = match.end + trimmedMaskedTail.length

  let rhsEnd = effectiveEnd
  while (rhsEnd > match.end && (raw[rhsEnd - 1] === ' ' || raw[rhsEnd - 1] === '\t'))
    rhsEnd--
  const hadSemi = rhsEnd > match.end && raw[rhsEnd - 1] === ';'
  if (hadSemi)
    rhsEnd--

  const rhs = raw.slice(match.end, rhsEnd).trim()
  const maskedRhs = masked.slice(match.end, rhsEnd).trim()
  if (!rhs || maskedRhs.includes(';'))
    return null

  // Ensure balanced parens/brackets/braces on this single-line RHS.
  let depth = 0
  for (let i = 0; i < maskedRhs.length; i++) {
    const ch = maskedRhs[i]
    if (ch === '(' || ch === '[' || ch === '{') depth++
    else if (ch === ')' || ch === ']' || ch === '}') depth--
    if (depth < 0) return null
  }
  if (depth !== 0)
    return null

  const replacement = `${formatReplacement(rhs)}${hadSemi ? ';' : ''}`
  return { start: match.start, end: hadSemi ? rhsEnd + 1 : rhsEnd, replacement }
}

/**
 * Filter out overlapping edits (keeping outer edits first; subsequent passes
 * will fix nested occurrences cleanly without corrupting offsets).
 */
function dropOverlappingEdits(edits: TextEdit[]): TextEdit[] {
  const sorted = [...edits].sort((a, b) => {
    if (a.start !== b.start)
      return a.start - b.start
    // A hoisted declaration is a zero-length insert; it must survive next to
    // a replacement that starts at the same offset, not be swallowed by it.
    const aInsert = a.end === a.start ? 0 : 1
    const bInsert = b.end === b.start ? 0 : 1
    if (aInsert !== bInsert)
      return aInsert - bInsert
    return (b.end - b.start) - (a.end - a.start)
  })
  const kept: TextEdit[] = []
  let lastEnd = -1
  for (const edit of sorted) {
    if (edit.start < lastEnd)
      continue
    kept.push(edit)
    lastEnd = Math.max(lastEnd, edit.end)
  }
  return kept
}

function fixOnce(content: string, ctx: RuleContext): { output: string, changed: boolean } {
  if (!QUICK_PREFILTER_RE.test(content))
    return { output: content, changed: false }

  const parsed = parseStx(content)
  const scripts = extractClientJsScriptBlocks(parsed)
  if (scripts.length === 0)
    return { output: content, changed: false }

  const templateEls = collectTemplateElements(parsed)
  const stampedTagRefs = new Map<number, string>()
  const edits: TextEdit[] = []
  /** Ref signal name -> `bodyStart` of the script block that declares it. */
  const declaredRefSignals = new Map<string, number>()

  /**
   * The ref this tag already carries, if any: `undefined` when it has none and
   * we are free to choose, `null` when it has one we cannot use (dynamic, or
   * not a usable identifier — the ref names the signal too).
   */
  const existingRefName = (tag: StxTagToken): string | null | undefined => {
    const alreadyStamped = stampedTagRefs.get(tag.start)
    if (alreadyStamped)
      return alreadyStamped
    const existingRef = tag.attributes.find(a => a.name === 'ref' || a.name === ':ref' || a.name === 'x-ref')
    if (!existingRef)
      return undefined
    if (existingRef.name !== 'ref' || !existingRef.value
      || existingRef.value.includes('{{') || existingRef.value.includes('{!!'))
      return null
    if (!JS_IDENTIFIER_RE.test(existingRef.value) || UNSAFE_REF_IDENTIFIERS.has(existingRef.value))
      return null
    return existingRef.value
  }

  /** Add `ref="name"` to the tag unless it already carries one. */
  const stampRefOnTag = (tag: StxTagToken, refName: string, anchorAttrName: string): boolean => {
    if (stampedTagRefs.has(tag.start))
      return true
    if (tag.attributes.some(a => a.name === 'ref'))
      return true
    const anchorAttr = tag.attributes.find(a => a.name === anchorAttrName) ?? tag.attributes[tag.attributes.length - 1]
    if (!anchorAttr)
      return false
    const insertText = tag.line === tag.endLine
      ? ` ref="${refName}"`
      : `\n${parsed.lines.lineIndent(anchorAttr.start)}ref="${refName}"`
    edits.push({ start: anchorAttr.end, end: anchorAttr.end, replacement: insertText })
    stampedTagRefs.set(tag.start, refName)
    templateEls.usedRefs.add(refName)
    return true
  }

  const resolveSelectorTarget = (kind: 'getElementById' | 'querySelector', literal: string): { tag: StxTagToken, candidateRef: string, anchorAttrName: string } | null => {
    if (kind === 'getElementById') {
      const targetId = literal.trim() === literal && literal.length > 0 && !/\s/.test(literal) ? literal : null
      if (!targetId)
        return null
      const tags = templateEls.byId.get(targetId)
      return tags && tags.length === 1 ? { tag: tags[0]!, candidateRef: targetId, anchorAttrName: 'id' } : null
    }

    const idMatch = SIMPLE_ID_SELECTOR_RE.exec(literal)
    if (idMatch) {
      const targetId = idMatch[1]!
      const tags = templateEls.byId.get(targetId)
      return tags && tags.length === 1 ? { tag: tags[0]!, candidateRef: targetId, anchorAttrName: 'id' } : null
    }

    const tagIdMatch = SIMPLE_TAG_ID_SELECTOR_RE.exec(literal)
    if (tagIdMatch) {
      const tagName = tagIdMatch[1]!.toLowerCase()
      const targetId = tagIdMatch[2]!
      const tags = templateEls.byId.get(targetId)
      if (tags && tags.length === 1 && tags[0]!.tagName.toLowerCase() === tagName)
        return { tag: tags[0]!, candidateRef: targetId, anchorAttrName: 'id' }
      return null
    }

    const classMatch = SIMPLE_CLASS_SELECTOR_RE.exec(literal)
    if (classMatch && !templateEls.hasDynamicClass) {
      const cls = classMatch[1]!
      const tags = templateEls.byClass.get(cls)
      return tags && tags.length === 1 ? { tag: tags[0]!, candidateRef: cls, anchorAttrName: 'class' } : null
    }

    const dataMatch = SIMPLE_DATA_ATTR_SELECTOR_RE.exec(literal)
    if (dataMatch) {
      const attrName = dataMatch[1]!
      const attrVal = dataMatch[2] ?? dataMatch[3] ?? dataMatch[4]
      const tags = attrVal !== undefined
        ? templateEls.byDataAttrValue.get(`${attrName}=${attrVal}`)
        : templateEls.byDataAttr.get(attrName)
      if (!tags || tags.length !== 1)
        return null
      const baseName = attrName.replace(/^data-/, '')
      const candidateRef = attrVal && SAFE_REF_NAME_RE.test(`${baseName}-${attrVal}`) ? `${baseName}-${attrVal}` : baseName
      return { tag: tags[0]!, candidateRef, anchorAttrName: attrName }
    }

    return null
  }

  for (const block of scripts) {
    if (!QUICK_PREFILTER_RE.test(block.body))
      continue

    const raw = block.body
    const masked = maskNonCode(raw)
    const matches = scanDomPatterns(masked)
    const blockEdits: TextEdit[] = []
    const pendingDecls: string[] = []

    /**
     * Make sure `name` is available as a ref signal in THIS script block,
     * either because it already is or because we are about to declare it.
     */
    const ensureRefSignalDeclared = (name: string): boolean => {
      const owner = declaredRefSignals.get(name)
      if (owner !== undefined)
        return owner === block.bodyStart
      if (scriptDeclaresRefSignal(masked, name)) {
        declaredRefSignals.set(name, block.bodyStart)
        return true
      }
      // The name already means something else in this script.
      if (scriptUsesIdentifier(masked, name))
        return false
      pendingDecls.push(name)
      declaredRefSignals.set(name, block.bodyStart)
      return true
    }

    const binds = createBindingLookup(masked)
    const strictIgnores = parseStxStrictIgnores(raw)
    const bodyLines = strictIgnores.size > 0 ? createLineIndex(raw) : null

    for (const match of matches) {
      // Not the DOM global, so not ours to rewrite.
      if (binds(domBaseName(match.target)))
        continue
      if (bodyLines && isStrictIgnored(strictIgnores, bodyLines.lineCol(match.start).line, match.label))
        continue
      // The block binds the name this rewrite would call, so the call would
      // reach the block's own binding instead of the STX runtime's.
      if (EMITTED_COMPOSABLES[match.kind]?.some(binds))
        continue

      if (match.kind === 'addEventListener' && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen === -1)
          continue
        const args = splitCallArgs(masked, raw, match.openParen, closeParen)
        const replacement = rewriteAddEventListener(match.target as 'document' | 'document.body' | 'document.documentElement' | 'window', args)
        if (replacement)
          blockEdits.push({ start: block.bodyStart + match.start, end: block.bodyStart + closeParen + 1, replacement })
      }
      else if ((match.kind === 'getElementById' || match.kind === 'querySelector') && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen === -1)
          continue
        // A selector chained straight into `.addEventListener(...)` is left
        // exactly as written. There is no safe rewrite: a ref read while the
        // listener is being registered is still empty, so STX falls back to
        // `window` and the handler fires for clicks anywhere on the page.
        // The lint warning points at an `@event` binding instead.
        if (SELECTOR_LISTENER_CHAIN_RE.test(masked.slice(closeParen + 1)))
          continue
        const args = splitCallArgs(masked, raw, match.openParen, closeParen)
        if (args.length !== 1)
          continue
        const literal = decodeStringLiteral(args[0]!)
        if (!literal)
          continue
        const resolved = resolveSelectorTarget(match.kind, literal)
        if (!resolved)
          continue
        const existing = existingRefName(resolved.tag)
        if (existing === null)
          continue
        const candidates = existing === undefined
          ? refNameCandidates(resolved.candidateRef).filter(n => !templateEls.usedRefs.has(n))
          : [existing]
        // Declare before stamping: a `ref="..."` that nothing reads is worse
        // than leaving the selector call alone. `ensureRefSignalDeclared` only
        // records a declaration for the candidate it accepts.
        const refName = candidates.find(n => ensureRefSignalDeclared(n))
        if (!refName)
          continue
        if (!stampRefOnTag(resolved.tag, refName, resolved.anchorAttrName))
          continue
        blockEdits.push({
          start: block.bodyStart + match.start,
          end: block.bodyStart + closeParen + 1,
          replacement: `${refName}()`,
        })
      }
      else if ((match.kind === 'historyBack' || match.kind === 'historyForward') && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen === -1)
          continue
        const args = splitCallArgs(masked, raw, match.openParen, closeParen)
        if (args.length === 0) {
          blockEdits.push({
            start: block.bodyStart + match.start,
            end: block.bodyStart + closeParen + 1,
            replacement: match.kind === 'historyBack' ? 'goBack()' : 'goForward()',
          })
        }
      }
      else if ((match.kind === 'historyGoBack' || match.kind === 'historyGoForward') && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen === -1)
          continue
        const args = splitCallArgs(masked, raw, match.openParen, closeParen)
        if (args.length === 1 && (args[0] === '-1' || args[0] === '1' || args[0] === '+1')) {
          blockEdits.push({
            start: block.bodyStart + match.start,
            end: block.bodyStart + closeParen + 1,
            replacement: match.kind === 'historyGoBack' ? 'goBack()' : 'goForward()',
          })
        }
      }
      else if (match.kind === 'locationReload' && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen === -1)
          continue
        const args = splitCallArgs(masked, raw, match.openParen, closeParen)
        if (args.length === 0) {
          blockEdits.push({
            start: block.bodyStart + match.start,
            end: block.bodyStart + closeParen + 1,
            replacement: 'refresh()',
          })
        }
      }
      else if ((match.kind === 'locationAssign' || match.kind === 'locationReplace') && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen === -1)
          continue
        const args = splitCallArgs(masked, raw, match.openParen, closeParen)
        if (args.length === 1) {
          const replacement = match.kind === 'locationReplace'
            ? `navigate(${args[0]}, { replace: true })`
            : `navigate(${args[0]})`
          blockEdits.push({
            start: block.bodyStart + match.start,
            end: block.bodyStart + closeParen + 1,
            replacement,
          })
        }
      }
      else if (match.kind === 'locationHref') {
        const edit = tryRewriteSingleLineAssignment(raw, masked, match, rhs => `navigate(${rhs})`)
        if (edit) {
          blockEdits.push({
            start: block.bodyStart + edit.start,
            end: block.bodyStart + edit.end,
            replacement: edit.replacement,
          })
        }
      }
      else if (match.kind === 'title') {
        const edit = tryRewriteSingleLineAssignment(raw, masked, match, rhs => `useHead({ title: ${rhs} })`)
        if (edit) {
          blockEdits.push({
            start: block.bodyStart + edit.start,
            end: block.bodyStart + edit.end,
            replacement: edit.replacement,
          })
        }
      }
    }

    if (pendingDecls.length > 0) {
      const insertAt = refDeclarationInsertOffset(raw, masked)
      const indent = scriptBodyIndent(raw)
      const semi = ctx.config?.format?.semi ? ';' : ''
      let text = pendingDecls
        .map(name => `${indent}const ${name} = state<HTMLElement | null>(null)${semi}\n`)
        .join('')
      const lineEndIdx = raw.indexOf('\n', insertAt)
      const following = masked.slice(insertAt, lineEndIdx === -1 ? raw.length : lineEndIdx).trim()
      if (following !== '')
        text += '\n'
      blockEdits.push({ start: block.bodyStart + insertAt, end: block.bodyStart + insertAt, replacement: text })
    }

    edits.push(...dropOverlappingEdits(blockEdits))
  }

  if (edits.length === 0)
    return { output: content, changed: false }

  const output = applyTextEdits(content, dropOverlappingEdits(edits))
  return { output, changed: output !== content }
}

/**
 * `stx/no-inline-dom-access`
 *
 * Detects imperative DOM selector queries, `document.addEventListener` /
 * `window.addEventListener`, and raw navigation/DOM mutations inside STX client
 * scripts, and auto-fixes safe patterns to STX's native reactive APIs
 * (`useEventListener`, `onMount`, `navigate`, `goBack`, `goForward`).
 *
 * A resolved `getElementById` / `querySelector('#id')` becomes a ref signal:
 * `const name = state<HTMLElement | null>(null)` hoisted to the top of the
 * script block, `ref="name"` on the element, and `name()` at the call site.
 * STX fills a signal from its same-named ref, in pages and components alike,
 * which `useRef()` written inline at the call site does not do — it resolves
 * against whichever scope is current when it runs.
 *
 * An element's own `addEventListener` is reported but never rewritten; see
 * `SELECTOR_LISTENER_CHAIN_RE` at the selector branch in `fixOnce`.
 */
export const noInlineDomAccessRule: RuleModule = {
  meta: {
    docs: 'Prefer STX reactive primitives (ref signals, `useEventListener`, `onMount`, `navigate`) over imperative DOM selectors and `document`/`window` event listeners in client scripts.',
    recommended: true,
  },

  check: (content, ctx) => {
    if (!STX_EXT_RE.test(ctx.filePath)) {
      // A browser-side module a project opted in: all of it is client code,
      // so there are no script blocks to look for.
      if (!isBrowserSideModule(ctx.filePath, ctx.options))
        return []
      return domIssuesIn(content, 0, createLineIndex(content).lineCol, ctx, 'browser-module')
    }

    if (!QUICK_PREFILTER_RE.test(content))
      return []
    const parsed = parseStx(content)
    const scripts = extractClientJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return []

    const issues: LintIssue[] = []
    for (const block of scripts)
      issues.push(...domIssuesIn(block.body, block.bodyStart, parsed.lines.lineCol, ctx))

    return issues
  },

  fix: (content, ctx) => {
    // `.stx` only. The fix for a DOM selector declares a ref signal and stamps
    // `ref="..."` on the matching element; a `.ts` module has no template, so
    // there is nothing safe to write. Those files stay lint-only.
    if (!STX_EXT_RE.test(ctx.filePath))
      return content

    let current = content
    // Run up to 4 passes so nested patterns (e.g. getElementById inside a DOMContentLoaded callback)
    // converge cleanly in a single fix/format invocation.
    for (let pass = 0; pass < 4; pass++) {
      const next = fixOnce(current, ctx)
      if (!next.changed)
        break
      current = next.output
    }
    return current
  },
}
