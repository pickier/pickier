import type { LintIssue, RuleContext, RuleModule } from '../../types'
import type { StxTagToken, TextEdit } from './_parser'
import { applyTextEdits, isInsidePreformatted, parseStx } from './_parser'

export interface MaxAttributesPerLineOptions {
  /** Maximum attributes allowed on a single-line tag (default: 1). */
  singleline?: number | { max?: number }
  /** Maximum attributes allowed per line on a multi-line tag (default: 1). */
  multiline?: number | { max?: number }
  /** Shorthand to set both `singleline` and `multiline` at once. */
  max?: number
}

const RULE_ID = 'stx/max-attributes-per-line'

export function resolveMaxAttributesOptions(options: unknown, fallbackMax = 1): { singleline: number, multiline: number } {
  const defaultVal = Math.max(1, Math.floor(fallbackMax))
  if (typeof options === 'number' && Number.isFinite(options) && options >= 1)
    return { singleline: Math.floor(options), multiline: Math.floor(options) }

  if (!options || typeof options !== 'object')
    return { singleline: defaultVal, multiline: defaultVal }

  const opts = options as MaxAttributesPerLineOptions
  const base = typeof opts.max === 'number' && Number.isFinite(opts.max) && opts.max >= 1
    ? Math.floor(opts.max)
    : defaultVal

  const parseLimit = (val: number | { max?: number } | undefined, fallback: number): number => {
    if (typeof val === 'number' && Number.isFinite(val) && val >= 1)
      return Math.floor(val)
    if (val && typeof val === 'object' && typeof val.max === 'number' && Number.isFinite(val.max) && val.max >= 1)
      return Math.floor(val.max)
    return fallback
  }

  return {
    singleline: parseLimit(opts.singleline, base),
    multiline: parseLimit(opts.multiline, base),
  }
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

  // Multiline tag: check how many attributes share each line
  const violations: Array<{ attr: StxTagToken['attributes'][number], max: number }> = []
  let currentLine = -1
  let countOnLine = 0
  for (const attr of attrs) {
    if (attr.line !== currentLine) {
      currentLine = attr.line
      countOnLine = 1
    }
    else {
      countOnLine++
      if (countOnLine > multilineMax)
        violations.push({ attr, max: multilineMax })
    }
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
  for (let i = 0; i < attrs.length; i += multilineMax) {
    const chunk = attrs.slice(i, i + multilineMax).map(a => a.raw)
    attrLines.push(`${attrIndent}${chunk.join(' ')}`)
  }

  return `<${tok.tagName}\n${attrLines.join('\n')}\n${baseIndent}${close}`
}

export const maxAttributesPerLineRule: RuleModule = {
  meta: {
    docs: 'Enforce the maximum number of attributes per line on STX elements and components (default: 1 per line).',
    recommended: true,
  },

  check: (content, ctx) => {
    const fallback = ctx.config?.format?.maxAttributesPerLine ?? 1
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
    const fallback = ctx.config?.format?.maxAttributesPerLine ?? 1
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
