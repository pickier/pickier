import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { maskNonCode } from '../../lexer'
import { writeFileAtomic } from '../../utils'
import { formatPaddingLinesBetweenStatements } from '../style/padding-line-between-statements'
import { isStacksProjectForFile } from './no-handrolled-migrations'

export interface NoInlineRouteHandlersOptions {
  /**
   * Directory path segments (POSIX-normalized) containing route files.
   * Defaults to `['routes']`.
   */
  routesDirs?: string[]
  /**
   * Action directory (relative to project root) where extracted Actions are placed.
   * Defaults to `'app/Actions'`.
   */
  actionsDir?: string
  /**
   * Maximum number of lines an inline route handler may span before being flagged.
   * Defaults to `1` (allows one-line trivial probes, disallows multi-line inline handlers).
   */
  maxInlineLines?: number
  /**
   * When true, `--fix` automatically extracts safe multi-line inline route handlers
   * into `app/Actions/*Action.ts` files and rewrites the route to a 1-line Action string.
   * Defaults to `true`.
   */
  extractToActions?: boolean
  /**
   * When true, only enforce in projects detected as Stacks projects.
   * Enabled by default in `defaultConfig`; explicit rule config defaults to `false`.
   */
  stacksOnly?: boolean
}

const RULE_ID = 'pickier/no-inline-route-handlers'
const DEFAULT_ROUTES_DIRS = ['routes']
const DEFAULT_ACTIONS_DIR = 'app/Actions'
const CODE_FILE_EXT_RE = /\.(?:ts|js|mts|mjs|cts|cjs)$/i
const NON_ROUTE_FILE_RE = /(?:\.d\.ts|\.(?:test|spec)\.(?:ts|js|mjs|cjs))$/i
const ROUTE_CALL_RE = /\broute\.(get|post|put|patch|delete|options|any|match|fallback)\s*\(/g
const ROUTE_GROUP_RE = /\broute\.group\s*\(/g

const NON_PLURAL_WORDS = new Set([
  'ses', 'aws', 'sms', 'rss', 'css', 'dns', 'cms', 'pos', 'ios', 'ops',
  'api', 'jwt', 'sso', 'sql', 'pdf', 'csv', 'xml', 'json', 'html', 'js',
  'ts', 'txt', 'svg', 'png', 'jpg', 'webp', 'status', 'canvas', 'alias',
  'focus', 'campus', 'news', 'series', 'species', 'metrics', 'analytics',
  'settings', 'prefs', 'preferences', 'cors', 'tls', 'https', 'ws', 'wss',
])

const VERB_LIKE_SEGMENTS = new Set([
  'search', 'health', 'status', 'ping', 'me', 'login', 'logout', 'register',
  'refresh', 'verify', 'confirm', 'reset', 'forgot', 'callback', 'webhook',
  'sync', 'export', 'import', 'upload', 'download', 'preview', 'metrics',
  'stats', 'summary', 'feed', 'sitemap', 'robots', 'csrf', 'token', 'connect',
  'poll', 'approve', 'revoke', 'cancel', 'retry', 'archive', 'unarchive',
  'restore', 'duplicate', 'clone', 'reorder', 'move', 'assign', 'publish',
  'unpublish', 'subscribe', 'unsubscribe',
])

const JS_KEYWORDS = new Set([
  'await', 'async', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof',
  'let', 'new', 'null', 'of', 'return', 'static', 'super', 'switch', 'this',
  'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
])

export interface InlineRouteMatch {
  method: string
  httpMethod: string
  callStart: number
  callEnd: number
  callLine: number
  callColumn: number
  pathRaw: string | null
  pathLiteral: string | null
  handlerStart: number
  handlerEnd: number
  handlerSpanLines: number
  isAsync: boolean
  paramName: string | null
  paramsRaw: string
  bodyRaw: string
  bodyIsBlock: boolean
}

function normalizePosix(p: string): string {
  return p.replace(/\\/g, '/')
}

function normalizeRoutesDirs(dirs?: string[]): string[] {
  if (!Array.isArray(dirs) || dirs.length === 0)
    return DEFAULT_ROUTES_DIRS
  const cleaned = dirs
    .map(d => normalizePosix(String(d)).replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
  return cleaned.length > 0 ? cleaned : DEFAULT_ROUTES_DIRS
}

/**
 * Whether `filePath` is an application route file under a configured routes directory
 * (e.g. `routes/api.ts`), excluding framework defaults (`storage/framework/defaults/routes/`),
 * `node_modules/`, `dist/`, type declarations, and test files.
 */
export function isRouteFilePath(filePath: string, routesDirs?: string[]): boolean {
  const normalized = normalizePosix(filePath)
  if (!CODE_FILE_EXT_RE.test(normalized) || NON_ROUTE_FILE_RE.test(normalized))
    return false
  if (
    normalized.includes('/storage/framework/defaults/')
    || normalized.startsWith('storage/framework/defaults/')
    || normalized.includes('/node_modules/')
    || normalized.includes('/dist/')
  ) {
    return false
  }

  const dirs = normalizeRoutesDirs(routesDirs)
  for (const dir of dirs) {
    const marker = `/${dir}/`
    if (normalized.includes(marker) || normalized.startsWith(`${dir}/`))
      return true
  }
  return false
}

function buildLineStarts(content: string): number[] {
  const starts = [0]
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10)
      starts.push(i + 1)
  }
  return starts
}

function offsetToLineCol(lineStarts: number[], offset: number): { line: number, column: number } {
  let lo = 0
  let hi = lineStarts.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const start = lineStarts[mid]!
    const next = mid + 1 < lineStarts.length ? lineStarts[mid + 1]! : Infinity
    if (offset < start)
      hi = mid - 1
    else if (offset >= next)
      lo = mid + 1
    else
      return { line: mid + 1, column: offset - start + 1 }
  }
  const last = lineStarts[lineStarts.length - 1] ?? 0
  return { line: lineStarts.length, column: Math.max(1, offset - last + 1) }
}

function findMatchingDelim(masked: string, openIdx: number, openCh: string, closeCh: string): number {
  let depth = 0
  for (let i = openIdx; i < masked.length; i++) {
    const ch = masked[i]
    if (ch === openCh) {
      depth++
    }
    else if (ch === closeCh) {
      depth--
      if (depth === 0)
        return i
    }
  }
  return -1
}

function splitTopLevelArgs(masked: string, openParenIdx: number, closeParenIdx: number): Array<{ start: number, end: number }> {
  const args: Array<{ start: number, end: number }> = []
  let depthParen = 0
  let depthBrace = 0
  let depthBracket = 0
  let argStart = openParenIdx + 1

  for (let i = openParenIdx + 1; i < closeParenIdx; i++) {
    const ch = masked[i]
    if (ch === '(') depthParen++
    else if (ch === ')') depthParen--
    else if (ch === '{') depthBrace++
    else if (ch === '}') depthBrace--
    else if (ch === '[') depthBracket++
    else if (ch === ']') depthBracket--
    else if (ch === ',' && depthParen === 0 && depthBrace === 0 && depthBracket === 0) {
      args.push({ start: argStart, end: i })
      argStart = i + 1
    }
  }
  if (argStart < closeParenIdx)
    args.push({ start: argStart, end: closeParenIdx })

  return args
    .map(({ start, end }) => {
      let s = start
      let e = end
      while (s < e && /\s/.test(masked[s]!)) s++
      while (e > s && /\s/.test(masked[e - 1]!)) e--
      return { start: s, end: e }
    })
    .filter(a => a.end > a.start)
}

function parseStringLiteral(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.length < 2)
    return null
  const q = trimmed[0]
  if ((q === '\'' || q === '"' || q === '`') && trimmed[trimmed.length - 1] === q) {
    const inner = trimmed.slice(1, -1)
    if (q === '`' && inner.includes('\x24{'))
      return null
    return inner
  }
  return null
}

function parseFirstMatchMethod(raw: string): string {
  const m = /['"`](GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)['"`]/i.exec(raw)
  return m ? m[1]!.toUpperCase() : 'GET'
}

interface ParsedInlineFn {
  isAsync: boolean
  paramName: string | null
  paramsRaw: string
  bodyRaw: string
  bodyIsBlock: boolean
}

function parseInlineFunction(raw: string, maskedSlice: string): ParsedInlineFn | null {
  const trimmedMasked = maskedSlice.trim()
  const leadTrim = maskedSlice.length - maskedSlice.trimStart().length
  const trailTrim = maskedSlice.length - maskedSlice.trimEnd().length
  const trimmedRaw = raw.slice(leadTrim, raw.length - trailTrim)

  // Case 1: Arrow function — `(async )?(...) => ...` or `(async )?req => ...`
  let cursor = 0
  let isAsync = false
  if (/^async\b/.test(trimmedMasked)) {
    isAsync = true
    cursor = 5
    while (cursor < trimmedMasked.length && /\s/.test(trimmedMasked[cursor]!)) cursor++
  }

  // Case 1a: `function [name](...) { ... }`
  if (/^function\b/.test(trimmedMasked.slice(cursor))) {
    const openParen = trimmedMasked.indexOf('(', cursor)
    if (openParen === -1)
      return null
    const closeParen = findMatchingDelim(trimmedMasked, openParen, '(', ')')
    if (closeParen === -1)
      return null
    const openBrace = trimmedMasked.indexOf('{', closeParen + 1)
    if (openBrace === -1)
      return null
    const closeBrace = findMatchingDelim(trimmedMasked, openBrace, '{', '}')
    if (closeBrace === -1)
      return null
    const paramsRaw = trimmedRaw.slice(openParen + 1, closeParen).trim()
    const paramName = extractFirstParamName(paramsRaw)
    return {
      isAsync,
      paramName,
      paramsRaw,
      bodyRaw: trimmedRaw.slice(openBrace + 1, closeBrace),
      bodyIsBlock: true,
    }
  }

  // Case 1b: Arrow function with parenthesized params
  let paramsRaw = ''
  let afterParams = cursor
  if (trimmedMasked[cursor] === '(') {
    const closeParen = findMatchingDelim(trimmedMasked, cursor, '(', ')')
    if (closeParen === -1)
      return null
    paramsRaw = trimmedRaw.slice(cursor + 1, closeParen).trim()
    afterParams = closeParen + 1
  }
  else {
    const identMatch = /^([A-Za-z_$][\w$]*)/.exec(trimmedMasked.slice(cursor))
    if (!identMatch)
      return null
    paramsRaw = identMatch[1]!
    afterParams = cursor + identMatch[1]!.length
  }

  // Skip optional return type annotation before `=>`
  const arrowIdx = findTopLevelArrow(trimmedMasked, afterParams)
  if (arrowIdx === -1)
    return null

  let bodyStart = arrowIdx + 2
  while (bodyStart < trimmedMasked.length && /\s/.test(trimmedMasked[bodyStart]!)) bodyStart++

  if (trimmedMasked[bodyStart] === '{') {
    const closeBrace = findMatchingDelim(trimmedMasked, bodyStart, '{', '}')
    if (closeBrace === -1)
      return null
    return {
      isAsync,
      paramName: extractFirstParamName(paramsRaw),
      paramsRaw,
      bodyRaw: trimmedRaw.slice(bodyStart + 1, closeBrace),
      bodyIsBlock: true,
    }
  }

  return {
    isAsync,
    paramName: extractFirstParamName(paramsRaw),
    paramsRaw,
    bodyRaw: trimmedRaw.slice(bodyStart).trim(),
    bodyIsBlock: false,
  }
}

function findTopLevelArrow(masked: string, start: number): number {
  let paren = 0
  let brace = 0
  let bracket = 0
  let angle = 0
  for (let i = start; i < masked.length - 1; i++) {
    const ch = masked[i]
    if (ch === '(') paren++
    else if (ch === ')') paren = Math.max(0, paren - 1)
    else if (ch === '{') brace++
    else if (ch === '}') brace = Math.max(0, brace - 1)
    else if (ch === '[') bracket++
    else if (ch === ']') bracket = Math.max(0, bracket - 1)
    else if (ch === '<') angle++
    else if (ch === '>' && masked[i - 1] !== '=') angle = Math.max(0, angle - 1)
    else if (ch === '=' && masked[i + 1] === '>' && paren === 0 && brace === 0 && bracket === 0 && angle === 0)
      return i
  }
  return -1
}

function extractFirstParamName(paramsRaw: string): string | null {
  const trimmed = paramsRaw.trim()
  if (!trimmed)
    return null
  const first = trimmed.split(',')[0]!.trim()
  const ident = /^([A-Za-z_$][\w$]*)/.exec(first)
  return ident ? ident[1]! : null
}

interface RouteGroupSpan {
  start: number
  end: number
  prefix: string
}

/**
 * Find `route.group({ prefix: '...' }, () => { ... })` spans so inline routes
 * inside a group inherit its URL prefix when deriving Action domains & names.
 */
function findRouteGroupSpans(content: string, masked: string): RouteGroupSpan[] {
  const spans: RouteGroupSpan[] = []
  ROUTE_GROUP_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ROUTE_GROUP_RE.exec(masked)) !== null) {
    const callStart = m.index
    if (callStart > 0 && masked[callStart - 1] === '.')
      continue
    const openParenIdx = masked.indexOf('(', callStart + m[0].length - 1)
    if (openParenIdx === -1)
      continue
    const closeParenIdx = findMatchingDelim(masked, openParenIdx, '(', ')')
    if (closeParenIdx === -1)
      continue
    const args = splitTopLevelArgs(masked, openParenIdx, closeParenIdx)
    if (args.length < 2)
      continue
    const optionsRaw = content.slice(args[0]!.start, args[0]!.end)
    const prefixMatch = /\bprefix\s*:\s*(['"`])([^'"`$]+)\1/.exec(optionsRaw)
    if (!prefixMatch)
      continue
    const prefix = prefixMatch[2]!.trim()
    if (!prefix)
      continue
    spans.push({ start: args[1]!.start, end: args[1]!.end, prefix })
  }
  return spans
}

function joinRoutePrefixes(prefixes: string[], pathLiteral: string | null): string | null {
  if (!pathLiteral)
    return null
  const parts = [...prefixes, pathLiteral]
    .map(p => p.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
  return `/${parts.join('/')}`
}

/**
 * Find all inline route handler calls in a route file.
 */
export function findInlineRouteHandlers(content: string): InlineRouteMatch[] {
  const masked = maskNonCode(content)
  const lineStarts = buildLineStarts(content)
  const groupSpans = findRouteGroupSpans(content, masked)
  const matches: InlineRouteMatch[] = []

  ROUTE_CALL_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ROUTE_CALL_RE.exec(masked)) !== null) {
    const callStart = m.index
    // Ignore member accesses like `foo.route.get(...)`
    if (callStart > 0 && masked[callStart - 1] === '.')
      continue

    const method = m[1]!
    const openParenIdx = masked.indexOf('(', callStart + m[0].length - 1)
    if (openParenIdx === -1)
      continue
    const closeParenIdx = findMatchingDelim(masked, openParenIdx, '(', ')')
    if (closeParenIdx === -1)
      continue

    const args = splitTopLevelArgs(masked, openParenIdx, closeParenIdx)
    let pathArg: { start: number, end: number } | null = null
    let handlerArg: { start: number, end: number } | null = null
    let httpMethod = method.toUpperCase()

    if (method === 'fallback') {
      handlerArg = args[0] ?? null
      httpMethod = 'GET'
    }
    else if (method === 'match') {
      if (args.length < 3)
        continue
      httpMethod = parseFirstMatchMethod(content.slice(args[0]!.start, args[0]!.end))
      pathArg = args[1]!
      handlerArg = args[2]!
    }
    else {
      if (args.length < 2)
        continue
      pathArg = args[0]!
      handlerArg = args[1]!
    }

    if (!handlerArg)
      continue

    const handlerRaw = content.slice(handlerArg.start, handlerArg.end)
    const handlerMasked = masked.slice(handlerArg.start, handlerArg.end)
    const parsedFn = parseInlineFunction(handlerRaw, handlerMasked)
    if (!parsedFn)
      continue

    const startLoc = offsetToLineCol(lineStarts, callStart)
    const handlerStartLoc = offsetToLineCol(lineStarts, handlerArg.start)
    const handlerEndLoc = offsetToLineCol(lineStarts, Math.max(handlerArg.start, handlerArg.end - 1))
    const handlerSpanLines = handlerEndLoc.line - handlerStartLoc.line + 1

    const pathRaw = pathArg ? content.slice(pathArg.start, pathArg.end) : null
    const rawPathLiteral = pathRaw ? parseStringLiteral(pathRaw) : null
    const enclosingPrefixes = groupSpans
      .filter(g => g.start <= callStart && callStart < g.end)
      .sort((a, b) => a.start - b.start)
      .map(g => g.prefix)
    const pathLiteral = enclosingPrefixes.length > 0
      ? joinRoutePrefixes(enclosingPrefixes, rawPathLiteral)
      : rawPathLiteral

    matches.push({
      method,
      httpMethod: httpMethod === 'ANY' ? 'GET' : httpMethod,
      callStart,
      callEnd: closeParenIdx + 1,
      callLine: startLoc.line,
      callColumn: startLoc.column,
      pathRaw,
      pathLiteral,
      handlerStart: handlerArg.start,
      handlerEnd: handlerArg.end,
      handlerSpanLines,
      isAsync: parsedFn.isAsync,
      paramName: parsedFn.paramName,
      paramsRaw: parsedFn.paramsRaw,
      bodyRaw: parsedFn.bodyRaw,
      bodyIsBlock: parsedFn.bodyIsBlock,
    })
  }

  return matches
}

function toPascalCase(input: string): string {
  return input
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
}

function singularize(word: string): string {
  const lower = word.toLowerCase()
  if (lower.length <= 3 || NON_PLURAL_WORDS.has(lower))
    return word
  if (lower.endsWith('ies') && lower.length > 4)
    return `${word.slice(0, -3)}y`
  if (lower.length > 4 && /(?:ses|xes|zes|ches|shes)$/.test(lower))
    return word.slice(0, -2)
  if (lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us') && !lower.endsWith('is'))
    return word.slice(0, -1)
  return word
}

export interface DerivedActionTarget {
  /** Action registration string for `routes/*.ts`, e.g. `'Actions/SearchAction'` or `'Actions/Cards/SearchCardsAction'` */
  actionSpecifier: string
  /** Relative path under project root, e.g. `'app/Actions/SearchAction.ts'` */
  relativeFilePath: string
  /** Human-readable Action `name`, e.g. `'SearchAction'` */
  actionName: string
}

/**
 * Derive an idiomatic Stacks Action path and name from a route file, HTTP method, and URL path.
 */
export function deriveActionTarget(
  routeFilePath: string,
  httpMethod: string,
  pathLiteral: string | null,
  actionsDir: string = DEFAULT_ACTIONS_DIR,
): DerivedActionTarget {
  const cleanActionsDir = normalizePosix(actionsDir).replace(/^\/+|\/+$/g, '') || DEFAULT_ACTIONS_DIR
  const fileStem = basename(normalizePosix(routeFilePath)).replace(CODE_FILE_EXT_RE, '')
  const genericFile = /^(?:api|web|index|routes)$/i.test(fileStem)

  const rawSegments = (pathLiteral ?? '')
    .split('/')
    .map(s => s.trim())
    .filter(Boolean)

  // Drop leading `api` or `v1`/`v2` prefix from segments when additional static segments exist
  const trimmedSegments = [...rawSegments]
  while (trimmedSegments.length > 1 && /^(?:api|v\d+)$/i.test(trimmedSegments[0]!))
    trimmedSegments.shift()

  const isParam = (seg: string) => seg.startsWith('{') || seg.startsWith(':') || seg === '*'
  const staticSegments = trimmedSegments.filter(s => !isParam(s))
  const endsWithParam = trimmedSegments.length > 0 && isParam(trimmedSegments[trimmedSegments.length - 1]!)
  const hasFileExtension = (seg: string) => /\.[a-z0-9]{1,5}$/i.test(seg)

  let domainFolder = !genericFile ? toPascalCase(fileStem) : ''
  let actionCore = ''

  if (staticSegments.length === 0) {
    actionCore = httpMethod === 'GET' ? 'Index' : toPascalCase(httpMethod.toLowerCase())
  }
  else if (staticSegments.some(s => /^webhooks?$/i.test(s))) {
    // Webhook routes: `/webhooks/email/ses` -> `SesWebhookAction`, `/webhooks/stripe` -> `StripeWebhookAction`
    const nonWebhook = staticSegments.filter(s => !/^webhooks?$/i.test(s))
    if (!domainFolder && nonWebhook.length > 1)
      domainFolder = toPascalCase(nonWebhook[0]!)
    const targetSeg = nonWebhook.length > 0 ? nonWebhook[nonWebhook.length - 1]! : 'Handle'
    actionCore = `${toPascalCase(targetSeg)}Webhook`
  }
  else if (staticSegments.length === 1) {
    const seg = staticSegments[0]!.toLowerCase()
    const segPascal = toPascalCase(seg)
    const singularPascal = toPascalCase(singularize(seg))

    if (endsWithParam) {
      if (!domainFolder)
        domainFolder = segPascal
      if (httpMethod === 'GET') actionCore = `Show${singularPascal}`
      else if (httpMethod === 'PUT' || httpMethod === 'PATCH') actionCore = `Update${singularPascal}`
      else if (httpMethod === 'DELETE') actionCore = `Delete${singularPascal}`
      else if (httpMethod === 'POST') actionCore = `Create${singularPascal}`
      else actionCore = `${toPascalCase(httpMethod.toLowerCase())}${singularPascal}`
    }
    else if (hasFileExtension(seg) || VERB_LIKE_SEGMENTS.has(seg)) {
      actionCore = httpMethod === 'GET' || httpMethod === 'POST'
        ? segPascal
        : `${toPascalCase(httpMethod.toLowerCase())}${segPascal}`
    }
    else {
      if (!domainFolder && seg !== 'index')
        domainFolder = segPascal
      if (httpMethod === 'GET') actionCore = `List${segPascal}`
      else if (httpMethod === 'POST') actionCore = `Create${singularPascal}`
      else if (httpMethod === 'PUT' || httpMethod === 'PATCH') actionCore = `Update${singularPascal}`
      else if (httpMethod === 'DELETE') actionCore = `Delete${singularPascal}`
      else actionCore = `${toPascalCase(httpMethod.toLowerCase())}${segPascal}`
    }
  }
  else {
    const first = staticSegments[0]!
    const rest = staticSegments.slice(1)
    if (!domainFolder)
      domainFolder = toPascalCase(first)

    const last = rest[rest.length - 1]!.toLowerCase()
    const restPascal = rest.map(toPascalCase).join('')
    const singularLast = toPascalCase(singularize(last))

    if (endsWithParam) {
      if (httpMethod === 'GET') actionCore = `Show${restPascal}`
      else if (httpMethod === 'PUT' || httpMethod === 'PATCH') actionCore = `Update${singularLast}`
      else if (httpMethod === 'DELETE') actionCore = `Delete${singularLast}`
      else actionCore = `${toPascalCase(httpMethod.toLowerCase())}${restPascal}`
    }
    else if (hasFileExtension(last) || VERB_LIKE_SEGMENTS.has(last)) {
      actionCore = restPascal
    }
    else {
      if (httpMethod === 'GET') actionCore = `Get${restPascal}`
      else if (httpMethod === 'POST') actionCore = `Create${singularLast}`
      else if (httpMethod === 'PUT' || httpMethod === 'PATCH') actionCore = `Update${singularLast}`
      else if (httpMethod === 'DELETE') actionCore = `Delete${singularLast}`
      else actionCore = `${toPascalCase(httpMethod.toLowerCase())}${restPascal}`
    }
  }

  const actionName = actionCore.endsWith('Action') ? actionCore : `${actionCore}Action`
  const subPath = domainFolder ? `${domainFolder}/${actionName}` : actionName

  return {
    actionSpecifier: `Actions/${subPath}`,
    relativeFilePath: `${cleanActionsDir}/${subPath}.ts`,
    actionName,
  }
}

interface ParsedImport {
  isTypeOnly: boolean
  defaultBinding?: string
  namespaceBinding?: string
  namedBindings: Array<{ imported: string, local: string, isType: boolean }>
  source: string
}

const IMPORT_STMT_RE = /^import\s+(type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?$/gm

function parseImports(content: string): ParsedImport[] {
  const imports: ParsedImport[] = []
  IMPORT_STMT_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = IMPORT_STMT_RE.exec(content)) !== null) {
    const isTypeOnly = Boolean(m[1])
    const clause = m[2]!.trim()
    const source = m[3]!
    const entry: ParsedImport = { isTypeOnly, namedBindings: [], source }

    // Namespace import: `* as ns`
    const nsMatch = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(clause)
    if (nsMatch) {
      entry.namespaceBinding = nsMatch[1]!
      imports.push(entry)
      continue
    }

    // Named block `{ ... }` (optionally preceded by default import)
    const braceStart = clause.indexOf('{')
    const braceEnd = clause.lastIndexOf('}')
    if (braceStart !== -1 && braceEnd > braceStart) {
      const before = clause.slice(0, braceStart).replace(/,\s*$/, '').trim()
      if (before && /^[A-Za-z_$][\w$]*$/.test(before))
        entry.defaultBinding = before

      const inner = clause.slice(braceStart + 1, braceEnd)
      for (const part of inner.split(',')) {
        const cleaned = part.trim()
        if (!cleaned)
          continue
        const specMatch = /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(cleaned)
        if (!specMatch)
          continue
        const isType = Boolean(specMatch[1])
        const imported = specMatch[2]!
        const local = specMatch[3] ?? imported
        entry.namedBindings.push({ imported, local, isType })
      }
      imports.push(entry)
      continue
    }

    // Default import only
    if (/^[A-Za-z_$][\w$]*$/.test(clause)) {
      entry.defaultBinding = clause
      imports.push(entry)
    }
  }
  return imports
}

/**
 * Collect top-level non-imported bindings declared in the route file (e.g. `function helper()`, `const cache = ...`).
 */
function collectTopLevelLocalBindings(content: string): Set<string> {
  const masked = maskNonCode(content)
  const locals = new Set<string>()
  const lines = masked.split(/\r?\n/)
  const rawLines = content.split(/\r?\n/)
  let braceDepth = 0

  for (let i = 0; i < lines.length; i++) {
    const maskedLine = lines[i]!
    const rawLine = rawLines[i]!
    const trimmed = maskedLine.trim()
    if (braceDepth === 0 && trimmed) {
      const fnMatch = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\b/.exec(rawLine.trim())
      if (fnMatch)
        locals.add(fnMatch[1]!)
      const clsMatch = /^(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)\b/.exec(rawLine.trim())
      if (clsMatch)
        locals.add(clsMatch[1]!)
      const varMatch = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/.exec(rawLine.trim())
      if (varMatch)
        locals.add(varMatch[1]!)
      const destructMatch = /^(?:export\s+)?(?:const|let|var)\s+[{\[]\s*([^}\]]+)[}\]]/.exec(rawLine.trim())
      if (destructMatch) {
        for (const part of destructMatch[1]!.split(',')) {
          const id = part.replace(/=.*$/, '').replace(/^.*:/, '').replace(/^\.\.\./, '').trim()
          if (/^[A-Za-z_$][\w$]*$/.test(id))
            locals.add(id)
        }
      }
    }
    for (const ch of maskedLine) {
      if (ch === '{') braceDepth++
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1)
    }
  }

  return locals
}

/**
 * Collect identifiers referenced as free expressions/types inside a handler body.
 */
function collectReferencedIdentifiers(body: string, paramName: string | null): Set<string> {
  const masked = maskNonCode(body)
  const stripped = masked.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ')
  const referenced = new Set<string>()

  // Collect identifiers declared locally inside the handler body so they aren't treated as free refs
  const localDeclared = new Set<string>()
  if (paramName)
    localDeclared.add(paramName)
  const localDeclRe = /\b(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g
  let dm: RegExpExecArray | null
  while ((dm = localDeclRe.exec(stripped)) !== null)
    localDeclared.add(dm[1]!)

  const identRe = /\b([A-Za-z_$][\w$]*)\b/g
  let im: RegExpExecArray | null
  while ((im = identRe.exec(stripped)) !== null) {
    const name = im[1]!
    if (JS_KEYWORDS.has(name) || localDeclared.has(name))
      continue
    // Skip property accesses (`foo.bar`)
    const prevIdx = im.index - 1
    if (prevIdx >= 0 && stripped[prevIdx] === '.')
      continue
    referenced.add(name)
  }

  return referenced
}

function rebaseImportSpecifier(source: string, fromDir: string, toDir: string): string {
  if (!source.startsWith('.'))
    return source
  const resolvedTarget = resolve(fromDir, source)
  let rel = normalizePosix(relative(toDir, resolvedTarget))
  if (!rel.startsWith('.'))
    rel = `./${rel}`
  return rel
}

function findProjectRootForRouteFile(filePath: string, routesDirs?: string[]): string | null {
  const abs = isAbsolute(filePath) ? filePath : resolve(filePath)
  const normalized = normalizePosix(abs)
  const dirs = normalizeRoutesDirs(routesDirs)

  for (const dir of dirs) {
    const marker = `/${dir}/`
    const idx = normalized.lastIndexOf(marker)
    if (idx !== -1)
      return normalized.slice(0, idx)
  }
  return null
}

function dedentBlockBody(bodyRaw: string, indentUnit: string): string {
  const rawLines = bodyRaw.replace(/^\r?\n/, '').replace(/\r?\n[ \t]*$/, '').split(/\r?\n/)
  const nonEmpty = rawLines.filter(l => l.trim().length > 0)
  if (nonEmpty.length === 0)
    return ''

  let minIndent = Infinity
  for (const line of nonEmpty) {
    const leading = line.length - line.trimStart().length
    if (leading < minIndent)
      minIndent = leading
  }
  if (!Number.isFinite(minIndent))
    minIndent = 0

  const baseIndent = indentUnit.repeat(2)
  return rawLines
    .map(l => l.trim().length === 0 ? '' : `${baseIndent}${l.slice(minIndent)}`)
    .join('\n')
}

function renderExtractedActionFile(
  match: InlineRouteMatch,
  target: DerivedActionTarget,
  routeImports: ParsedImport[],
  referenced: Set<string>,
  routeDir: string,
  targetDir: string,
  cfg: RuleContext['config'],
): string {
  const quote = cfg.format.quotes === 'double' ? '"' : '\''
  const indentUnit = cfg.format.indentStyle === 'tabs' ? '\t' : ' '.repeat(Math.max(1, cfg.format.indent || 2))

  const importLines: string[] = []
  let hasActionImport = false

  for (const imp of routeImports) {
    const rebased = rebaseImportSpecifier(imp.source, routeDir, targetDir)
    const usedDefault = imp.defaultBinding && referenced.has(imp.defaultBinding) ? imp.defaultBinding : undefined
    const usedNamespace = imp.namespaceBinding && referenced.has(imp.namespaceBinding) ? imp.namespaceBinding : undefined
    const usedNamed = imp.namedBindings.filter((b) => {
      if (imp.source === '@stacksjs/router' && b.imported === 'route' && !referenced.has(b.local))
        return false
      return referenced.has(b.local)
    })

    if (!usedDefault && !usedNamespace && usedNamed.length === 0)
      continue

    if (rebased === '@stacksjs/actions/runtime' && usedNamed.some(b => b.imported === 'Action'))
      hasActionImport = true

    const typePrefix = imp.isTypeOnly ? 'type ' : ''
    if (usedNamespace) {
      importLines.push(`import ${typePrefix}* as ${usedNamespace} from ${quote}${rebased}${quote}`)
      continue
    }

    const parts: string[] = []
    if (usedDefault)
      parts.push(usedDefault)
    if (usedNamed.length > 0) {
      const specs = usedNamed
        .map(b => `${b.isType ? 'type ' : ''}${b.imported}${b.local !== b.imported ? ` as ${b.local}` : ''}`)
        .join(', ')
      parts.push(`{ ${specs} }`)
    }
    importLines.push(`import ${typePrefix}${parts.join(', ')} from ${quote}${rebased}${quote}`)
  }

  if (!hasActionImport)
    importLines.unshift(`import { Action } from ${quote}@stacksjs/actions/runtime${quote}`)

  // Sort imports cleanly: type imports first, then external packages, then relative paths
  importLines.sort((a, b) => {
    const aType = /^import\s+type\b/.test(a) ? 0 : 1
    const bType = /^import\s+type\b/.test(b) ? 0 : 1
    if (aType !== bType)
      return aType - bType
    const aSrc = /from\s+['"]([^'"]+)['"]/.exec(a)?.[1] ?? ''
    const bSrc = /from\s+['"]([^'"]+)['"]/.exec(b)?.[1] ?? ''
    const aRel = aSrc.startsWith('.') ? 1 : 0
    const bRel = bSrc.startsWith('.') ? 1 : 0
    if (aRel !== bRel)
      return aRel - bRel
    return aSrc.localeCompare(bSrc)
  })

  const paramName = match.paramName || 'request'
  // Always let Stacks infer `request` — never carry `: any` / redundant type annotations into the Action.
  const handleSig = match.paramName
    ? `${match.isAsync ? 'async ' : ''}handle(${paramName})`
    : `${match.isAsync ? 'async ' : ''}handle()`

  const bodyLines = match.bodyIsBlock
    ? dedentBlockBody(match.bodyRaw, indentUnit)
    : `${indentUnit.repeat(2)}return ${match.bodyRaw}`

  const description = match.pathLiteral ? `${match.httpMethod} ${match.pathLiteral}` : target.actionName
  const actionBlock = [
    ...importLines,
    '',
    'export default new Action({',
    `${indentUnit}name: ${quote}${target.actionName}${quote},`,
    `${indentUnit}description: ${quote}${description}${quote},`,
    `${indentUnit}method: ${quote}${match.httpMethod}${quote},`,
    '',
    `${indentUnit}${handleSig} {`,
    bodyLines,
    `${indentUnit}},`,
    '})',
    '',
  ].join('\n')

  return formatPaddingLinesBetweenStatements(actionBlock)
}

function disambiguateTarget(
  projectRoot: string,
  base: DerivedActionTarget,
  httpMethod: string,
  actionsDir: string,
  claimedPaths: Set<string>,
): DerivedActionTarget {
  const cleanActionsDir = normalizePosix(actionsDir).replace(/^\/+|\/+$/g, '') || DEFAULT_ACTIONS_DIR
  const isAvailable = (rel: string): boolean => !claimedPaths.has(rel) && !existsSync(join(projectRoot, rel))

  if (isAvailable(base.relativeFilePath))
    return base

  // Try prefixing with HTTP method (e.g. `PostSearchAction`)
  const dirPart = dirname(base.actionSpecifier.replace(/^Actions\//, ''))
  const folderPrefix = dirPart === '.' ? '' : `${dirPart}/`
  const methodPrefix = toPascalCase(httpMethod.toLowerCase())
  if (!base.actionName.startsWith(methodPrefix)) {
    const candidateName = `${methodPrefix}${base.actionName}`
    const candidateRel = `${cleanActionsDir}/${folderPrefix}${candidateName}.ts`
    if (isAvailable(candidateRel)) {
      return {
        actionSpecifier: `Actions/${folderPrefix}${candidateName}`,
        relativeFilePath: candidateRel,
        actionName: candidateName,
      }
    }
  }

  // Fallback numeric suffix
  const stem = base.actionName.replace(/Action$/, '')
  for (let n = 2; n < 100; n++) {
    const candidateName = `${stem}${n}Action`
    const candidateRel = `${cleanActionsDir}/${folderPrefix}${candidateName}.ts`
    if (isAvailable(candidateRel)) {
      return {
        actionSpecifier: `Actions/${folderPrefix}${candidateName}`,
        relativeFilePath: candidateRel,
        actionName: candidateName,
      }
    }
  }

  return base
}

function pruneMovedImports(content: string, movedBindings: Set<string>): string {
  if (movedBindings.size === 0)
    return content

  // Build non-import body text to test which moved bindings are still used elsewhere in the route file
  const bodyWithoutImports = maskNonCode(content)
    .replace(/^import\s+(?:type\s+)?[\s\S]*?\s+from\s+['"][^'"]+['"]\s*;?$/gm, '')
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ')

  const isStillUsed = (name: string): boolean => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<!\\.)\\b${escaped}\\b`).test(bodyWithoutImports)
  }

  const unusedMoved = new Set<string>()
  for (const name of movedBindings) {
    if (!isStillUsed(name))
      unusedMoved.add(name)
  }
  if (unusedMoved.size === 0)
    return content

  // Only spaces and tabs after the module name: `\s*` there also took the line break, so a
  // rewritten import lost it and ran into whatever followed, such as a doc comment.
  const pruned = content.replace(/^import\s+(type\s+)?([\s\S]*?)\s+from\s+(['"][^'"]+['"])[ \t]*;?[ \t]*(\r?\n)?/gm, (full, typeKw, clauseRaw, sourceLit, trailingEol) => {
    const clause = String(clauseRaw).trim()
    const nsMatch = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(clause)
    if (nsMatch)
      return unusedMoved.has(nsMatch[1]!) ? '' : full

    const braceStart = clause.indexOf('{')
    const braceEnd = clause.lastIndexOf('}')
    if (braceStart !== -1 && braceEnd > braceStart) {
      const before = clause.slice(0, braceStart).replace(/,\s*$/, '').trim()
      const keptDefault = before && /^[A-Za-z_$][\w$]*$/.test(before) && !unusedMoved.has(before) ? before : ''
      const inner = clause.slice(braceStart + 1, braceEnd)
      const keptNamed: string[] = []
      let removedAny = Boolean(before && !keptDefault)

      for (const part of inner.split(',')) {
        const cleaned = part.trim()
        if (!cleaned)
          continue
        const specMatch = /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(cleaned)
        if (!specMatch) {
          keptNamed.push(cleaned)
          continue
        }
        const local = specMatch[3] ?? specMatch[2]!
        if (unusedMoved.has(local)) {
          removedAny = true
        }
        else {
          keptNamed.push(cleaned)
        }
      }

      if (!removedAny)
        return full
      if (!keptDefault && keptNamed.length === 0)
        return ''

      const parts: string[] = []
      if (keptDefault)
        parts.push(keptDefault)
      if (keptNamed.length > 0)
        parts.push(`{ ${keptNamed.join(', ')} }`)
      const typePrefix = typeKw ? 'type ' : ''
      return `import ${typePrefix}${parts.join(', ')} from ${sourceLit}${trailingEol ?? ''}`
    }

    if (/^[A-Za-z_$][\w$]*$/.test(clause) && unusedMoved.has(clause))
      return ''

    return full
  })

  // Ensure a clean blank line remains between imports and the first route statement
  // and collapse any excess blank lines left behind by removed imports.
  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = pruned.split(/\r?\n/)
  let lastImportLine = -1
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]!.trim()
    if (/^import\b/.test(trimmed) && !/^import\s*\(/.test(trimmed))
      lastImportLine = i
    else if (lastImportLine >= 0 && trimmed !== '' && !trimmed.startsWith('//') && !trimmed.startsWith('/*') && !trimmed.startsWith('*'))
      break
  }
  if (lastImportLine >= 0 && lastImportLine + 1 < lines.length && lines[lastImportLine + 1]!.trim() !== '')
    lines.splice(lastImportLine + 1, 0, '')

  return lines.join(eol).replace(/(\r?\n){3,}/g, `${eol}${eol}`)
}

export const noInlineRouteHandlersRule: RuleModule = {
  meta: {
    docs: 'Disallow multi-line inline route handlers in Stacks route files; extract logic to app/Actions/ and register 1 route per line',
    recommended: true,
  },

  check(content: string, context: RuleContext): LintIssue[] {
    const opts = (context.options && typeof context.options === 'object' ? context.options : {}) as NoInlineRouteHandlersOptions

    if (!isRouteFilePath(context.filePath, opts.routesDirs))
      return []

    if (opts.stacksOnly === true && !isStacksProjectForFile(context.filePath))
      return []

    const maxInlineLines = typeof opts.maxInlineLines === 'number' && opts.maxInlineLines >= 1
      ? opts.maxInlineLines
      : 1
    const actionsDir = opts.actionsDir || DEFAULT_ACTIONS_DIR

    const matches = findInlineRouteHandlers(content)
    const localBindings = collectTopLevelLocalBindings(content)
    const issues: LintIssue[] = []

    for (const match of matches) {
      if (match.handlerSpanLines <= maxInlineLines)
        continue

      const target = deriveActionTarget(context.filePath, match.httpMethod, match.pathLiteral, actionsDir)
      const routeLabel = match.pathLiteral ? `${match.httpMethod} ${match.pathLiteral}` : `route.${match.method}(...)`

      const referenced = collectReferencedIdentifiers(match.bodyRaw, match.paramName)
      const blockingLocals = Array.from(referenced).filter(id => localBindings.has(id))
      const blockingNote = blockingLocals.length > 0
        ? ` Note: references file-local helper(s) (${blockingLocals.join(', ')}) — move or export them before extracting.`
        : ' Run with `--fix` to extract automatically into an Action.'

      issues.push({
        filePath: context.filePath,
        line: match.callLine,
        column: match.callColumn,
        ruleId: RULE_ID,
        message: `Multi-line inline route handler for \`${routeLabel}\` (${match.handlerSpanLines} lines) is not allowed in route files; move logic to ${target.relativeFilePath}`,
        severity: 'error',
        help: `Keep route files declarative (1 route per line): register \`route.${match.method}(${match.pathRaw ?? "'...'"}, '${target.actionSpecifier}')\` and put handler logic in \`${target.relativeFilePath}\`.${blockingNote}`,
      })
    }

    return issues
  },

  fix(content: string, context: RuleContext): string {
    const opts = (context.options && typeof context.options === 'object' ? context.options : {}) as NoInlineRouteHandlersOptions

    if (!isRouteFilePath(context.filePath, opts.routesDirs))
      return content

    if (opts.stacksOnly === true && !isStacksProjectForFile(context.filePath))
      return content

    if (opts.extractToActions === false)
      return content

    const maxInlineLines = typeof opts.maxInlineLines === 'number' && opts.maxInlineLines >= 1
      ? opts.maxInlineLines
      : 1
    const actionsDir = opts.actionsDir || DEFAULT_ACTIONS_DIR

    const matches = findInlineRouteHandlers(content).filter(m => m.handlerSpanLines > maxInlineLines)
    if (matches.length === 0)
      return content

    const absRoutePath = isAbsolute(context.filePath) ? context.filePath : resolve(context.filePath)
    const projectRoot = findProjectRootForRouteFile(absRoutePath, opts.routesDirs)
    const canWriteToDisk = !context.dryRun && Boolean(projectRoot) && existsSync(dirname(absRoutePath))

    // Without a real project root on disk (or during dry-run when we still preview text if projectRoot exists),
    // skip writing files to disk. If projectRoot itself cannot be resolved, do not rewrite into dangling Action strings.
    if (!projectRoot)
      return content

    const routeImports = parseImports(content)
    const localBindings = collectTopLevelLocalBindings(content)
    const routeDir = dirname(absRoutePath)
    const quote = context.config.format.quotes === 'double' ? '"' : '\''
    const claimedPaths = new Set<string>()

    const replacements: Array<{ start: number, end: number, text: string }> = []
    const movedBindings = new Set<string>()

    for (const match of matches) {
      const referenced = collectReferencedIdentifiers(match.bodyRaw, match.paramName)
      const blockingLocals = Array.from(referenced).filter(id => localBindings.has(id))
      // Never break compilation by extracting handlers that depend on unexported route-file locals
      if (blockingLocals.length > 0)
        continue

      for (const id of referenced)
        movedBindings.add(id)

      const baseTarget = deriveActionTarget(absRoutePath, match.httpMethod, match.pathLiteral, actionsDir)
      const target = disambiguateTarget(projectRoot, baseTarget, match.httpMethod, actionsDir, claimedPaths)
      claimedPaths.add(target.relativeFilePath)

      const targetAbsPath = join(projectRoot, target.relativeFilePath)
      const actionCode = renderExtractedActionFile(
        match,
        target,
        routeImports,
        referenced,
        routeDir,
        dirname(targetAbsPath),
        context.config,
      )

      if (canWriteToDisk) {
        let shouldWrite = true
        if (existsSync(targetAbsPath)) {
          try {
            if (readFileSync(targetAbsPath, 'utf8') === actionCode)
              shouldWrite = false
          }
          catch {
            // proceed with write
          }
        }
        if (shouldWrite) {
          mkdirSync(dirname(targetAbsPath), { recursive: true })
          writeFileAtomic(targetAbsPath, actionCode)
        }
      }

      replacements.push({
        start: match.handlerStart,
        end: match.handlerEnd,
        text: `${quote}${target.actionSpecifier}${quote}`,
      })
    }

    if (replacements.length === 0)
      return content

    // Apply replacements from end to start so earlier offsets remain valid
    let out = content
    for (let i = replacements.length - 1; i >= 0; i--) {
      const rep = replacements[i]!
      out = out.slice(0, rep.start) + rep.text + out.slice(rep.end)
    }

    return pruneMovedImports(out, movedBindings)
  },
}
