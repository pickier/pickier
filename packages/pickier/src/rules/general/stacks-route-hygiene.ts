import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource, maskNonCode } from '../../lexer'
import { isStacksProjectForFile } from './no-handrolled-migrations'
import { isRouteFilePath } from './no-inline-route-handlers'

export interface StacksRouteHygieneOptions {
  /**
   * Directory path segments (POSIX-normalized) containing route files.
   * Defaults to `['routes']`.
   */
  routesDirs?: string[]
  /**
   * Directory path segments (POSIX-normalized) containing Action files.
   * Defaults to `['app/Actions']`.
   */
  actionsDirs?: string[]
  /**
   * Flag redundant `: any`, `: unknown`, `: Request`, `: EnhancedRequest`, `: RequestInstance`,
   * or `: Record<string, any | unknown>` annotations on route/Action `request` parameters (auto-fixable).
   * Defaults to `true`.
   */
  noTypedRequestParam?: boolean
  /**
   * Flag `new URL(request.url, ...)` manual query parsing in routes/Actions
   * (auto-fixes direct `.searchParams.get(...)` calls to `request.get(...)`).
   * Defaults to `true`.
   */
  noManualUrlParsing?: boolean
  /**
   * Flag hand-rolled raw SQL strings and SQL clause concatenation in routes/Actions.
   * Defaults to `true`.
   */
  noRawSql?: boolean
  /**
   * Flag manual `new Response(JSON.stringify(...))` and `jsonResponse(...)` helpers in routes/Actions.
   * Defaults to `true`.
   */
  noManualJsonResponse?: boolean
  /**
   * Flag relative `../storage/framework/defaults/*` imports in routes/Actions
   * (auto-fixes to `@stacksjs/defaults/*`).
   * Defaults to `true`.
   */
  noRelativeDefaultsImport?: boolean
  /**
   * When true, only enforce in projects detected as Stacks projects.
   * Enabled by default in `defaultConfig`; explicit rule config defaults to `false`.
   */
  stacksOnly?: boolean
}

const RULE_ID = 'pickier/stacks-route-hygiene'
const DEFAULT_ACTIONS_DIRS = ['app/Actions']
const CODE_FILE_EXT_RE = /\.(?:ts|js|mts|mjs|cts|cjs)$/i
const NON_TARGET_FILE_RE = /(?:\.d\.ts|\.(?:test|spec)\.(?:ts|js|mjs|cjs))$/i

const REDUNDANT_REQ_TYPE_PAT = '(?:any|unknown|Request|EnhancedRequest|RequestInstance|Record<\\s*string\\s*,\\s*(?:any|unknown)\\s*>)'

// Redundant request type annotations in route callbacks & Action hooks (including named function expressions)
const ROUTE_TYPED_REQ_RE = new RegExp(
  `(\\broute\\.(?:get|post|put|patch|delete|options|any|match|fallback)\\s*\\([^;\\n]*?(?:async\\s+)?(?:function(?:\\s+[A-Za-z_$][\\w$]*)?\\s*)?\\(\\s*)(request|req)(\\s*:\\s*${REDUNDANT_REQ_TYPE_PAT})(\\s*(?:,|\\)))`,
  'g',
)
const ACTION_HOOK_TYPED_REQ_RE = new RegExp(
  `(\\b(?:async\\s+)?(?:handle|authorize|before)\\s*\\(\\s*)(request|req)(\\s*:\\s*${REDUNDANT_REQ_TYPE_PAT})(\\s*(?:,|\\)))`,
  'g',
)

// Manual URL parsing on request.url
const MANUAL_URL_PARSE_RE = /\bnew\s+URL\s*\(\s*(?:request|req)\.url\b/g
// Direct single-expression `new URL(request.url[, 'http://localhost']).searchParams.get('key')`
const INLINE_URL_SEARCH_PARAM_RE = /\bnew\s+URL\s*\(\s*(request|req)\.url(?:\s*,\s*['"`][^'"`]+['"`])?\s*\)\s*\.searchParams\.get\s*\(\s*(['"`][^'"`]+['"`])\s*\)/g

// Manual JSON response construction
const MANUAL_RESPONSE_JSON_RE = /\bnew\s+Response\s*\(\s*JSON\.stringify\s*\(/g
const MANUAL_JSON_HELPER_RE = /\bjsonResponse\s*\(/g

// Relative framework defaults import (`../storage/framework/defaults/...`)
const RELATIVE_DEFAULTS_IMPORT_RE = /(from\s+)(['"])(?:\.\.\/|\.\/)+storage\/framework\/defaults\/([^'"]+)\2/g

// Raw SQL detection inside string/template literals
const SQL_STATEMENT_RE = /\b(?:SELECT\s+(?:\*|[\w.`",\s()]+?)\s+FROM\s+[`"\w.]+\s*(?:WHERE|JOIN|INNER|LEFT|RIGHT|ORDER|GROUP|LIMIT|AS|\b[a-z]\b)|INSERT\s+INTO\s+[`"\w.]+|UPDATE\s+[`"\w.]+\s+SET\s+[`"\w.]+\s*=|DELETE\s+FROM\s+[`"\w.]+)/i
const SQL_PLACEHOLDER_CLAUSE_RE = /(?:\b(?:AND|OR|WHERE)\b[\s\S]*?(?:=\s*\?|\bLIKE\s+\?|\bIS\s+(?:NOT\s+)?NULL\b|\bIN\s*\(\s*\?))|(?:[a-z_]\w*\.[a-z_]\w*\s*=\s*\?\s+AND\b)|(?:\bLOWER\s*\(\s*(?:COALESCE\s*\()?[a-z_]\w*\.[a-z_]\w*[\s\S]*?\bLIKE\s+\?)/i
const SQL_CONCAT_ASSIGN_RE = /\b(?:where|sql|query|stmt|clause|having|orderBy)\s*\+=\s*(?:['"`])/gi

function normalizePosix(p: string): string {
  return p.replace(/\\/g, '/')
}

function normalizeDirs(dirs: string[] | undefined, fallback: string[]): string[] {
  if (!Array.isArray(dirs) || dirs.length === 0)
    return fallback
  const cleaned = dirs
    .map(d => normalizePosix(String(d)).replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
  return cleaned.length > 0 ? cleaned : fallback
}

export function isActionFilePath(filePath: string, actionsDirs?: string[]): boolean {
  const normalized = normalizePosix(filePath)
  if (!CODE_FILE_EXT_RE.test(normalized) || NON_TARGET_FILE_RE.test(normalized))
    return false
  if (
    normalized.includes('/storage/framework/defaults/')
    || normalized.startsWith('storage/framework/defaults/')
    || normalized.includes('/node_modules/')
    || normalized.includes('/dist/')
  ) {
    return false
  }

  const dirs = normalizeDirs(actionsDirs, DEFAULT_ACTIONS_DIRS)
  for (const dir of dirs) {
    const marker = `/${dir}/`
    if (normalized.includes(marker) || normalized.startsWith(`${dir}/`))
      return true
  }
  return false
}

export function isStacksRouteOrActionFile(filePath: string, routesDirs?: string[], actionsDirs?: string[]): boolean {
  return isRouteFilePath(filePath, routesDirs) || isActionFilePath(filePath, actionsDirs)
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

function hasStacksAction(masked: string): boolean {
  return /\bnew\s+Action\s*\(/.test(masked)
}

/**
 * Remove now-unused `RequestInstance` / `EnhancedRequest` type imports after
 * stripping redundant request parameter type annotations.
 */
function pruneUnusedRequestTypeImports(content: string, strippedTypes: Set<string>): string {
  if (strippedTypes.size === 0)
    return content

  const bodyWithoutImports = maskNonCode(content)
    .replace(/^import\s+(?:type\s+)?[\s\S]*?\s+from\s+['"][^'"]+['"]\s*;?$/gm, '')
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ')

  const unused = new Set<string>()
  for (const name of strippedTypes) {
    if (name !== 'RequestInstance' && name !== 'EnhancedRequest')
      continue
    if (!new RegExp(`(?<!\\.)\\b${name}\\b`).test(bodyWithoutImports))
      unused.add(name)
  }
  if (unused.size === 0)
    return content

  return content.replace(/^import\s+(type\s+)?\{\s*([^}]+)\s*\}\s+from\s+(['"][^'"]+['"])\s*;?[ \t]*(\r?\n)?/gm, (full, typeKw, inner, sourceLit, trailingEol) => {
    const specs = String(inner).split(',').map(s => s.trim()).filter(Boolean)
    let removed = false
    const kept: string[] = []
    for (const spec of specs) {
      const m = /^(?:type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(spec)
      const local = m ? (m[2] ?? m[1]!) : ''
      if (local && unused.has(local)) {
        removed = true
      }
      else {
        kept.push(spec)
      }
    }
    if (!removed)
      return full
    if (kept.length === 0)
      return ''
    return `import ${typeKw ? 'type ' : ''}{ ${kept.join(', ')} } from ${sourceLit}${trailingEol ?? ''}`
  })
}

/**
 * Strip redundant `: any` / `: unknown` / `: Request` / `: EnhancedRequest` / `: RequestInstance`
 * / `: Record<string, any | unknown>` annotations from route callback and Action hook `request` parameters.
 */
export function stripRedundantRequestTypeAnnotations(content: string, isRoute: boolean, isAction: boolean): string {
  const masked = maskNonCode(content)
  const edits: Array<{ start: number, end: number, typeName: string }> = []

  const collectFromRegex = (re: RegExp) => {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(masked)) !== null) {
      const annotationStart = m.index + m[1]!.length + m[2]!.length
      const annotationEnd = annotationStart + m[3]!.length
      const typeName = content.slice(annotationStart, annotationEnd).replace(/^\s*:\s*/, '').trim()
      edits.push({ start: annotationStart, end: annotationEnd, typeName })
    }
  }

  if (isRoute)
    collectFromRegex(ROUTE_TYPED_REQ_RE)
  if (isAction || hasStacksAction(masked))
    collectFromRegex(ACTION_HOOK_TYPED_REQ_RE)

  if (edits.length === 0)
    return content

  edits.sort((a, b) => b.start - a.start)
  let out = content
  let lastStart = Infinity
  const strippedTypes = new Set<string>()
  for (const edit of edits) {
    if (edit.end > lastStart)
      continue
    out = out.slice(0, edit.start) + out.slice(edit.end)
    strippedTypes.add(edit.typeName)
    lastStart = edit.start
  }

  return pruneUnusedRequestTypeImports(out, strippedTypes)
}

/**
 * Rewrite inline `new URL(request.url[, '...']).searchParams.get('key')` calls
 * into idiomatic `request.get('key')`.
 */
function fixInlineUrlSearchParamReads(content: string): string {
  const masked = maskNonCode(content)
  const edits: Array<{ start: number, end: number, replacement: string }> = []

  INLINE_URL_SEARCH_PARAM_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = INLINE_URL_SEARCH_PARAM_RE.exec(masked)) !== null) {
    const start = m.index
    const end = start + m[0].length
    const original = content.slice(start, end)
    const origMatch = /\bnew\s+URL\s*\(\s*(request|req)\.url(?:\s*,\s*['"`][^'"`]+['"`])?\s*\)\s*\.searchParams\.get\s*\(\s*(['"`][^'"`]+['"`])\s*\)/.exec(original)
    if (!origMatch)
      continue
    edits.push({ start, end, replacement: `${origMatch[1]}.get(${origMatch[2]})` })
  }

  if (edits.length === 0)
    return content

  let out = content
  for (let i = edits.length - 1; i >= 0; i--) {
    const e = edits[i]!
    out = out.slice(0, e.start) + e.replacement + out.slice(e.end)
  }
  return out
}

function fixRelativeDefaultsImports(content: string): string {
  return content.replace(RELATIVE_DEFAULTS_IMPORT_RE, '$1$2@stacksjs/defaults/$3$2')
}

export const stacksRouteHygieneRule: RuleModule = {
  meta: {
    docs: 'Flag non-idiomatic Stacks route and Action anti-patterns (redundant request: any, manual new URL(request.url), raw SQL strings, manual JSON responses, and relative defaults imports)',
    recommended: true,
  },

  check(content: string, context: RuleContext): LintIssue[] {
    const opts = (context.options && typeof context.options === 'object' ? context.options : {}) as StacksRouteHygieneOptions

    const isRoute = isRouteFilePath(context.filePath, opts.routesDirs)
    const isAction = isActionFilePath(context.filePath, opts.actionsDirs)
    if (!isRoute && !isAction)
      return []

    if (opts.stacksOnly === true && !isStacksProjectForFile(context.filePath))
      return []

    const masked = maskNonCode(content)
    const lineStarts = buildLineStarts(content)
    const issues: LintIssue[] = []
    const reportedSqlLines = new Set<number>()

    // 1) Redundant `: any` / `: Request` / `: EnhancedRequest` / `: RequestInstance` on `request` parameter
    if (opts.noTypedRequestParam !== false) {
      const checkTypedReq = (re: RegExp) => {
        re.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = re.exec(masked)) !== null) {
          const paramOffset = m.index + m[1]!.length
          const loc = offsetToLineCol(lineStarts, paramOffset)
          const paramName = m[2]!
          const typeText = content.slice(paramOffset + paramName.length, paramOffset + paramName.length + m[3]!.length).trim()
          issues.push({
            filePath: context.filePath,
            line: loc.line,
            column: loc.column,
            ruleId: RULE_ID,
            message: `Unnecessary type annotation \`${paramName}${typeText}\`; Stacks automatically infers the typed request`,
            severity: 'warning',
            help: `Remove \`${typeText}\` and write \`${paramName}\` directly so Stacks infers route params, validation fields, and request helpers automatically. Run with \`--fix\` to strip it.`,
          })
        }
      }

      if (isRoute)
        checkTypedReq(ROUTE_TYPED_REQ_RE)
      if (isAction || hasStacksAction(masked))
        checkTypedReq(ACTION_HOOK_TYPED_REQ_RE)
    }

    // 2) Manual `new URL(request.url, ...)` parsing
    if (opts.noManualUrlParsing !== false) {
      MANUAL_URL_PARSE_RE.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = MANUAL_URL_PARSE_RE.exec(masked)) !== null) {
        const loc = offsetToLineCol(lineStarts, m.index)
        issues.push({
          filePath: context.filePath,
          line: loc.line,
          column: loc.column,
          ruleId: RULE_ID,
          message: 'Avoid manually parsing `request.url` with `new URL(...)` in Stacks routes/Actions',
          severity: 'warning',
          help: 'Use Stacks request helpers instead: `request.get(\'key\')`, `request.string(\'key\')`, `request.integer(\'key\')`, or `request.query`.',
        })
      }
    }

    // 3) Hand-rolled raw SQL in routes/Actions (coalesce multi-line templates so one query emits one diagnostic)
    if (opts.noRawSql !== false) {
      const lexed = lexSource(content)
      const reportedTemplates = new Set<number>()

      // Check full template literals once each
      for (const [tplStart, tplEnd] of lexed.templates) {
        const rawTpl = content.slice(tplStart, Math.min(content.length, tplEnd + 1))
        if (rawTpl.length < 12)
          continue
        if (SQL_STATEMENT_RE.test(rawTpl) || SQL_PLACEHOLDER_CLAUSE_RE.test(rawTpl)) {
          const loc = offsetToLineCol(lineStarts, tplStart)
          reportedTemplates.add(tplStart)
          if (!reportedSqlLines.has(loc.line)) {
            reportedSqlLines.add(loc.line)
            const hasInterpolation = rawTpl.includes('\x24{')
            issues.push({
              filePath: context.filePath,
              line: loc.line,
              column: loc.column,
              ruleId: RULE_ID,
              message: hasInterpolation
                ? 'Avoid interpolated raw SQL template in Stacks routes/Actions'
                : 'Avoid hand-rolled raw SQL in Stacks routes/Actions',
              severity: 'warning',
              help: hasInterpolation
                ? 'Use Stacks ORM models (`Model.where(...).get()`) or `@stacksjs/database` query builder (`db.selectFrom(...)`) to avoid SQL injection and dialect drift.'
                : 'Use Stacks ORM models (`Model.where(...).get()`) or the typed `@stacksjs/database` query builder (`db.selectFrom(...)`) instead of raw SQL strings.',
            })
          }
        }
      }

      // Check single/double-quoted string literals
      for (const region of lexed.regions) {
        if (region.kind !== 'string')
          continue
        const text = content.slice(region.start, region.end)
        if (text.length < 10)
          continue
        if (SQL_STATEMENT_RE.test(text) || SQL_PLACEHOLDER_CLAUSE_RE.test(text)) {
          const loc = offsetToLineCol(lineStarts, region.start)
          if (!reportedSqlLines.has(loc.line)) {
            reportedSqlLines.add(loc.line)
            issues.push({
              filePath: context.filePath,
              line: loc.line,
              column: loc.column,
              ruleId: RULE_ID,
              message: 'Avoid hand-rolled raw SQL in Stacks routes/Actions',
              severity: 'warning',
              help: 'Use Stacks ORM models (`Model.where(...).get()`) or the typed `@stacksjs/database` query builder (`db.selectFrom(...)`) instead of raw SQL strings.',
            })
          }
        }
      }

      // Also catch incremental SQL string concatenation (`where += '...'`)
      SQL_CONCAT_ASSIGN_RE.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = SQL_CONCAT_ASSIGN_RE.exec(masked)) !== null) {
        const loc = offsetToLineCol(lineStarts, m.index)
        if (!reportedSqlLines.has(loc.line)) {
          reportedSqlLines.add(loc.line)
          issues.push({
            filePath: context.filePath,
            line: loc.line,
            column: loc.column,
            ruleId: RULE_ID,
            message: 'Avoid concatenating raw SQL clauses in Stacks routes/Actions',
            severity: 'warning',
            help: 'Compose conditional filters with Stacks ORM or `@stacksjs/database` query builder (`if (q) query = query.where(...)`) instead of string concatenation.',
          })
        }
      }
      void reportedTemplates
    }

    // 4) Hand-rolled JSON responses (`new Response(JSON.stringify(...))` or `jsonResponse(...)`)
    if (opts.noManualJsonResponse !== false) {
      const reportManualJson = (re: RegExp, display: string, isJsonHelper: boolean) => {
        re.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = re.exec(masked)) !== null) {
          if (isJsonHelper) {
            const before = masked.slice(Math.max(0, m.index - 15), m.index)
            if (/\bfunction\s+$/.test(before))
              continue
          }
          const loc = offsetToLineCol(lineStarts, m.index)
          issues.push({
            filePath: context.filePath,
            line: loc.line,
            column: loc.column,
            ruleId: RULE_ID,
            message: `Avoid hand-rolled \`${display}\` in Stacks routes/Actions`,
            severity: 'warning',
            help: 'Return plain objects directly from Actions or use `response.json(data, status)` / `response.unauthorized(...)` from `@stacksjs/router`.',
          })
        }
      }

      reportManualJson(MANUAL_RESPONSE_JSON_RE, 'new Response(JSON.stringify(...))', false)
      reportManualJson(MANUAL_JSON_HELPER_RE, 'jsonResponse(...)', true)
    }

    // 5) Relative `../storage/framework/defaults/*` imports
    if (opts.noRelativeDefaultsImport !== false) {
      RELATIVE_DEFAULTS_IMPORT_RE.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = RELATIVE_DEFAULTS_IMPORT_RE.exec(content)) !== null) {
        const loc = offsetToLineCol(lineStarts, m.index)
        issues.push({
          filePath: context.filePath,
          line: loc.line,
          column: loc.column,
          ruleId: RULE_ID,
          message: `Import framework defaults via \`@stacksjs/defaults/${m[3]}\` instead of relative \`storage/framework/defaults/\` paths`,
          severity: 'warning',
          help: `Replace with \`@stacksjs/defaults/${m[3]}\` (auto-fixable with \`--fix\`).`,
        })
      }
    }

    return issues
  },

  fix(content: string, context: RuleContext): string {
    const opts = (context.options && typeof context.options === 'object' ? context.options : {}) as StacksRouteHygieneOptions

    const isRoute = isRouteFilePath(context.filePath, opts.routesDirs)
    const isAction = isActionFilePath(context.filePath, opts.actionsDirs)
    if (!isRoute && !isAction)
      return content

    if (opts.stacksOnly === true && !isStacksProjectForFile(context.filePath))
      return content

    let out = content
    if (opts.noTypedRequestParam !== false)
      out = stripRedundantRequestTypeAnnotations(out, isRoute, isAction)
    if (opts.noManualUrlParsing !== false)
      out = fixInlineUrlSearchParamReads(out)
    if (opts.noRelativeDefaultsImport !== false)
      out = fixRelativeDefaultsImports(out)
    return out
  },
}
