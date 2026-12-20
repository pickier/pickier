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
   * Flag redundant `: any`, `: unknown`, `: Request`, `: EnhancedRequest`, or `: RequestInstance`
   * annotations on route/Action `request` parameters (auto-fixable).
   * Defaults to `true`.
   */
  noTypedRequestParam?: boolean
  /**
   * Flag `new URL(request.url, ...)` manual query parsing in routes/Actions.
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
   * When true, only enforce in projects detected as Stacks projects.
   * Enabled by default in `defaultConfig`; explicit rule config defaults to `false`.
   */
  stacksOnly?: boolean
}

const RULE_ID = 'pickier/stacks-route-hygiene'
const DEFAULT_ACTIONS_DIRS = ['app/Actions']
const CODE_FILE_EXT_RE = /\.(?:ts|js|mts|mjs|cts|cjs)$/i
const NON_TARGET_FILE_RE = /(?:\.d\.ts|\.(?:test|spec)\.(?:ts|js|mjs|cjs))$/i

// Redundant request type annotations in route callbacks & Action hooks
const ROUTE_TYPED_REQ_RE = /(\broute\.(?:get|post|put|patch|delete|options|any|match|fallback)\s*\([^;\n]*?(?:async\s+)?(?:function\s*)?\(\s*)(request|req)(\s*:\s*(?:any|unknown|Request|EnhancedRequest|RequestInstance)\b)(\s*(?:,|\)))/g
const ACTION_HOOK_TYPED_REQ_RE = /(\b(?:async\s+)?(?:handle|authorize|before)\s*\(\s*)(request|req)(\s*:\s*(?:any|unknown|Request|EnhancedRequest|RequestInstance)\b)(\s*(?:,|\)))/g

// Manual URL parsing on request.url
const MANUAL_URL_PARSE_RE = /\bnew\s+URL\s*\(\s*(?:request|req)\.url\b/g

// Manual JSON response construction
const MANUAL_RESPONSE_JSON_RE = /\bnew\s+Response\s*\(\s*JSON\.stringify\s*\(/g
const MANUAL_JSON_HELPER_RE = /\bjsonResponse\s*\(/g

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
 * Strip redundant `: any` / `: unknown` / `: Request` / `: EnhancedRequest` / `: RequestInstance`
 * annotations from route callback and Action hook `request` parameters.
 */
export function stripRedundantRequestTypeAnnotations(content: string, isRoute: boolean, isAction: boolean): string {
  const masked = maskNonCode(content)
  const edits: Array<{ start: number, end: number }> = []

  const collectFromRegex = (re: RegExp) => {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(masked)) !== null) {
      const annotationStart = m.index + m[1]!.length + m[2]!.length
      const annotationEnd = annotationStart + m[3]!.length
      edits.push({ start: annotationStart, end: annotationEnd })
    }
  }

  if (isRoute)
    collectFromRegex(ROUTE_TYPED_REQ_RE)
  if (isAction || hasStacksAction(masked))
    collectFromRegex(ACTION_HOOK_TYPED_REQ_RE)

  if (edits.length === 0)
    return content

  // Sort descending by start offset and deduplicate overlapping spans
  edits.sort((a, b) => b.start - a.start)
  let out = content
  let lastStart = Infinity
  for (const edit of edits) {
    if (edit.end > lastStart)
      continue
    out = out.slice(0, edit.start) + out.slice(edit.end)
    lastStart = edit.start
  }
  return out
}

export const stacksRouteHygieneRule: RuleModule = {
  meta: {
    docs: 'Flag non-idiomatic Stacks route and Action anti-patterns (redundant request: any, manual new URL(request.url), raw SQL strings, and manual JSON responses)',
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

    // 1) Redundant `: any` / `: Request` / `: EnhancedRequest` on `request` parameter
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

    // 3) Hand-rolled raw SQL in routes/Actions
    if (opts.noRawSql !== false) {
      const lexed = lexSource(content)
      for (const region of lexed.regions) {
        if (region.kind !== 'string' && region.kind !== 'template')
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
    }

    // 4) Hand-rolled JSON responses (`new Response(JSON.stringify(...))` or `jsonResponse(...)`)
    if (opts.noManualJsonResponse !== false) {
      const reportManualJson = (re: RegExp, label: string) => {
        re.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = re.exec(masked)) !== null) {
          // Ignore member calls like `helpers.jsonResponse(...)` only? Actually flag bare calls too, ignore declarations `function jsonResponse`
          if (label === 'jsonResponse') {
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
            message: `Avoid hand-rolled \`${label}(...)\` in Stacks routes/Actions`,
            severity: 'warning',
            help: 'Return plain objects directly from Actions or use `response.json(data, status)` / `response.unauthorized(...)` from `@stacksjs/router`.',
          })
        }
      }

      reportManualJson(MANUAL_RESPONSE_JSON_RE, 'new Response(JSON.stringify(...))')
      reportManualJson(MANUAL_JSON_HELPER_RE, 'jsonResponse')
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

    if (opts.noTypedRequestParam === false)
      return content

    return stripRedundantRequestTypeAnnotations(content, isRoute, isAction)
  },
}
