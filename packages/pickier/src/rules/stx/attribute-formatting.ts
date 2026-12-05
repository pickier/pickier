import type { LintIssue, RuleContext, RuleModule } from '../../types'
import type { StxAttribute, TextEdit } from './_parser'
import { applyTextEdits, isInsidePreformatted, parseStx } from './_parser'

function getIndentUnit(ctx: RuleContext): string {
  const size = ctx.config?.format?.indent ?? 2
  const style = ctx.config?.format?.indentStyle ?? 'spaces'
  return style === 'tabs' ? '\t' : ' '.repeat(size)
}

// ---------------------------------------------------------------------------
// stx/first-attribute-linebreak
// ---------------------------------------------------------------------------

export const firstAttributeLinebreakRule: RuleModule = {
  meta: {
    docs: 'Enforce the location of the first attribute on multiline STX elements and components.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length === 0)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      // Only enforce on multiline tags (where opening tag spans multiple lines)
      if (tok.line === tok.endLine)
        continue

      const firstAttr = tok.attributes[0]!
      if (firstAttr.line === tok.line) {
        issues.push({
          filePath: ctx.filePath,
          line: firstAttr.line,
          column: firstAttr.column,
          ruleId: 'stx/first-attribute-linebreak',
          message: `Expected a linebreak before first attribute '${firstAttr.name}' on multiline <${tok.tagName}>`,
          severity: 'warning',
          help: 'Place the first attribute on its own line below the opening tag name when a tag spans multiple lines.',
        })
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    const parsed = parseStx(content)
    const indentUnit = getIndentUnit(ctx)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length === 0)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      if (tok.line === tok.endLine)
        continue

      const firstAttr = tok.attributes[0]!
      if (firstAttr.line === tok.line) {
        const tagNameEnd = tok.start + 1 + tok.tagName.length
        const baseIndent = parsed.lines.lineIndent(tok.start)
        edits.push({
          start: tagNameEnd,
          end: firstAttr.start,
          replacement: `\n${baseIndent}${indentUnit}`,
        })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/html-closing-bracket-newline
// ---------------------------------------------------------------------------

export const htmlClosingBracketNewlineRule: RuleModule = {
  meta: {
    docs: 'Require a line break before the closing bracket of multiline tags and disallow one on single-line tags.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length === 0)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const lastAttr = tok.attributes[tok.attributes.length - 1]!
      const isTagMultiline = lastAttr.endLine > tok.line

      if (isTagMultiline && !tok.closingBracketOnNewLine) {
        const pos = parsed.lines.lineCol(tok.closeBracketStart)
        issues.push({
          filePath: ctx.filePath,
          line: pos.line,
          column: pos.column,
          ruleId: 'stx/html-closing-bracket-newline',
          message: `Expected a line break before '${tok.selfClosing ? '/>' : '>'}' on multiline <${tok.tagName}>`,
          severity: 'warning',
          help: 'Place the closing bracket of a multiline tag on a new line aligned with the opening tag.',
        })
      }
      else if (!isTagMultiline && tok.closingBracketOnNewLine) {
        const pos = parsed.lines.lineCol(tok.closeBracketStart)
        issues.push({
          filePath: ctx.filePath,
          line: pos.line,
          column: pos.column,
          ruleId: 'stx/html-closing-bracket-newline',
          message: `Expected no line break before '${tok.selfClosing ? '/>' : '>'}' on single-line <${tok.tagName}>`,
          severity: 'warning',
          help: 'Keep the closing bracket on the same line for single-line tags.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length === 0)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const lastAttr = tok.attributes[tok.attributes.length - 1]!
      const isTagMultiline = lastAttr.endLine > tok.line

      if (isTagMultiline && !tok.closingBracketOnNewLine) {
        const baseIndent = parsed.lines.lineIndent(tok.start)
        edits.push({
          start: lastAttr.end,
          end: tok.closeBracketStart,
          replacement: `\n${baseIndent}`,
        })
      }
      else if (!isTagMultiline && tok.closingBracketOnNewLine) {
        edits.push({
          start: lastAttr.end,
          end: tok.closeBracketStart,
          replacement: tok.selfClosing ? ' ' : '',
        })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/html-closing-bracket-spacing
// ---------------------------------------------------------------------------

export const htmlClosingBracketSpacingRule: RuleModule = {
  meta: {
    docs: 'Enforce consistent spacing before tag closing brackets (`>` vs ` />`) and after `<` / `</`.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' && tok.kind !== 'close')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      if (tok.hasLeadingSpace) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column + (tok.kind === 'close' ? 2 : 1),
          ruleId: 'stx/html-closing-bracket-spacing',
          message: `Expected no space after '${tok.kind === 'close' ? '</' : '<'}' in <${tok.kind === 'close' ? '/' : ''}${tok.tagName}>`,
          severity: 'warning',
          help: 'Remove extra whitespace immediately after the opening angle bracket.',
        })
      }

      if (tok.closingBracketOnNewLine)
        continue

      if (tok.selfClosing) {
        if (tok.trailingSpaceCount !== 1) {
          const pos = parsed.lines.lineCol(tok.closeBracketStart)
          issues.push({
            filePath: ctx.filePath,
            line: pos.line,
            column: pos.column,
            ruleId: 'stx/html-closing-bracket-spacing',
            message: tok.trailingSpaceCount === 0
              ? `Expected a space before '/>' in <${tok.tagName} />`
              : `Expected a single space before '/>' in <${tok.tagName} />`,
            severity: 'warning',
            help: 'Use exactly one space before `/>` on single-line self-closing tags.',
          })
        }
      }
      else if (tok.trailingSpaceCount > 0) {
        const pos = parsed.lines.lineCol(tok.closeBracketStart)
        issues.push({
          filePath: ctx.filePath,
          line: pos.line,
          column: pos.column,
          ruleId: 'stx/html-closing-bracket-spacing',
          message: `Expected no space before '>' in <${tok.kind === 'close' ? '/' : ''}${tok.tagName}>`,
          severity: 'warning',
          help: 'Remove trailing whitespace before `>`.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' && tok.kind !== 'close')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      if (tok.hasLeadingSpace) {
        const prefixLen = tok.kind === 'close' ? 2 : 1
        const nameIdx = content.indexOf(tok.tagName, tok.start + prefixLen)
        if (nameIdx > tok.start + prefixLen) {
          edits.push({ start: tok.start + prefixLen, end: nameIdx, replacement: '' })
        }
      }

      if (tok.closingBracketOnNewLine)
        continue

      const contentEnd = tok.kind === 'open' && tok.attributes.length > 0
        ? tok.attributes[tok.attributes.length - 1]!.end
        : content.indexOf(tok.tagName, tok.start) + tok.tagName.length

      if (tok.selfClosing) {
        if (tok.trailingSpaceCount !== 1) {
          edits.push({ start: contentEnd, end: tok.closeBracketStart, replacement: ' ' })
        }
      }
      else if (tok.trailingSpaceCount > 0) {
        edits.push({ start: contentEnd, end: tok.closeBracketStart, replacement: '' })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/attribute-quotes
// ---------------------------------------------------------------------------

export const attributeQuotesRule: RuleModule = {
  meta: {
    docs: 'Enforce consistent double quotes on STX/HTML attribute values.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (!attr.hasEqual || attr.isTemplateDirective || attr.value === null)
          continue
        if (attr.quote === '"')
          continue
        // Allow single quotes when the value contains a double quote (e.g. `:title='Say "hi"'`)
        if (attr.quote === '\'' && attr.value.includes('"'))
          continue

        issues.push({
          filePath: ctx.filePath,
          line: attr.line,
          column: attr.column,
          ruleId: 'stx/attribute-quotes',
          message: attr.quote === null
            ? `Expected double quotes around attribute value for '${attr.name}'`
            : `Expected double quotes instead of single quotes for attribute '${attr.name}'`,
          severity: 'warning',
          help: 'Use double quotes for HTML/STX attribute values (e.g. `class="card"`).',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (!attr.hasEqual || attr.isTemplateDirective || attr.value === null)
          continue
        if (attr.quote === '"')
          continue
        if (attr.quote === '\'' && attr.value.includes('"'))
          continue
        if (attr.quote === null && attr.value.includes('"'))
          continue

        const valReplaceStart = attr.quote ? attr.valueStart - 1 : attr.valueStart
        const valReplaceEnd = attr.quote ? attr.valueEnd + 1 : attr.valueEnd
        edits.push({
          start: valReplaceStart,
          end: valReplaceEnd,
          replacement: `"${attr.value}"`,
        })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-spaces-around-equal-signs-in-attribute
// ---------------------------------------------------------------------------

export const noSpacesAroundEqualSignsInAttributeRule: RuleModule = {
  meta: {
    docs: 'Disallow whitespace around `=` in HTML/STX attributes.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (!attr.hasEqual || attr.isTemplateDirective)
          continue
        if (attr.spacesBeforeEqual > 0 || attr.spacesAfterEqual > 0) {
          const pos = parsed.lines.lineCol(attr.equalStart)
          issues.push({
            filePath: ctx.filePath,
            line: pos.line,
            column: pos.column,
            ruleId: 'stx/no-spaces-around-equal-signs-in-attribute',
            message: `Unexpected spaces around '=' in attribute '${attr.name}'`,
            severity: 'warning',
            help: 'Remove spaces before and after `=` in HTML/STX attributes (e.g. `type="button"`).',
          })
        }
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (!attr.hasEqual || attr.isTemplateDirective)
          continue
        if (attr.spacesBeforeEqual > 0 || attr.spacesAfterEqual > 0) {
          const valStart = attr.quote ? attr.valueStart - 1 : attr.valueStart
          edits.push({
            start: attr.nameEnd,
            end: valStart,
            replacement: '=',
          })
        }
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-multi-spaces
// ---------------------------------------------------------------------------

export const noMultiSpacesRule: RuleModule = {
  meta: {
    docs: 'Disallow multiple consecutive spaces between attributes inside STX/HTML opening tags.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length === 0)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      // Check gap between tag name and first attribute, and between consecutive attributes on the same line
      let prevEnd = content.indexOf(tok.tagName, tok.start) + tok.tagName.length
      for (const attr of tok.attributes) {
        const gap = content.slice(prevEnd, attr.start)
        if (!gap.includes('\n') && gap.length > 1) {
          const pos = parsed.lines.lineCol(prevEnd)
          issues.push({
            filePath: ctx.filePath,
            line: pos.line,
            column: pos.column,
            ruleId: 'stx/no-multi-spaces',
            message: `Multiple spaces found before attribute '${attr.name}'`,
            severity: 'warning',
            help: 'Use a single space between tag name and attributes.',
          })
        }
        prevEnd = attr.end
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length === 0)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      let prevEnd = content.indexOf(tok.tagName, tok.start) + tok.tagName.length
      for (const attr of tok.attributes) {
        const gap = content.slice(prevEnd, attr.start)
        if (!gap.includes('\n') && gap.length > 1) {
          edits.push({ start: prevEnd, end: attr.start, replacement: ' ' })
        }
        prevEnd = attr.end
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/attributes-order
// ---------------------------------------------------------------------------

/**
 * Canonical STX/Vue-inspired attribute grouping:
 * 0: Structural list rendering (`:for`, `v-for`, `x-for`, `:key`, `key`)
 * 1: Conditionals (`:if`, `:else-if`, `:else`, `:show`, `v-if`, `v-else-if`, `v-else`, `v-show`, `x-show`)
 * 2: Identity & element type (`id`, `:id`, `ref`, `type`, `name`, `role`, `rel`, `target`, `href`, `:href`, `src`, `:src`, `to`, `:to`, `for`, `:for` on `<label>`)
 * 3: Styling (`class`, `:class`, `style`, `:style`)
 * 4: Static / global HTML attributes (`placeholder`, `aria-*`, `data-*`, `testID`, etc.)
 * 5: Dynamic bindings (`:disabled`, `:portal`, `:value`, `:aria-*`, etc.)
 * 6: Event listeners (`@click`, `@input`, `@submit`, `v-on:*`, `x-on:*`)
 * 7: Content directives (`:text`, `:html`, `v-text`, `v-html`, `x-text`, `x-html`)
 */
function attributeOrderRank(attr: StxAttribute, tagName: string): number {
  const name = attr.name
  const base = attr.baseName

  // On `<label>`, `:for` is the HTML `for` attribute (pointing to an input id), not a loop directive
  const isLabel = tagName.toLowerCase() === 'label'

  if (!isLabel && (name === ':for' || name === 'v-for' || name === 'x-for'))
    return 0
  if (name === ':key' || name === 'key')
    return 1
  if (name === ':if' || name === ':else-if' || name === ':else' || name === ':show'
    || name === 'v-if' || name === 'v-else-if' || name === 'v-else' || name === 'v-show' || name === 'x-show')
    return 2
  if (base === 'id' || base === 'ref' || base === 'type' || base === 'name' || base === 'role'
    || base === 'rel' || base === 'target' || base === 'href' || base === 'src' || base === 'to'
    || (isLabel && base === 'for'))
    return 3
  if (base === 'class' || base === 'style')
    return 4
  if (name === ':text' || name === ':html' || name === 'v-text' || name === 'v-html' || name === 'x-text' || name === 'x-html')
    return 8
  if (attr.isEvent)
    return 7
  if (attr.isDynamic)
    return 6
  return 5
}

function isOrdered(attrs: StxAttribute[], tagName: string): boolean {
  let prevRank = -1
  for (const attr of attrs) {
    const rank = attributeOrderRank(attr, tagName)
    if (rank < prevRank)
      return false
    prevRank = rank
  }
  return true
}

function sortAttributes(attrs: StxAttribute[], tagName: string): StxAttribute[] {
  return attrs
    .map((attr, idx) => ({ attr, idx, rank: attributeOrderRank(attr, tagName) }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map(item => item.attr)
}

export const attributesOrderRule: RuleModule = {
  meta: {
    docs: 'Enforce a consistent, readable order of attributes on STX elements and components.',
    recommended: false,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length < 2 || tok.hasTemplateDirective)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      let prevRank = -1
      let prevAttr: StxAttribute | null = null
      for (const attr of tok.attributes) {
        const rank = attributeOrderRank(attr, tok.tagName)
        if (prevAttr && rank < prevRank) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/attributes-order',
            message: `Attribute '${attr.name}' should come before '${prevAttr.name}' on <${tok.tagName}>`,
            severity: 'warning',
            help: 'Order attributes as: directives (:for, :key, :if) → identity/type → class/style → static attributes → dynamic bindings → events (@click) → content (:text/:html).',
          })
          break
        }
        prevRank = rank
        prevAttr = attr
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.attributes.length < 2 || tok.hasTemplateDirective)
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      if (isOrdered(tok.attributes, tok.tagName))
        continue

      const sorted = sortAttributes(tok.attributes, tok.tagName)
      // Preserve the exact whitespace separators between original attribute slots
      const first = tok.attributes[0]!
      const last = tok.attributes[tok.attributes.length - 1]!
      let replacement = ''
      for (let i = 0; i < sorted.length; i++) {
        replacement += sorted[i]!.raw
        if (i < sorted.length - 1) {
          replacement += content.slice(tok.attributes[i]!.end, tok.attributes[i + 1]!.start)
        }
      }
      edits.push({ start: first.start, end: last.end, replacement })
    }

    return applyTextEdits(content, edits)
  },
}
