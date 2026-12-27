/**
 * Fast, exact-offset STX / HTML template tokenizer and parser.
 *
 * Designed specifically for `.stx` single-file components and HTML templates:
 * - Preserves raw-text elements (`<script>`, `<style>`, `<pre>`, `<textarea>`)
 * - Preserves HTML comments (`<!-- ... -->`) and `<!DOCTYPE ...>`
 * - Handles STX bindings (`:if`, `:for`, `:key`, `:text`, `:class`, `:style`),
 *   events (`@click`, `@input`, `@submit.prevent`), `x-*`/`v-*` directives,
 *   mustache interpolations (`{{ ... }}`, `{!! ... !!}`), and Blade-style
 *   block/inline directives (`@if (...) ... @endif`, `@foreach`, etc.)
 * - Safely scans `>` and `=>` inside quoted attribute expressions without
 *   backtracking regexes
 * - O(log N) offset-to-line/column lookup via precomputed line starts
 */

export const VOID_HTML_TAGS: ReadonlySet<string> = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

export const RAW_TEXT_TAGS: ReadonlySet<string> = new Set([
  'script', 'style', 'textarea',
])

export const PREFORMATTED_TAGS: ReadonlySet<string> = new Set([
  'pre', 'textarea', 'script', 'style',
])

export const INLINE_HTML_TAGS: ReadonlySet<string> = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'del',
  'dfn', 'em', 'i', 'ins', 'kbd', 'mark', 'q', 'rp', 'rt', 'ruby', 's',
  'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr',
])

export const BLOCK_HTML_TAGS: ReadonlySet<string> = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'canvas', 'dd', 'details',
  'dialog', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer',
  'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header', 'hgroup', 'hr',
  'html', 'li', 'main', 'nav', 'noscript', 'ol', 'p', 'pre', 'script', 'search',
  'section', 'select', 'style', 'summary', 'table', 'tbody', 'td', 'template',
  'tfoot', 'th', 'thead', 'title', 'tr', 'ul',
])

export const STANDARD_HTML_AND_SVG_TAGS: ReadonlySet<string> = new Set([
  // HTML
  'a', 'abbr', 'address', 'area', 'article', 'aside', 'audio', 'b', 'base',
  'bdi', 'bdo', 'blockquote', 'body', 'br', 'button', 'canvas', 'caption',
  'cite', 'code', 'col', 'colgroup', 'data', 'datalist', 'dd', 'del', 'details',
  'dfn', 'dialog', 'div', 'dl', 'dt', 'em', 'embed', 'fieldset', 'figcaption',
  'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head',
  'header', 'hgroup', 'hr', 'html', 'i', 'iframe', 'img', 'input', 'ins',
  'kbd', 'label', 'legend', 'li', 'link', 'main', 'map', 'mark', 'menu', 'meta',
  'meter', 'nav', 'noscript', 'object', 'ol', 'optgroup', 'option', 'output',
  'p', 'param', 'picture', 'pre', 'progress', 'q', 'rp', 'rt', 'ruby', 's',
  'samp', 'script', 'search', 'section', 'select', 'slot', 'small', 'source',
  'span', 'strong', 'style', 'sub', 'summary', 'sup', 'table', 'tbody', 'td',
  'template', 'textarea', 'tfoot', 'th', 'thead', 'time', 'title', 'tr',
  'track', 'u', 'ul', 'var', 'video', 'wbr',
  // SVG
  'svg', 'animate', 'animateMotion', 'animateTransform', 'circle', 'clipPath',
  'defs', 'desc', 'ellipse', 'feBlend', 'feColorMatrix', 'feComponentTransfer',
  'feComposite', 'feConvolveMatrix', 'feDiffuseLighting', 'feDisplacementMap',
  'feDistantLight', 'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG',
  'feFuncR', 'feGaussianBlur', 'feImage', 'feMerge', 'feMergeNode',
  'feMorphology', 'feOffset', 'fePointLight', 'feSpecularLighting',
  'feSpotLight', 'feTile', 'feTurbulence', 'filter', 'foreignObject', 'g',
  'image', 'line', 'linearGradient', 'marker', 'mask', 'metadata', 'mpath',
  'path', 'pattern', 'polygon', 'polyline', 'radialGradient', 'rect', 'set',
  'stop', 'switch', 'symbol', 'text', 'textPath', 'tspan', 'use', 'view',
  // MathML basics
  'math', 'mi', 'mn', 'mo', 'ms', 'mspace', 'mtext', 'mrow', 'mfrac', 'msqrt',
  'mroot', 'msub', 'msup', 'msubsup',
])

const BLADE_INLINE_DIRECTIVE_RE = /^@(?:if|unless|elseif|else|endif|endunless|foreach|endforeach|for|endfor|auth|endauth|guest|endguest|isset|endisset|empty|endempty)\b/

export interface LineIndex {
  starts: number[]
  lineCol: (offset: number) => { line: number, column: number }
  lineOf: (offset: number) => number
  lineIndent: (offset: number) => string
}

export function createLineIndex(source: string): LineIndex {
  const starts: number[] = [0]
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10)
      starts.push(i + 1)
  }

  const lineOf = (offset: number): number => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid]! <= offset)
        lo = mid
      else
        hi = mid - 1
    }
    return lo + 1 // 1-indexed
  }

  const lineCol = (offset: number): { line: number, column: number } => {
    const line = lineOf(offset)
    const lineStart = starts[line - 1]!
    return { line, column: offset - lineStart + 1 }
  }

  const lineIndent = (offset: number): string => {
    const line = lineOf(offset)
    const lineStart = starts[line - 1]!
    let end = lineStart
    while (end < source.length && (source.charCodeAt(end) === 32 || source.charCodeAt(end) === 9))
      end++
    return source.slice(lineStart, end)
  }

  return { starts, lineCol, lineOf, lineIndent }
}

export interface StxAttribute {
  /** Full attribute name as written (e.g., `:if`, `@click`, `class`, `data-cancel-hint`) */
  name: string
  /** Normalized base name without `:`, `@`, `v-bind:`, `x-bind:`, `v-on:`, `x-on:` */
  baseName: string
  /** Raw text of the entire attribute (`name="value"` or `data-cancel-hint`) */
  raw: string
  start: number
  end: number
  nameStart: number
  nameEnd: number
  hasEqual: boolean
  equalStart: number
  spacesBeforeEqual: number
  spacesAfterEqual: number
  quote: '"' | '\'' | null
  value: string | null
  valueStart: number
  valueEnd: number
  isDynamic: boolean
  isEvent: boolean
  isDirective: boolean
  isBoolean: boolean
  /** True if this token is an inline Blade directive like `@if (x)disabled@endif` */
  isTemplateDirective: boolean
  line: number
  column: number
  endLine: number
}

export interface StxTagToken {
  kind: 'open' | 'close' | 'comment' | 'doctype'
  tagName: string
  /** Start offset of `<` */
  start: number
  /** End offset right after `>` */
  end: number
  /** Offset of the closing `>` (or `/` in `/>`) */
  closeBracketStart: number
  /** True when the tag ends with `/>` */
  selfClosing: boolean
  /** True for HTML void tags like `<input>`, `<br>`, `<img>` */
  isVoid: boolean
  /** True for PascalCase component tags like `<HQCoachingStatus>` */
  isComponent: boolean
  /** Space between `<` / `</` and tagName */
  hasLeadingSpace: boolean
  /** Number of spaces right before `>` or `/>` (on same line) */
  trailingSpaceCount: number
  /** True when `>` or `/>` is preceded by a newline */
  closingBracketOnNewLine: boolean
  /** True when an inline Blade directive like `@if (...)...@endif` sits in the tag's attribute list */
  hasTemplateDirective: boolean
  attributes: StxAttribute[]
  line: number
  column: number
  endLine: number
  endColumn: number
}

export interface StxBlock {
  kind: 'script' | 'style' | 'template'
  openTag: StxTagToken
  closeTag: StxTagToken
  /** Inner content between `>` of openTag and `<` of closeTag */
  body: string
  bodyStart: number
  bodyEnd: number
  /** Raw attribute values on the opening tag, e.g. `client`, `server`, `src`, `type`, `lang` */
  attrs: Record<string, string | true>
}

export interface StxMustache {
  kind: 'escaped' | 'raw'
  start: number
  end: number
  /** Raw inner expression between `{{` and `}}` (or `{!!` and `!!}`) */
  inner: string
  line: number
  column: number
}

export interface ParsedStx {
  source: string
  lines: LineIndex
  tokens: StxTagToken[]
  blocks: StxBlock[]
  mustaches: StxMustache[]
  /** Ranges `[start, end]` of raw-text / preformatted regions whose content must not be touched by markup rules */
  rawRanges: Array<[number, number]>
}

function isTagNameStart(ch: number): boolean {
  return (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) // A-Z, a-z
}

function isTagNameChar(ch: number): boolean {
  return isTagNameStart(ch) || (ch >= 48 && ch <= 57) || ch === 45 || ch === 95 || ch === 46 || ch === 58 // 0-9 - _ . :
}

function isWs(ch: number): boolean {
  return ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 12
}

function classifyAttribute(name: string): { baseName: string, isDynamic: boolean, isEvent: boolean, isDirective: boolean } {
  if (name.startsWith('@')) {
    return { baseName: name.slice(1), isDynamic: false, isEvent: true, isDirective: false }
  }
  if (name.startsWith('v-on:')) {
    return { baseName: name.slice(5), isDynamic: false, isEvent: true, isDirective: false }
  }
  if (name.startsWith('x-on:')) {
    return { baseName: name.slice(5), isDynamic: false, isEvent: true, isDirective: false }
  }
  if (name.startsWith(':')) {
    const base = name.slice(1)
    const isDir = base === 'if' || base === 'else-if' || base === 'else' || base === 'for' || base === 'key' || base === 'show' || base === 'text' || base === 'html' || base === 'model'
    return { baseName: base, isDynamic: true, isEvent: false, isDirective: isDir }
  }
  if (name.startsWith('v-bind:')) {
    return { baseName: name.slice(7), isDynamic: true, isEvent: false, isDirective: false }
  }
  if (name.startsWith('x-bind:')) {
    return { baseName: name.slice(7), isDynamic: true, isEvent: false, isDirective: false }
  }
  if (name.startsWith('v-') || name.startsWith('x-')) {
    return { baseName: name, isDynamic: false, isEvent: false, isDirective: true }
  }
  return { baseName: name, isDynamic: false, isEvent: false, isDirective: false }
}

/**
 * Scan a Blade-style inline directive inside an opening tag's attribute list,
 * e.g. `@if (onclick)onclick="{{ onclick }}"@endif`.
 * Returns the end index right after the matching `@endif` / `@endunless` / etc.,
 * or -1 if it does not look like an inline Blade directive.
 */
function scanInlineBladeDirective(source: string, start: number, tagLimit: number): number {
  const slice = source.slice(start, Math.min(source.length, start + 24))
  const m = BLADE_INLINE_DIRECTIVE_RE.exec(slice)
  if (!m)
    return -1

  const keyword = m[0].slice(1) // 'if', 'unless', etc.
  const endToken = keyword.startsWith('end') ? '' : `@end${keyword}`
  let i = start + m[0].length

  // Skip optional parenthesized condition `( ... )`
  let ws = i
  while (ws < tagLimit && isWs(source.charCodeAt(ws))) ws++
  if (ws < tagLimit && source.charCodeAt(ws) === 40) { // '('
    let depth = 0
    let quote: number = 0
    for (i = ws; i < tagLimit; i++) {
      const c = source.charCodeAt(i)
      if (quote) {
        if (c === 92) {
          i++
          continue
        }
        if (c === quote) quote = 0
      }
      else if (c === 34 || c === 39 || c === 96) {
        quote = c
      }
      else if (c === 40) {
        depth++
      }
      else if (c === 41) {
        depth--
        if (depth === 0) {
          i++
          break
        }
      }
    }
  }

  if (!endToken)
    return i

  // Scan forward for matching `@end<keyword>` before an unquoted `>`
  let quote = 0
  while (i < tagLimit) {
    const c = source.charCodeAt(i)
    if (quote) {
      if (c === 92) {
        i += 2
        continue
      }
      if (c === quote) quote = 0
      i++
      continue
    }
    if (c === 34 || c === 39) {
      quote = c
      i++
      continue
    }
    if (c === 62) // unquoted `>`
      return i
    if (c === 64 && source.startsWith(endToken, i)) {
      return i + endToken.length
    }
    i++
  }
  return i
}

/**
 * Find the closing `</tagName>` for a raw-text tag (`<script>`, `<style>`, `<textarea>`).
 */
function findRawCloseTag(source: string, from: number, tagName: string): number {
  const lower = tagName.toLowerCase()
  const needleLen = 2 + lower.length
  const len = source.length
  let pos = from
  while (pos < len) {
    const idx = source.indexOf('</', pos)
    if (idx === -1)
      return -1
    const after = idx + needleLen
    if (after <= len && source.slice(idx + 2, after).toLowerCase() === lower) {
      if (after < len) {
        const ch = source.charCodeAt(after)
        if (ch === 62 || isWs(ch)) // `>` or whitespace before `>`
          return idx
      }
    }
    pos = idx + 2
  }
  return -1
}

export function isComponentTagName(tagName: string): boolean {
  if (!tagName)
    return false
  const first = tagName.charCodeAt(0)
  // PascalCase (starts with uppercase A-Z)
  if (first >= 65 && first <= 90)
    return true
  return false
}

let _lastParsedSource: string | null = null
let _lastParsedResult: ParsedStx | null = null

/**
 * Parse an `.stx` or `.html` document into tag tokens, top-level SFC blocks,
 * mustache interpolations, and raw-text ranges.
 *
 * Caches the most recent parse result by exact source string identity so
 * running 30+ `stx/*` rules over the same file parses it only once.
 */
export function parseStx(source: string): ParsedStx {
  if (_lastParsedSource === source && _lastParsedResult !== null)
    return _lastParsedResult
  const result = parseStxUncached(source)
  _lastParsedSource = source
  _lastParsedResult = result
  return result
}

function parseStxUncached(source: string): ParsedStx {
  const lines = createLineIndex(source)
  const tokens: StxTagToken[] = []
  const blocks: StxBlock[] = []
  const mustaches: StxMustache[] = []
  const rawRanges: Array<[number, number]> = []

  const len = source.length
  let i = 0
  let preDepth = 0

  while (i < len) {
    const ch = source.charCodeAt(i)

    // Template comment `{{-- ... --}}`: never output, whatever it contains
    if (ch === 123 && source.startsWith('{{--', i)) {
      const end = source.indexOf('--}}', i + 4)
      if (end !== -1) {
        i = end + 4
        continue
      }
    }

    // Mustache interpolation in text content (outside pre/raw)
    if (ch === 123 && preDepth === 0) { // '{'
      if (source.charCodeAt(i + 1) === 123 && source.charCodeAt(i + 2) !== 123) {
        const end = source.indexOf('}}', i + 2)
        if (end !== -1) {
          const { line, column } = lines.lineCol(i)
          mustaches.push({
            kind: 'escaped',
            start: i,
            end: end + 2,
            inner: source.slice(i + 2, end),
            line,
            column,
          })
          i = end + 2
          continue
        }
      }
      else if (source.charCodeAt(i + 1) === 33 && source.charCodeAt(i + 2) === 33) { // `{!!`
        const end = source.indexOf('!!}', i + 3)
        if (end !== -1) {
          const { line, column } = lines.lineCol(i)
          mustaches.push({
            kind: 'raw',
            start: i,
            end: end + 3,
            inner: source.slice(i + 3, end),
            line,
            column,
          })
          i = end + 3
          continue
        }
      }
    }

    if (ch !== 60) { // not '<'
      i++
      continue
    }

    // HTML comment `<!-- ... -->`
    if (source.startsWith('<!--', i)) {
      const endIdx = source.indexOf('-->', i + 4)
      const end = endIdx === -1 ? len : endIdx + 3
      const startPos = lines.lineCol(i)
      const endPos = lines.lineCol(Math.max(i, end - 1))
      tokens.push({
        kind: 'comment',
        tagName: '',
        start: i,
        end,
        closeBracketStart: endIdx === -1 ? end : endIdx,
        selfClosing: false,
        isVoid: false,
        isComponent: false,
        hasLeadingSpace: false,
        trailingSpaceCount: 0,
        closingBracketOnNewLine: false,
        hasTemplateDirective: false,
        attributes: [],
        line: startPos.line,
        column: startPos.column,
        endLine: endPos.line,
        endColumn: endPos.column,
      })
      i = end
      continue
    }

    // Doctype or CDATA `<!...>`
    if (source.charCodeAt(i + 1) === 33) { // '!'
      const endIdx = source.indexOf('>', i + 2)
      const end = endIdx === -1 ? len : endIdx + 1
      const startPos = lines.lineCol(i)
      const endPos = lines.lineCol(Math.max(i, end - 1))
      tokens.push({
        kind: 'doctype',
        tagName: '!DOCTYPE',
        start: i,
        end,
        closeBracketStart: end - 1,
        selfClosing: false,
        isVoid: true,
        isComponent: false,
        hasLeadingSpace: false,
        trailingSpaceCount: 0,
        closingBracketOnNewLine: false,
        hasTemplateDirective: false,
        attributes: [],
        line: startPos.line,
        column: startPos.column,
        endLine: endPos.line,
        endColumn: endPos.column,
      })
      i = end
      continue
    }

    // Closing tag `</tag>`
    if (source.charCodeAt(i + 1) === 47) { // '/'
      let j = i + 2
      const wsStart = j
      while (j < len && isWs(source.charCodeAt(j))) j++
      const hasLeadingSpace = j > wsStart
      if (j >= len || !isTagNameStart(source.charCodeAt(j))) {
        i++
        continue
      }
      const nameStart = j
      while (j < len && isTagNameChar(source.charCodeAt(j))) j++
      const tagName = source.slice(nameStart, j)
      const afterName = j
      while (j < len && isWs(source.charCodeAt(j))) j++
      if (j >= len || source.charCodeAt(j) !== 62) {
        i++
        continue
      }
      const end = j + 1
      const between = source.slice(afterName, j)
      const closingBracketOnNewLine = between.includes('\n')
      const trailingSpaceCount = closingBracketOnNewLine ? 0 : between.length
      const startPos = lines.lineCol(i)
      const endPos = lines.lineCol(j)
      const lowerTag = tagName.toLowerCase()
      if (lowerTag === 'pre' && preDepth > 0)
        preDepth--

      tokens.push({
        kind: 'close',
        tagName,
        start: i,
        end,
        closeBracketStart: j,
        selfClosing: false,
        isVoid: false,
        isComponent: isComponentTagName(tagName),
        hasLeadingSpace,
        trailingSpaceCount,
        closingBracketOnNewLine,
        hasTemplateDirective: false,
        attributes: [],
        line: startPos.line,
        column: startPos.column,
        endLine: endPos.line,
        endColumn: endPos.column,
      })
      i = end
      continue
    }

    // Opening or self-closing tag `<tag ...>`
    let j = i + 1
    const wsStart = j
    while (j < len && (source.charCodeAt(j) === 32 || source.charCodeAt(j) === 9)) j++
    const hasLeadingSpace = j > wsStart
    // Only accept `< div>` as a malformed tag if followed by a known tag name and eventually `>` on the same line
    // Otherwise `< x` in prose/expressions is a comparison operator, not a tag!
    if (j >= len || !isTagNameStart(source.charCodeAt(j))) {
      i++
      continue
    }
    if (hasLeadingSpace) {
      // Be conservative: `< foo` is usually a less-than comparison unless it clearly closes like `< div>`
      const nextNl = source.indexOf('\n', j)
      const nextGt = source.indexOf('>', j)
      if (nextGt === -1 || (nextNl !== -1 && nextGt > nextNl)) {
        i++
        continue
      }
      const probeNameEnd = (() => {
        let p = j
        while (p < len && isTagNameChar(source.charCodeAt(p))) p++
        return p
      })()
      const probeTag = source.slice(j, probeNameEnd).toLowerCase()
      if (!STANDARD_HTML_AND_SVG_TAGS.has(probeTag)) {
        i++
        continue
      }
    }

    const nameStart = j
    while (j < len && isTagNameChar(source.charCodeAt(j))) j++
    const tagName = source.slice(nameStart, j)

    // After tag name must be whitespace, `/`, or `>`
    if (j < len) {
      const nextCh = source.charCodeAt(j)
      if (!isWs(nextCh) && nextCh !== 47 && nextCh !== 62) {
        i++
        continue
      }
    }

    // Scan attributes until unquoted `>` or `/>`
    const attributes: StxAttribute[] = []
    let hasTemplateDirective = false
    let selfClosing = false
    let closeBracketStart = -1
    let lastContentEnd = j
    let validTag = false

    while (j < len) {
      while (j < len && isWs(source.charCodeAt(j))) j++
      if (j >= len)
        break

      const c = source.charCodeAt(j)
      if (c === 62) { // `>`
        closeBracketStart = j
        validTag = true
        j++
        break
      }
      if (c === 47 && source.charCodeAt(j + 1) === 62) { // `/>`
        selfClosing = true
        closeBracketStart = j
        validTag = true
        j += 2
        break
      }

      // Check for inline Blade directive in attribute position (`@if (...)...@endif`)
      if (c === 64) {
        const bladeEnd = scanInlineBladeDirective(source, j, len)
        if (bladeEnd !== -1) {
          hasTemplateDirective = true
          const attrPos = lines.lineCol(j)
          const attrEndLine = lines.lineOf(Math.max(j, bladeEnd - 1))
          const raw = source.slice(j, bladeEnd)
          attributes.push({
            name: raw,
            baseName: raw,
            raw,
            start: j,
            end: bladeEnd,
            nameStart: j,
            nameEnd: bladeEnd,
            hasEqual: false,
            equalStart: -1,
            spacesBeforeEqual: 0,
            spacesAfterEqual: 0,
            quote: null,
            value: null,
            valueStart: -1,
            valueEnd: -1,
            isDynamic: false,
            isEvent: false,
            isDirective: true,
            isBoolean: true,
            isTemplateDirective: true,
            line: attrPos.line,
            column: attrPos.column,
            endLine: attrEndLine,
          })
          lastContentEnd = bladeEnd
          j = bladeEnd
          continue
        }
      }

      // Parse attribute name
      const attrStart = j
      while (j < len) {
        const ac = source.charCodeAt(j)
        if (isWs(ac) || ac === 61 || ac === 62 || ac === 47 || ac === 34 || ac === 39)
          break
        j++
      }
      if (j === attrStart) {
        // Unexpected char inside tag — bail out safely as not a valid tag
        break
      }
      const attrNameEnd = j
      const attrName = source.slice(attrStart, attrNameEnd)

      // Check for `=` with optional whitespace
      let eqScan = j
      while (eqScan < len && isWs(source.charCodeAt(eqScan))) eqScan++

      let hasEqual = false
      let equalStart = -1
      let spacesBeforeEqual = 0
      let spacesAfterEqual = 0
      let quote: '"' | '\'' | null = null
      let value: string | null = null
      let valueStart = -1
      let valueEnd = -1
      let attrEnd = attrNameEnd

      if (eqScan < len && source.charCodeAt(eqScan) === 61) { // '='
        hasEqual = true
        equalStart = eqScan
        spacesBeforeEqual = eqScan - attrNameEnd
        let valScan = eqScan + 1
        while (valScan < len && isWs(source.charCodeAt(valScan))) valScan++
        spacesAfterEqual = valScan - (eqScan + 1)

        if (valScan < len) {
          const vc = source.charCodeAt(valScan)
          if (vc === 34 || vc === 39) { // '"' or "'"
            quote = vc === 34 ? '"' : '\''
            valueStart = valScan + 1
            let k = valueStart
            while (k < len) {
              if (source.charCodeAt(k) === vc)
                break
              k++
            }
            valueEnd = k
            value = source.slice(valueStart, valueEnd)
            attrEnd = k < len ? k + 1 : len
            j = attrEnd
          }
          else {
            // Unquoted attribute value
            valueStart = valScan
            let k = valScan
            while (k < len) {
              const sc = source.charCodeAt(k)
              if (isWs(sc) || sc === 62)
                break
              if (sc === 47 && source.charCodeAt(k + 1) === 62)
                break
              k++
            }
            valueEnd = k
            value = source.slice(valueStart, valueEnd)
            attrEnd = k
            j = attrEnd
          }
        }
        else {
          attrEnd = eqScan + 1
          j = attrEnd
        }
      }
      else {
        j = attrNameEnd
      }

      const cls = classifyAttribute(attrName)
      const attrPos = lines.lineCol(attrStart)
      const attrEndLine = lines.lineOf(Math.max(attrStart, attrEnd - 1))
      attributes.push({
        name: attrName,
        baseName: cls.baseName,
        raw: source.slice(attrStart, attrEnd),
        start: attrStart,
        end: attrEnd,
        nameStart: attrStart,
        nameEnd: attrNameEnd,
        hasEqual,
        equalStart,
        spacesBeforeEqual,
        spacesAfterEqual,
        quote,
        value,
        valueStart,
        valueEnd,
        isDynamic: cls.isDynamic,
        isEvent: cls.isEvent,
        isDirective: cls.isDirective,
        isBoolean: !hasEqual,
        isTemplateDirective: false,
        line: attrPos.line,
        column: attrPos.column,
        endLine: attrEndLine,
      })
      lastContentEnd = attrEnd
    }

    if (!validTag || closeBracketStart === -1) {
      i++
      continue
    }

    const end = j
    const tailBetween = source.slice(lastContentEnd, closeBracketStart)
    const closingBracketOnNewLine = tailBetween.includes('\n')
    const trailingSpaceCount = closingBracketOnNewLine ? 0 : tailBetween.length
    const startPos = lines.lineCol(i)
    const endPos = lines.lineCol(end - 1)
    const lowerTag = tagName.toLowerCase()
    const isComponent = isComponentTagName(tagName)
    const isVoid = !isComponent && VOID_HTML_TAGS.has(lowerTag)

    const openToken: StxTagToken = {
      kind: 'open',
      tagName,
      start: i,
      end,
      closeBracketStart,
      selfClosing,
      isVoid,
      isComponent,
      hasLeadingSpace,
      trailingSpaceCount,
      closingBracketOnNewLine,
      hasTemplateDirective,
      attributes,
      line: startPos.line,
      column: startPos.column,
      endLine: endPos.line,
      endColumn: endPos.column,
    }
    tokens.push(openToken)

    if (lowerTag === 'pre' && !selfClosing)
      preDepth++

    // Raw text elements (`<script>`, `<style>`, `<textarea>`): jump to matching closing tag
    if (!selfClosing && RAW_TEXT_TAGS.has(lowerTag)) {
      const closeIdx = findRawCloseTag(source, end, lowerTag)
      if (closeIdx !== -1) {
        rawRanges.push([end, closeIdx])
        const gtIdx = source.indexOf('>', closeIdx + 2 + lowerTag.length)
        const closeEnd = gtIdx === -1 ? len : gtIdx + 1
        const closeBetween = gtIdx === -1 ? '' : source.slice(closeIdx + 2 + lowerTag.length, gtIdx)
        const closeStartPos = lines.lineCol(closeIdx)
        const closeEndPos = lines.lineCol(Math.max(closeIdx, closeEnd - 1))
        const closeToken: StxTagToken = {
          kind: 'close',
          tagName: source.slice(closeIdx + 2, closeIdx + 2 + lowerTag.length),
          start: closeIdx,
          end: closeEnd,
          closeBracketStart: gtIdx === -1 ? closeEnd : gtIdx,
          selfClosing: false,
          isVoid: false,
          isComponent: false,
          hasLeadingSpace: false,
          trailingSpaceCount: closeBetween.includes('\n') ? 0 : closeBetween.length,
          closingBracketOnNewLine: closeBetween.includes('\n'),
          hasTemplateDirective: false,
          attributes: [],
          line: closeStartPos.line,
          column: closeStartPos.column,
          endLine: closeEndPos.line,
          endColumn: closeEndPos.column,
        }
        tokens.push(closeToken)

        if (lowerTag === 'script' || lowerTag === 'style') {
          const attrMap: Record<string, string | true> = {}
          for (const a of attributes)
            attrMap[a.name.toLowerCase()] = a.value ?? true
          blocks.push({
            kind: lowerTag,
            openTag: openToken,
            closeTag: closeToken,
            body: source.slice(end, closeIdx),
            bodyStart: end,
            bodyEnd: closeIdx,
            attrs: attrMap,
          })
        }

        i = closeEnd
        continue
      }
      else {
        rawRanges.push([end, len])
        break
      }
    }

    i = end
  }

  // Also collect top-level `<template>` blocks (matching outermost open/close template tags)
  let templateDepth = 0
  let topTemplateOpen: StxTagToken | null = null
  for (const tok of tokens) {
    if (tok.tagName.toLowerCase() !== 'template')
      continue
    if (tok.kind === 'open' && !tok.selfClosing) {
      if (templateDepth === 0)
        topTemplateOpen = tok
      templateDepth++
    }
    else if (tok.kind === 'close') {
      templateDepth = Math.max(0, templateDepth - 1)
      if (templateDepth === 0 && topTemplateOpen) {
        const attrMap: Record<string, string | true> = {}
        for (const a of topTemplateOpen.attributes)
          attrMap[a.name.toLowerCase()] = a.value ?? true
        blocks.push({
          kind: 'template',
          openTag: topTemplateOpen,
          closeTag: tok,
          body: source.slice(topTemplateOpen.end, tok.start),
          bodyStart: topTemplateOpen.end,
          bodyEnd: tok.start,
          attrs: attrMap,
        })
        topTemplateOpen = null
      }
    }
  }
  blocks.sort((a, b) => a.openTag.start - b.openTag.start)

  return { source, lines, tokens, blocks, mustaches, rawRanges }
}

const preRangesCache = new WeakMap<ParsedStx, Array<[number, number]>>()

function getPreRanges(parsed: ParsedStx): Array<[number, number]> {
  const cached = preRangesCache.get(parsed)
  if (cached)
    return cached
  const ranges: Array<[number, number]> = []
  let depth = 0
  let preStart = -1
  for (const tok of parsed.tokens) {
    if (tok.tagName.toLowerCase() === 'pre') {
      if (tok.kind === 'open' && !tok.selfClosing) {
        if (depth === 0)
          preStart = tok.end
        depth++
      }
      else if (tok.kind === 'close') {
        depth = Math.max(0, depth - 1)
        if (depth === 0 && preStart !== -1) {
          ranges.push([preStart, tok.start])
          preStart = -1
        }
      }
    }
  }
  if (depth > 0 && preStart !== -1)
    ranges.push([preStart, parsed.source.length])
  preRangesCache.set(parsed, ranges)
  return ranges
}

/**
 * Helper to check whether an offset falls inside a `<pre>`, `<textarea>`, `<script>`, or `<style>` body.
 */
export function isInsidePreformatted(parsed: ParsedStx, offset: number): boolean {
  for (const [start, end] of parsed.rawRanges) {
    if (offset >= start && offset < end)
      return true
  }
  const preRanges = getPreRanges(parsed)
  for (const [start, end] of preRanges) {
    if (offset < start)
      break
    if (offset < end)
      return true
  }
  return false
}

/**
 * Apply non-overlapping text edits (from end to start so offsets stay valid).
 */
export interface TextEdit {
  start: number
  end: number
  replacement: string
}

export function applyTextEdits(source: string, edits: TextEdit[]): string {
  if (edits.length === 0)
    return source
  const sorted = [...edits].sort((a, b) => b.start - a.start || b.end - a.end)
  let out = source
  let lastStart = Infinity
  for (const edit of sorted) {
    if (edit.end > lastStart)
      continue // skip overlapping edit safely
    out = out.slice(0, edit.start) + edit.replacement + out.slice(edit.end)
    lastStart = edit.start
  }
  return out
}
