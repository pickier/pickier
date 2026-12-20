import type { LintIssue, RuleModule } from '../../types'
import type { TextEdit } from './_parser'
import { applyTextEdits, isInsidePreformatted, parseStx, VOID_HTML_TAGS } from './_parser'

// ---------------------------------------------------------------------------
// stx/prefer-button-type
// ---------------------------------------------------------------------------

export const preferButtonTypeRule: RuleModule = {
  meta: {
    docs: 'Require an explicit `type` (or `:type`) attribute on `<button>` elements to prevent unintended form submissions.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'button')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      if (tok.hasTemplateDirective)
        continue

      const hasType = tok.attributes.some(a => a.baseName.toLowerCase() === 'type')
      if (!hasType) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/prefer-button-type',
          message: 'Missing explicit `type` attribute on <button> (defaults to "submit" inside forms)',
          severity: 'warning',
          help: 'Add `type="button"`, `type="submit"`, or `type="reset"` explicitly.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-target-blank
// ---------------------------------------------------------------------------

export const noTargetBlankRule: RuleModule = {
  meta: {
    docs: 'Require `rel="noopener noreferrer"` on `<a>` elements with `target="_blank"` to prevent reverse tabnabbing.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'a')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const targetAttr = tok.attributes.find(a => a.name.toLowerCase() === 'target' && a.value?.trim().toLowerCase() === '_blank')
      if (!targetAttr)
        continue

      const relAttr = tok.attributes.find(a => a.baseName.toLowerCase() === 'rel')
      if (relAttr && (relAttr.isDynamic || (relAttr.value && /\b(?:noopener|noreferrer)\b/i.test(relAttr.value))))
        continue

      issues.push({
        filePath: ctx.filePath,
        line: targetAttr.line,
        column: targetAttr.column,
        ruleId: 'stx/no-target-blank',
        message: 'Using `target="_blank"` without `rel="noopener noreferrer"` is a security risk',
        severity: 'warning',
        help: 'Add `rel="noopener noreferrer"` to external links that open in a new tab.',
      })
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'a')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const targetAttr = tok.attributes.find(a => a.name.toLowerCase() === 'target' && a.value?.trim().toLowerCase() === '_blank')
      if (!targetAttr)
        continue

      const relAttr = tok.attributes.find(a => a.baseName.toLowerCase() === 'rel')
      if (relAttr) {
        if (relAttr.isDynamic || (relAttr.value && /\b(?:noopener|noreferrer)\b/i.test(relAttr.value)))
          continue
        if (relAttr.hasEqual && relAttr.value !== null && relAttr.quote) {
          const merged = `${relAttr.value.trim()} noopener noreferrer`.trim()
          edits.push({ start: relAttr.valueStart, end: relAttr.valueEnd, replacement: merged })
        }
      }
      else {
        // Insert `rel="noopener noreferrer"` cleanly right after `target="_blank"`
        const isMultiline = tok.endLine > tok.line
        if (isMultiline) {
          const indent = parsed.lines.lineIndent(targetAttr.start)
          edits.push({
            start: targetAttr.end,
            end: targetAttr.end,
            replacement: `\n${indent}rel="noopener noreferrer"`,
          })
        }
        else {
          edits.push({
            start: targetAttr.end,
            end: targetAttr.end,
            replacement: ' rel="noopener noreferrer"',
          })
        }
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/require-img-alt
// ---------------------------------------------------------------------------

export const requireImgAltRule: RuleModule = {
  meta: {
    docs: 'Require `alt` (or `:alt` / `aria-hidden="true"`) on `<img>` elements for accessibility.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'img')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const hasAlt = tok.attributes.some(a => a.baseName.toLowerCase() === 'alt')
      const isDecorative = tok.attributes.some(a =>
        (a.name.toLowerCase() === 'aria-hidden' && a.value === 'true')
        || (a.name.toLowerCase() === 'role' && (a.value === 'presentation' || a.value === 'none')),
      )
      if (!hasAlt && !isDecorative) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/require-img-alt',
          message: '<img> element is missing an `alt` attribute',
          severity: 'warning',
          help: 'Add a descriptive `alt="..."` (or `:alt="..."`), or `alt=""` for decorative images.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-aria-hidden-on-focusable
// ---------------------------------------------------------------------------

const FOCUSABLE_TAGS = new Set(['button', 'input', 'select', 'textarea', 'summary'])

export const noAriaHiddenOnFocusableRule: RuleModule = {
  meta: {
    docs: 'Disallow `aria-hidden="true"` on natively focusable elements.',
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

      const ariaHidden = tok.attributes.find(a => a.name.toLowerCase() === 'aria-hidden' && a.value === 'true')
      if (!ariaHidden)
        continue

      // Explicit tabindex="-1" or disabled removes focusability
      const tabIndex = tok.attributes.find(a => a.name.toLowerCase() === 'tabindex')
      const isRemovedFromTabOrder = tabIndex?.value?.trim() === '-1'
        || tok.attributes.some(a => a.name.toLowerCase() === 'disabled' && !a.isDynamic)
      if (isRemovedFromTabOrder)
        continue

      const lower = tok.tagName.toLowerCase()
      const isAnchorWithHref = lower === 'a' && tok.attributes.some(a => a.baseName.toLowerCase() === 'href')
      const hasNonNegativeTabIndex = tabIndex !== undefined && tabIndex.value !== null && Number(tabIndex.value) >= 0

      if (FOCUSABLE_TAGS.has(lower) || isAnchorWithHref || hasNonNegativeTabIndex) {
        issues.push({
          filePath: ctx.filePath,
          line: ariaHidden.line,
          column: ariaHidden.column,
          ruleId: 'stx/no-aria-hidden-on-focusable',
          message: `Focusable <${tok.tagName}> element must not have \`aria-hidden="true"\``,
          severity: 'error',
          help: 'Remove `aria-hidden="true"`, or add `tabindex="-1"` if the element should not receive keyboard focus.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-duplicate-class
// ---------------------------------------------------------------------------

export const noDuplicateClassRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate CSS class names inside static `class="..."` attributes.',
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
        if (attr.name !== 'class' || !attr.hasEqual || attr.value === null)
          continue
        // Skip class values containing template expressions (`{{ ... }}` or `@if (...)`)
        if (attr.value.includes('{{') || attr.value.includes('@if') || attr.value.includes('@else'))
          continue

        const tokens = attr.value.trim().split(/\s+/).filter(Boolean)
        const seen = new Set<string>()
        const dupes: string[] = []
        for (const t of tokens) {
          if (seen.has(t) && !dupes.includes(t))
            dupes.push(t)
          seen.add(t)
        }
        if (dupes.length > 0) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/no-duplicate-class',
            message: `Duplicate class ${dupes.map(d => `'${d}'`).join(', ')} on <${tok.tagName}>`,
            severity: 'warning',
            help: 'Remove duplicate class names from the `class` attribute, or run with --fix.',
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
        if (attr.name !== 'class' || !attr.hasEqual || attr.value === null)
          continue
        if (attr.value.includes('{{') || attr.value.includes('@if') || attr.value.includes('@else'))
          continue

        const tokens = attr.value.trim().split(/\s+/).filter(Boolean)
        const deduped = [...new Set(tokens)]
        if (deduped.length < tokens.length) {
          edits.push({
            start: attr.valueStart,
            end: attr.valueEnd,
            replacement: deduped.join(' '),
          })
        }
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-duplicate-id
// ---------------------------------------------------------------------------

export const noDuplicateIdRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate static `id="..."` attributes within the same STX template.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []
    const seen = new Map<string, number>()

    // Track `@if` / `@else` branches lightly: skip flagging ids inside mutually exclusive `@if`/`@else`?
    // Even simpler: skip ids inside `:for` elements or containing `{{ }}` interpolations.
    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      // PascalCase STX components receive `id` as a component prop (e.g. linking
      // `<SettingsSidebarItem id="x" />` to `<SettingsPane id="x">`), not as a
      // raw DOM `id` attribute.
      if (/^[A-Z]/.test(tok.tagName))
        continue

      const idAttr = tok.attributes.find(a => a.name === 'id' && !a.isDynamic && a.value !== null)
      if (!idAttr || !idAttr.value)
        continue
      const val = idAttr.value.trim()
      if (!val || val.includes('{{') || val.includes('{!!') || val.includes('@'))
        continue
      // If element has `:if` or `:else-if` or `:else`, it may be a mutually exclusive branch
      if (tok.attributes.some(a => a.name === ':if' || a.name === ':else-if' || a.name === ':else'))
        continue

      const firstLine = seen.get(val)
      if (firstLine !== undefined) {
        issues.push({
          filePath: ctx.filePath,
          line: idAttr.line,
          column: idAttr.column,
          ruleId: 'stx/no-duplicate-id',
          message: `Duplicate static id '${val}' (first defined on line ${firstLine})`,
          severity: 'error',
          help: 'HTML `id` values must be unique within a document. Rename one of the ids or bind dynamically with `:id`.',
        })
      }
      else {
        seen.set(val, idAttr.line)
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-useless-mustaches
// ---------------------------------------------------------------------------

const STRING_LITERAL_RE = /^(?:'([^'\\]*)'|"([^"\\]*)")$/

export const noUselessMustachesRule: RuleModule = {
  meta: {
    docs: 'Disallow unnecessary mustache interpolations wrapping plain string literals (e.g. `{{ \'hello\' }}`).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const m of parsed.mustaches) {
      if (m.kind !== 'escaped')
        continue
      if (isInsidePreformatted(parsed, m.start))
        continue
      const trimmed = m.inner.trim()
      const lit = STRING_LITERAL_RE.exec(trimmed)
      if (!lit)
        continue
      const innerText = lit[1] ?? lit[2] ?? ''
      // Keep intentional escape strings like `{{ '{{' }}` or whitespace-only `{{ ' ' }}` or strings with `<`/`>`
      if (!innerText.trim() || innerText.includes('{{') || innerText.includes('}}') || innerText.includes('<') || innerText.includes('>'))
        continue

      issues.push({
        filePath: ctx.filePath,
        line: m.line,
        column: m.column,
        ruleId: 'stx/no-useless-mustaches',
        message: `Unnecessary mustache interpolation for string literal '${innerText}'`,
        severity: 'warning',
        help: `Write plain text \`${innerText}\` instead of \`{{ ${trimmed} }}\`.`,
      })
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const m of parsed.mustaches) {
      if (m.kind !== 'escaped')
        continue
      if (isInsidePreformatted(parsed, m.start))
        continue
      const trimmed = m.inner.trim()
      const lit = STRING_LITERAL_RE.exec(trimmed)
      if (!lit)
        continue
      const innerText = lit[1] ?? lit[2] ?? ''
      if (!innerText.trim() || innerText.includes('{{') || innerText.includes('}}') || innerText.includes('<') || innerText.includes('>'))
        continue

      edits.push({ start: m.start, end: m.end, replacement: innerText })
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-unclosed-tags
// ---------------------------------------------------------------------------

export const noUnclosedTagsRule: RuleModule = {
  meta: {
    docs: 'Detect unclosed or mismatched HTML/STX tags in templates.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []
    const stack: Array<{ tagName: string, lower: string, line: number, column: number }> = []

    // Templates with Blade `@if`/`@else` sometimes open a tag in one branch and close it in another;
    // keep this check accurate and conservative by skipping unmatched tags if Blade directives split tags.
    const hasBladeBlocks = /@(?:if|else|elseif|endif|foreach|endforeach|for|endfor)\b/.test(content)

    for (const tok of parsed.tokens) {
      if (tok.kind === 'comment' || tok.kind === 'doctype')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const lower = tok.tagName.toLowerCase()
      const isHtmlVoid = !tok.isComponent && tok.tagName === lower && VOID_HTML_TAGS.has(lower)
      if (tok.kind === 'open') {
        if (tok.selfClosing || tok.isVoid || isHtmlVoid)
          continue
        stack.push({ tagName: tok.tagName, lower, line: tok.line, column: tok.column })
      }
      else if (tok.kind === 'close') {
        if (isHtmlVoid) {
          issues.push({
            filePath: ctx.filePath,
            line: tok.line,
            column: tok.column,
            ruleId: 'stx/no-unclosed-tags',
            message: `Void element <${tok.tagName}> must not have a closing tag </${tok.tagName}>`,
            severity: 'error',
            help: `Remove the stray \`</${tok.tagName}>\` closing tag.`,
          })
          continue
        }

        // Find matching open tag in stack
        let matchIdx = -1
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k]!.lower === lower) {
            matchIdx = k
            break
          }
        }
        if (matchIdx === -1) {
          if (!hasBladeBlocks) {
            issues.push({
              filePath: ctx.filePath,
              line: tok.line,
              column: tok.column,
              ruleId: 'stx/no-unclosed-tags',
              message: `Stray closing tag </${tok.tagName}> with no matching opening tag`,
              severity: 'error',
              help: `Remove the extra \`</${tok.tagName}>\` or add the missing \`<${tok.tagName}>\` opening tag.`,
            })
          }
          continue
        }

        // Any tags opened AFTER matchIdx were never closed before `</tagName>`
        if (!hasBladeBlocks) {
          for (let k = stack.length - 1; k > matchIdx; k--) {
            const unclosed = stack[k]!
            issues.push({
              filePath: ctx.filePath,
              line: unclosed.line,
              column: unclosed.column,
              ruleId: 'stx/no-unclosed-tags',
              message: `Unclosed <${unclosed.tagName}> tag (closed by </${tok.tagName}> on line ${tok.line})`,
              severity: 'error',
              help: `Close \`<${unclosed.tagName}>\` with \`</${unclosed.tagName}>\` before \`</${tok.tagName}>\`.`,
            })
          }
        }
        stack.length = matchIdx
      }
    }

    if (!hasBladeBlocks) {
      for (const unclosed of stack) {
        issues.push({
          filePath: ctx.filePath,
          line: unclosed.line,
          column: unclosed.column,
          ruleId: 'stx/no-unclosed-tags',
          message: `Unclosed <${unclosed.tagName}> tag`,
          severity: 'error',
          help: `Add a matching \`</${unclosed.tagName}>\` closing tag or self-close it if appropriate.`,
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-static-inline-styles (opt-in)
// ---------------------------------------------------------------------------

export const noStaticInlineStylesRule: RuleModule = {
  meta: {
    docs: 'Disallow static `style="..."` attributes in STX templates (prefer Crosswind/Tailwind utility classes or reactive `:style`).',
    recommended: false,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const styleAttr = tok.attributes.find(a => a.name.toLowerCase() === 'style' && !a.isDynamic)
      if (styleAttr) {
        issues.push({
          filePath: ctx.filePath,
          line: styleAttr.line,
          column: styleAttr.column,
          ruleId: 'stx/no-static-inline-styles',
          message: `Avoid static inline \`style\` attribute on <${tok.tagName}>; use utility classes instead`,
          severity: 'warning',
          help: 'Replace static `style="..."` with Crosswind/Tailwind utility classes, or use `:style` for dynamic values.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-unsafe-raw-html (opt-in security rule)
// ---------------------------------------------------------------------------

export const noUnsafeRawHtmlRule: RuleModule = {
  meta: {
    docs: 'Warn on raw HTML injection (`{!! ... !!}` or `:html="..."`) to guard against XSS.',
    recommended: false,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const m of parsed.mustaches) {
      if (m.kind !== 'raw')
        continue
      if (isInsidePreformatted(parsed, m.start))
        continue
      issues.push({
        filePath: ctx.filePath,
        line: m.line,
        column: m.column,
        ruleId: 'stx/no-unsafe-raw-html',
        message: 'Unescaped raw HTML `{!! ... !!}` can lead to XSS if the value is untrusted',
        severity: 'warning',
        help: 'Use escaped `{{ ... }}` interpolation unless the HTML is explicitly sanitized.',
      })
    }

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      const htmlAttr = tok.attributes.find(a => a.name === ':html' || a.name === 'v-html' || a.name === 'x-html')
      if (htmlAttr) {
        issues.push({
          filePath: ctx.filePath,
          line: htmlAttr.line,
          column: htmlAttr.column,
          ruleId: 'stx/no-unsafe-raw-html',
          message: `Raw HTML binding \`${htmlAttr.name}\` on <${tok.tagName}> can lead to XSS if the value is untrusted`,
          severity: 'warning',
          help: 'Prefer `:text` binding unless rendering sanitized HTML.',
        })
      }
    }

    return issues
  },
}
