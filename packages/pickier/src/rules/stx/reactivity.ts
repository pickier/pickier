import type { LintIssue, RuleContext, RuleModule } from '../../types'
import type { ParsedStx, StxBlock, StxTagToken, TextEdit } from './_parser'
import { maskNonCode } from '../../lexer'
import { applyTextEdits, isInsidePreformatted, parseStx } from './_parser'

const RULE_ID = 'stx/no-inline-dom-access'

const NON_JS_SCRIPT_TYPES = new Set([
  'application/json',
  'application/ld+json',
  'importmap',
  'speculationrules',
  'text/plain',
  'text/html',
  'text/x-template',
])

function extractClientJsScriptBlocks(parsed: ParsedStx): StxBlock[] {
  return parsed.blocks.filter((b) => {
    if (b.kind !== 'script')
      return false
    if (b.attrs.server !== undefined || b.attrs.src !== undefined)
      return false
    const type = typeof b.attrs.type === 'string' ? b.attrs.type.trim().toLowerCase() : ''
    if (type && NON_JS_SCRIPT_TYPES.has(type))
      return false
    return b.body.trim().length > 0
  })
}

/** Whole-file fast pre-filter so clean STX files pay zero parser cost. */
const QUICK_PREFILTER_RE = /\b(?:document|window|history|location)\./

const SAFE_REF_NAME_RE = /^[A-Za-z_$][\w$-]*$/
const SIMPLE_ID_SELECTOR_RE = /^#([A-Za-z_][\w:-]*)$/
const SIMPLE_CLASS_SELECTOR_RE = /^\.([A-Za-z_-][\w-]*)$/
const SIMPLE_DATA_ATTR_SELECTOR_RE = /^\[(data-[A-Za-z0-9_-]+)(?:=(?:"([^"\\]*)"|'([^'\\]*)'|([A-Za-z0-9_-]+)))?\]$/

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
  | 'locationAssign'
  | 'locationReplace'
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

function getPreferredQuote(ctx: RuleContext): '\'' | '"' {
  return ctx.config?.format?.quotes === 'double' ? '"' : '\''
}

function quoteLiteral(value: string, quote: '\'' | '"'): string {
  if (quote === '"')
    return JSON.stringify(value)
  const escaped = value.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')
  return `'${escaped}'`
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
  target: 'document' | 'document.body' | 'document.documentElement' | 'window',
  args: string[],
): string | null {
  return rewriteAddEventListenerWithTarget(target, args)
}

function rewriteAddEventListenerWithTarget(
  targetExpr: string,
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
  const re = /(?<![.\w$])(document|window|history|location)\.(addEventListener|removeEventListener|getElementById|getElementsByClassName|getElementsByTagName|getElementsByName|querySelector|querySelectorAll|createElement|activeElement|body|documentElement|title|cookie|history|location|back|forward|assign|replace|href)\b/g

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
        const sub = /^\.(back|forward)\b/.exec(masked.slice(end))
        if (sub) {
          end += sub[0].length
          const paren = findCallParen(end)
          if (paren !== -1) {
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
      else if (prop === 'location') {
        const sub = /^\.(assign|replace|href)\b/.exec(masked.slice(end))
        if (sub) {
          end += sub[0].length
          if (sub[1] === 'assign' || sub[1] === 'replace') {
            const paren = findCallParen(end)
            if (paren !== -1) {
              matches.push({
                start,
                end,
                kind: sub[1] === 'assign' ? 'locationAssign' : 'locationReplace',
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

    if (obj === 'history' && (prop === 'back' || prop === 'forward')) {
      const paren = findCallParen(end)
      if (paren !== -1) {
        matches.push({
          start,
          end,
          kind: prop === 'back' ? 'historyBack' : 'historyForward',
          target: 'history',
          label: `history.${prop}`,
          openParen: paren,
        })
      }
      continue
    }

    if (obj === 'location') {
      if (prop === 'assign' || prop === 'replace') {
        const paren = findCallParen(end)
        if (paren !== -1) {
          matches.push({
            start,
            end,
            kind: prop === 'assign' ? 'locationAssign' : 'locationReplace',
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

function diagnosticForMatch(match: DomPatternMatch, raw: string, masked: string): { message: string, help: string } {
  switch (match.kind) {
    case 'addEventListener': {
      if ((match.target === 'document' || match.target === 'window') && match.openParen !== -1) {
        const closeParen = findMatchingParen(masked, match.openParen)
        if (closeParen !== -1) {
          const args = splitCallArgs(masked, raw, match.openParen, closeParen)
          if (args.length >= 2 && decodeStringLiteral(args[0]!) === 'DOMContentLoaded') {
            return {
              message: `Avoid '${match.label}(\'DOMContentLoaded\', ...)' inside STX client scripts; use 'onMount()' instead`,
              help: 'Run with --fix to rewrite DOMContentLoaded listeners to STX onMount(), which integrates with component hydration and SPA navigation.',
            }
          }
        }
      }
      return {
        message: `Avoid '${match.label}()' inside STX client scripts; use STX 'useEventListener()' or template '@event' directives`,
        help: 'STX useEventListener() automatically cleans up listeners on unmount. Run with --fix to convert automatically.',
      }
    }
    case 'removeEventListener':
      return {
        message: `Avoid manual '${match.label}()' inside STX client scripts; 'useEventListener()' cleans up automatically on unmount`,
        help: 'Use STX useEventListener() or template @event directives instead of manual addEventListener/removeEventListener pairs.',
      }
    case 'getElementById':
    case 'querySelector':
      return {
        message: `Avoid DOM selector '${match.label}()' inside STX client scripts; use STX 'useRef()' or reactive bindings`,
        help: 'Add ref="name" to the element in your template and read it with useRef(\'name\').current, or bind state directly with :text, :class, :style, or :show.',
      }
    case 'querySelectorAll':
    case 'getElementsBy':
      return {
        message: `Avoid DOM selector '${match.label}()' inside STX client scripts; use STX reactive state or 'useRef()'`,
        help: 'Drive repeated elements with :for and reactive signals instead of imperatively querying DOM collections.',
      }
    case 'createElement':
      return {
        message: `Avoid '${match.label}()' inside STX client scripts; use STX template directives or components`,
        help: 'Render dynamic elements declaratively using :if, :for, and STX components instead of document.createElement().',
      }
    case 'activeElement':
      return {
        message: `Avoid direct 'document.activeElement' access inside STX client scripts; use 'useFocus()' or 'useRef()'`,
        help: 'Track focus state reactively with useFocus() or template refs via useRef().',
      }
    case 'title':
      return {
        message: `Avoid direct 'document.title' mutation inside STX client scripts; use 'useHead({ title })' or 'useTitle()'`,
        help: 'Update document metadata through STX useHead({ title }) or useTitle() composables.',
      }
    case 'cookie':
      return {
        message: `Avoid direct 'document.cookie' access inside STX client scripts; use 'useCookie()'`,
        help: 'Read and write cookies reactively with STX useCookie().',
      }
    case 'historyBack':
      return {
        message: `Avoid '${match.label}()' inside STX client scripts; use STX 'goBack()'`,
        help: 'Run with --fix to replace with STX goBack().',
      }
    case 'historyForward':
      return {
        message: `Avoid '${match.label}()' inside STX client scripts; use STX 'goForward()'`,
        help: 'Run with --fix to replace with STX goForward().',
      }
    case 'locationAssign':
    case 'locationReplace':
    case 'locationHref':
      return {
        message: `Avoid '${match.label}' inside STX client scripts; use STX 'navigate()'`,
        help: 'Run with --fix to replace with STX navigate() for SPA-aware routing.',
      }
  }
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
  const maskedTail = masked.slice(match.end, lineEnd)
  const commentIdx = maskedTail.indexOf('//')
  const effectiveEnd = commentIdx !== -1 ? match.end + commentIdx : lineEnd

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
  const sorted = [...edits].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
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

  const quote = getPreferredQuote(ctx)
  const templateEls = collectTemplateElements(parsed)
  const stampedTagRefs = new Map<number, string>()
  const edits: TextEdit[] = []

  const resolveOrStampRefOnTag = (tag: StxTagToken, candidateRef: string, anchorAttrName: string): string | null => {
    const alreadyStamped = stampedTagRefs.get(tag.start)
    if (alreadyStamped)
      return alreadyStamped
    const existingRef = tag.attributes.find(a => a.name === 'ref' || a.name === ':ref' || a.name === 'x-ref')
    if (existingRef) {
      if (existingRef.name === 'ref' && existingRef.value && !existingRef.value.includes('{{') && !existingRef.value.includes('{!!'))
        return existingRef.value
      return null
    }
    if (!SAFE_REF_NAME_RE.test(candidateRef))
      return null
    if (templateEls.usedRefs.has(candidateRef))
      return null
    const anchorAttr = tag.attributes.find(a => a.name === anchorAttrName) ?? tag.attributes[tag.attributes.length - 1]
    if (!anchorAttr)
      return null
    const insertText = tag.line === tag.endLine
      ? ` ref="${candidateRef}"`
      : `\n${parsed.lines.lineIndent(anchorAttr.start)}ref="${candidateRef}"`
    edits.push({ start: anchorAttr.end, end: anchorAttr.end, replacement: insertText })
    stampedTagRefs.set(tag.start, candidateRef)
    templateEls.usedRefs.add(candidateRef)
    return candidateRef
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

    for (const match of matches) {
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
        const args = splitCallArgs(masked, raw, match.openParen, closeParen)
        if (args.length !== 1)
          continue
        const literal = decodeStringLiteral(args[0]!)
        if (!literal)
          continue
        const resolved = resolveSelectorTarget(match.kind, literal)
        if (!resolved)
          continue
        const refName = resolveOrStampRefOnTag(resolved.tag, resolved.candidateRef, resolved.anchorAttrName)
        if (!refName)
          continue
        const refExpr = `useRef(${quoteLiteral(refName, quote)}).current`

        // If chained directly with `.addEventListener(...)` or `?.addEventListener(...)`,
        // upgrade the whole call to `useEventListener(event, handler, { target: useRef(...).current })`.
        const chainMatch = /^\s*(?:\?\.|\.)addEventListener\s*\(/.exec(masked.slice(closeParen + 1))
        if (chainMatch) {
          const chainOpenParen = closeParen + 1 + chainMatch[0].length - 1
          const chainCloseParen = findMatchingParen(masked, chainOpenParen)
          if (chainCloseParen !== -1) {
            const chainArgs = splitCallArgs(masked, raw, chainOpenParen, chainCloseParen)
            const chainedReplacement = rewriteAddEventListenerWithTarget(refExpr, chainArgs)
            if (chainedReplacement) {
              blockEdits.push({
                start: block.bodyStart + match.start,
                end: block.bodyStart + chainCloseParen + 1,
                replacement: chainedReplacement,
              })
              continue
            }
          }
        }

        blockEdits.push({
          start: block.bodyStart + match.start,
          end: block.bodyStart + closeParen + 1,
          replacement: refExpr,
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
 * (`useRef`, `useEventListener`, `onMount`, `navigate`, `goBack`, `goForward`).
 */
export const noInlineDomAccessRule: RuleModule = {
  meta: {
    docs: 'Prefer STX reactive primitives (`useRef`, `useEventListener`, `onMount`, `navigate`) over imperative DOM selectors and `document`/`window` event listeners in client scripts.',
    recommended: true,
  },

  check: (content, ctx) => {
    if (!QUICK_PREFILTER_RE.test(content))
      return []
    const parsed = parseStx(content)
    const scripts = extractClientJsScriptBlocks(parsed)
    if (scripts.length === 0)
      return []

    const issues: LintIssue[] = []
    for (const block of scripts) {
      if (!QUICK_PREFILTER_RE.test(block.body))
        continue

      const raw = block.body
      const masked = maskNonCode(raw)
      const matches = scanDomPatterns(masked)

      for (const match of matches) {
        const pos = parsed.lines.lineCol(block.bodyStart + match.start)
        const { message, help } = diagnosticForMatch(match, raw, masked)
        issues.push({
          filePath: ctx.filePath,
          line: pos.line,
          column: pos.column,
          ruleId: RULE_ID,
          message,
          severity: 'warning',
          help,
        })
      }
    }

    return issues
  },

  fix: (content, ctx) => {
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
