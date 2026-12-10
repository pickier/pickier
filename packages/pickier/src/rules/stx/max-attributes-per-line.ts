import type { LintIssue, RuleContext, RuleModule } from '../../types'
import type { StxTagToken, TextEdit } from './_parser'
import { applyTextEdits, isInsidePreformatted, parseStx } from './_parser'

export interface MaxAttributesPerLineOptions {
  /** Maximum attributes allowed on a single-line tag (default: 3). */
  singleline?: number | { max?: number }
  /** Maximum attributes allowed per line on a multi-line tag (default: 3). */
  multiline?: number | { max?: number }
  /** Shorthand to set both `singleline` and `multiline` at once. */
  max?: number
}

export type MaxAttributesPerLineConfig = number | MaxAttributesPerLineOptions

const RULE_ID = 'stx/max-attributes-per-line'

/** Kept in step with `defaultConfig.format.maxAttributesPerLine`. */
const DEFAULT_MAX_ATTRIBUTES = 3

function resolveLimitObject(
  val: unknown,
  defaultLimits: { singleline: number, multiline: number },
): { singleline: number, multiline: number } {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 1) {
    const n = Math.floor(val)
    return { singleline: n, multiline: n }
  }

  if (!val || typeof val !== 'object')
    return defaultLimits

  const opts = val as MaxAttributesPerLineOptions
  const base = typeof opts.max === 'number' && Number.isFinite(opts.max) && opts.max >= 1
    ? Math.floor(opts.max)
    : undefined

  const parseLimit = (limit: number | { max?: number } | undefined, fallback: number): number => {
    if (typeof limit === 'number' && Number.isFinite(limit) && limit >= 1)
      return Math.floor(limit)
    if (limit && typeof limit === 'object' && typeof limit.max === 'number' && Number.isFinite(limit.max) && limit.max >= 1)
      return Math.floor(limit.max)
    return fallback
  }

  return {
    singleline: parseLimit(opts.singleline, base ?? defaultLimits.singleline),
    multiline: parseLimit(opts.multiline, base ?? defaultLimits.multiline),
  }
}

export function resolveMaxAttributesOptions(
  options: unknown,
  fallback: MaxAttributesPerLineConfig = DEFAULT_MAX_ATTRIBUTES,
): { singleline: number, multiline: number } {
  const fallbackLimits = resolveLimitObject(fallback, { singleline: DEFAULT_MAX_ATTRIBUTES, multiline: DEFAULT_MAX_ATTRIBUTES })
  return resolveLimitObject(options, fallbackLimits)
}

function getIndentUnit(ctx: RuleContext): string {
  const size = ctx.config?.format?.indent ?? 2
  const style = ctx.config?.format?.indentStyle ?? 'spaces'
  return style === 'tabs' ? '\t' : ' '.repeat(size)
}

function shouldSkipTag(tok: StxTagToken): boolean {
  if (tok.kind !== 'open')
    return true
  if (tok.attributes.length === 0)
    return true
  return false
}

/**
 * Check whether an opening tag violates max-attributes-per-line.
 * Returns the list of offending attributes (those that should move to a new line).
 */
function findViolatingAttributes(
  tok: StxTagToken,
  singlelineMax: number,
  multilineMax: number,
): Array<{ attr: StxTagToken['attributes'][number], max: number }> {
  const attrs = tok.attributes
  if (attrs.length === 0)
    return []

  const isSingleLine = tok.line === tok.endLine
  if (isSingleLine) {
    if (attrs.length <= singlelineMax)
      return []
    // Every attribute beyond singlelineMax violates the limit
    return attrs.slice(singlelineMax).map(attr => ({ attr, max: singlelineMax }))
  }

  // Multiline tag: check how many attributes share each line (including the
  // closing line of a preceding multiline attribute value).
  const violations: Array<{ attr: StxTagToken['attributes'][number], max: number }> = []
  let currentLine = -1
  let prevEndLine = -1
  let countOnLine = 0
  for (const attr of attrs) {
    if (attr.line > currentLine) {
      currentLine = attr.line
      countOnLine = attr.line === prevEndLine ? 2 : 1
    }
    else {
      countOnLine++
    }
    if (countOnLine > multilineMax)
      violations.push({ attr, max: multilineMax })
    prevEndLine = attr.endLine
  }
  return violations
}

/**
 * Format an opening tag so that its attributes respect `singleline` and `multiline` limits.
 */
export function formatTagAttributes(
  source: string,
  tok: StxTagToken,
  baseIndent: string,
  indentUnit: string,
  singlelineMax: number,
  multilineMax: number,
): string {
  const attrs = tok.attributes
  if (attrs.length === 0)
    return source.slice(tok.start, tok.end)

  const close = tok.selfClosing ? '/>' : '>'
  const isSingleLine = tok.line === tok.endLine
  const needsMultiline = isSingleLine ? attrs.length > singlelineMax : true

  if (!needsMultiline)
    return source.slice(tok.start, tok.end)

  const attrIndent = baseIndent + indentUnit
  const attrLines: string[] = []
  let lineBuf: string[] = []
  const flush = () => {
    if (lineBuf.length > 0) {
      attrLines.push(`${attrIndent}${lineBuf.join(' ')}`)
      lineBuf = []
    }
  }
  for (const attr of attrs) {
    if (attr.raw.includes('\n')) {
      flush()
      attrLines.push(`${attrIndent}${attr.raw}`)
      continue
    }
    lineBuf.push(attr.raw)
    if (lineBuf.length >= multilineMax)
      flush()
  }
  flush()

  return `<${tok.tagName}\n${attrLines.join('\n')}\n${baseIndent}${close}`
}

export const maxAttributesPerLineRule: RuleModule = {
  meta: {
    docs: 'Enforce the maximum number of attributes per line on STX elements and components (default: 3 per line).',
    recommended: true,
  },

  check: (content, ctx) => {
    const fallback = ctx.config?.format?.maxAttributesPerLine ?? DEFAULT_MAX_ATTRIBUTES
    const { singleline, multiline } = resolveMaxAttributesOptions(ctx.options, fallback)
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (shouldSkipTag(tok))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const violations = findViolatingAttributes(tok, singleline, multiline)
      for (const { attr, max } of violations) {
        issues.push({
          filePath: ctx.filePath,
          line: attr.line,
          column: attr.column,
          ruleId: RULE_ID,
          message: `'${attr.name}' should be on a new line (maximum ${max} ${max === 1 ? 'attribute' : 'attributes'} per line on <${tok.tagName}>)`,
          severity: 'warning',
          help: `Put at most ${max} ${max === 1 ? 'attribute' : 'attributes'} per line on <${tok.tagName}>. Run with --fix to wrap attributes automatically, or configure 'stx/max-attributes-per-line'.`,
        })
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    const fallback = ctx.config?.format?.maxAttributesPerLine ?? DEFAULT_MAX_ATTRIBUTES
    const { singleline, multiline } = resolveMaxAttributesOptions(ctx.options, fallback)
    const parsed = parseStx(content)
    const indentUnit = getIndentUnit(ctx)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (shouldSkipTag(tok))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const violations = findViolatingAttributes(tok, singleline, multiline)
      if (violations.length === 0)
        continue

      const baseIndent = parsed.lines.lineIndent(tok.start)
      const replacement = formatTagAttributes(content, tok, baseIndent, indentUnit, singleline, multiline)
      if (replacement !== content.slice(tok.start, tok.end)) {
        edits.push({ start: tok.start, end: tok.end, replacement })
      }
    }

    return applyTextEdits(content, edits)
  },
}
