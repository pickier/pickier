import type { LintIssue, RuleModule } from '../../types'
import type { TextEdit } from './_parser'
import { applyTextEdits, isInsidePreformatted, parseStx, VOID_HTML_TAGS } from './_parser'

// ---------------------------------------------------------------------------
// stx/prefer-shorthand-boolean-attribute (fixable)
// ---------------------------------------------------------------------------

const BOOLEAN_HTML_ATTRIBUTES = new Set([
  'allowfullscreen',
  'async',
  'autofocus',
  'autoplay',
  'checked',
  'controls',
  'default',
  'defer',
  'disabled',
  'hidden',
  'inert',
  'ismap',
  'loop',
  'multiple',
  'muted',
  'nomodule',
  'novalidate',
  'open',
  'playsinline',
  'readonly',
  'required',
  'reversed',
  'selected',
])

function isNativeHtmlTag(tagName: string): boolean {
  return /^[a-z][a-z0-9]*$/.test(tagName)
}

export const preferShorthandBooleanAttributeRule: RuleModule = {
  meta: {
    docs: 'Prefer shorthand boolean HTML attributes (`disabled` instead of `disabled="true"` or `disabled="disabled"`).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || !isNativeHtmlTag(tok.tagName))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (attr.isTemplateDirective || !attr.hasEqual || attr.value === null)
          continue
        const lowerName = attr.name.toLowerCase()
        if (!BOOLEAN_HTML_ATTRIBUTES.has(lowerName))
          continue
        const lowerVal = attr.value.trim().toLowerCase()
        if (lowerVal === '' || lowerVal === 'true' || lowerVal === lowerName) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/prefer-shorthand-boolean-attribute',
            message: `Use shorthand boolean attribute "${attr.name}" instead of "${attr.raw}"`,
            severity: 'warning',
            help: `Replace ${attr.raw} with ${attr.name}.`,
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
      if (tok.kind !== 'open' || !isNativeHtmlTag(tok.tagName))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (attr.isTemplateDirective || !attr.hasEqual || attr.value === null)
          continue
        const lowerName = attr.name.toLowerCase()
        if (!BOOLEAN_HTML_ATTRIBUTES.has(lowerName))
          continue
        const lowerVal = attr.value.trim().toLowerCase()
        if (lowerVal === '' || lowerVal === 'true' || lowerVal === lowerName) {
          edits.push({ start: attr.start, end: attr.end, replacement: attr.name })
        }
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-script-url
// ---------------------------------------------------------------------------

const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href'])

export const noScriptUrlRule: RuleModule = {
  meta: {
    docs: 'Disallow `javascript:` URLs in href, src, action, and formaction attributes (XSS prevention).',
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
        if (attr.isTemplateDirective || !attr.hasEqual || attr.value === null)
          continue
        const lowerName = attr.name.toLowerCase()
        if (!URL_ATTRIBUTES.has(lowerName))
          continue
        // Strip ASCII whitespace and control chars browsers ignore before scheme
        // eslint-disable-next-line no-control-regex
        const normalized = attr.value.replace(/[\u0000-\u0020]+/g, '').toLowerCase()
        if (normalized.startsWith('javascript:') || normalized.startsWith('vbscript:')) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/no-script-url',
            message: `Unsafe script URL in "${attr.name}" attribute`,
            severity: 'error',
            help: 'Use a `@click` event handler or a `<button type="button">` instead of a `javascript:` URL.',
          })
        }
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-deprecated-html-tags
// ---------------------------------------------------------------------------

const DEPRECATED_HTML_TAGS = new Set([
  'acronym',
  'applet',
  'basefont',
  'bgsound',
  'big',
  'blink',
  'center',
  'dir',
  'font',
  'frame',
  'frameset',
  'isindex',
  'keygen',
  'marquee',
  'menuitem',
  'nobr',
  'noframes',
  'plaintext',
  'strike',
  'tt',
  'xmp',
])

export const noDeprecatedHtmlTagsRule: RuleModule = {
  meta: {
    docs: 'Disallow deprecated/obsolete HTML elements such as `<center>`, `<font>`, `<marquee>`, and `<strike>`.',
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
      // Only flag lowercase HTML tags (not PascalCase components like <Font />)
      if (tok.tagName !== tok.tagName.toLowerCase())
        continue
      if (DEPRECATED_HTML_TAGS.has(tok.tagName)) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/no-deprecated-html-tags',
          message: `Deprecated HTML tag "<${tok.tagName}>"`,
          severity: 'warning',
          help: 'Replace obsolete HTML elements with modern semantic HTML and CSS utility classes.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/require-iframe-title
// ---------------------------------------------------------------------------

export const requireIframeTitleRule: RuleModule = {
  meta: {
    docs: 'Require a non-empty `title` (or accessible label) attribute on `<iframe>` elements.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'iframe')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      let hasAccessibleTitle = false
      for (const attr of tok.attributes) {
        const lower = attr.name.toLowerCase()
        if (lower === 'aria-hidden' && attr.value?.trim().toLowerCase() === 'true') {
          hasAccessibleTitle = true
          break
        }
        if (lower === ':title' || lower === 'v-bind:title' || lower === 'x-bind:title'
          || lower === ':aria-label' || lower === ':aria-labelledby'
          || lower === 'aria-labelledby') {
          hasAccessibleTitle = true
          break
        }
        if ((lower === 'title' || lower === 'aria-label') && attr.value && attr.value.trim().length > 0) {
          hasAccessibleTitle = true
          break
        }
      }

      if (!hasAccessibleTitle) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/require-iframe-title',
          message: '<iframe> elements must have a non-empty "title" attribute for accessibility',
          severity: 'warning',
          help: 'Add a descriptive `title="..."` attribute describing the embedded frame content.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-redundant-roles (fixable)
// ---------------------------------------------------------------------------

const REDUNDANT_IMPLICIT_ROLES: Record<string, string> = {
  aside: 'complementary',
  button: 'button',
  form: 'form',
  hr: 'separator',
  img: 'img',
  main: 'main',
  nav: 'navigation',
  progress: 'progressbar',
  table: 'table',
  textarea: 'textbox',
}

export const noRedundantRolesRule: RuleModule = {
  meta: {
    docs: 'Disallow redundant ARIA `role` attributes that match the element\'s implicit HTML role.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || !isNativeHtmlTag(tok.tagName))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      const implicitRole = REDUNDANT_IMPLICIT_ROLES[tok.tagName]
      if (!implicitRole)
        continue

      for (const attr of tok.attributes) {
        if (attr.name.toLowerCase() === 'role' && attr.value?.trim().toLowerCase() === implicitRole) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/no-redundant-roles',
            message: `Redundant ARIA role="${implicitRole}" on <${tok.tagName}> element`,
            severity: 'warning',
            help: `<${tok.tagName}> already has an implicit "${implicitRole}" role; remove the redundant role attribute.`,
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
      if (tok.kind !== 'open' || !isNativeHtmlTag(tok.tagName))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      const implicitRole = REDUNDANT_IMPLICIT_ROLES[tok.tagName]
      if (!implicitRole)
        continue

      for (const attr of tok.attributes) {
        if (attr.name.toLowerCase() !== 'role' || attr.value?.trim().toLowerCase() !== implicitRole)
          continue
        // Remove the attribute along with its preceding whitespace on the same line,
        // or the entire line if it sits alone on its own line in a multiline tag.
        let removeStart = attr.start
        let removeEnd = attr.end
        let lineStart = attr.start
        while (lineStart > 0 && content[lineStart - 1] !== '\n')
          lineStart--
        const beforeOnLine = content.slice(lineStart, attr.start)
        let lineEnd = attr.end
        while (lineEnd < content.length && content[lineEnd] !== '\n')
          lineEnd++
        const afterOnLine = content.slice(attr.end, lineEnd)

        if (beforeOnLine.trim() === '' && afterOnLine.trim() === '' && lineEnd < content.length) {
          removeStart = lineStart
          removeEnd = lineEnd + 1
        }
        else {
          while (removeStart > lineStart && (content[removeStart - 1] === ' ' || content[removeStart - 1] === '\t'))
            removeStart--
        }
        edits.push({ start: removeStart, end: removeEnd, replacement: '' })
      }
    }

    return applyTextEdits(content, edits)
  },
}

// ---------------------------------------------------------------------------
// stx/no-void-element-children
// ---------------------------------------------------------------------------

export const noVoidElementChildrenRule: RuleModule = {
  meta: {
    docs: 'Disallow closing tags on HTML void elements (e.g. `</img>`, `</br>`, `</input>`).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'close')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue
      if (tok.tagName === tok.tagName.toLowerCase() && VOID_HTML_TAGS.has(tok.tagName)) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/no-void-element-children',
          message: `Void element "<${tok.tagName}>" cannot have a closing tag "</${tok.tagName}>"`,
          severity: 'error',
          help: `Remove the invalid "</${tok.tagName}>" closing tag.`,
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-empty-heading
// ---------------------------------------------------------------------------

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

export const noEmptyHeadingRule: RuleModule = {
  meta: {
    docs: 'Disallow empty heading elements (`<h1>` through `<h6>`) without text, children, or accessible labels.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (let i = 0; i < parsed.tokens.length; i++) {
      const tok = parsed.tokens[i]
      if (tok.kind !== 'open' || tok.selfClosing)
        continue
      const lower = tok.tagName.toLowerCase()
      if (!HEADING_TAGS.has(lower))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      // Accessible label or dynamic text directive satisfies heading content
      const hasLabelOrTextDirective = tok.attributes.some((a) => {
        const n = a.name.toLowerCase()
        return n === 'aria-label' || n === ':aria-label'
          || n === 'aria-labelledby' || n === ':aria-labelledby'
          || n === ':text' || n === 'x-text' || n === 'v-text'
          || n === ':html' || n === 'x-html' || n === 'v-html'
          || (n === 'aria-hidden' && a.value?.trim().toLowerCase() === 'true')
      })
      if (hasLabelOrTextDirective)
        continue

      // Skip comment-only tokens between open and close tag
      let nextIdx = i + 1
      while (nextIdx < parsed.tokens.length && parsed.tokens[nextIdx].kind === 'comment')
        nextIdx++
      const next = parsed.tokens[nextIdx]
      if (next && next.kind === 'close' && next.tagName.toLowerCase() === lower) {
        const inner = content.slice(tok.end, next.start)
        const withoutComments = inner.replace(/<!--[\s\S]*?-->/g, '').trim()
        if (withoutComments.length === 0) {
          issues.push({
            filePath: ctx.filePath,
            line: tok.line,
            column: tok.column,
            ruleId: 'stx/no-empty-heading',
            message: `Empty <${lower}> heading element`,
            severity: 'warning',
            help: 'Provide visible heading text, a child component/interpolation, or an `aria-label` attribute.',
          })
        }
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/require-lang-on-html
// ---------------------------------------------------------------------------

export const requireLangOnHtmlRule: RuleModule = {
  meta: {
    docs: 'Require a non-empty `lang` (or `:lang`) attribute on `<html>` elements for accessibility (WCAG 3.1.1).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'html')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const hasLang = tok.attributes.some((a) => {
        const lower = a.name.toLowerCase()
        if (lower === ':lang' || lower === 'v-bind:lang' || lower === 'x-bind:lang')
          return true
        return lower === 'lang' && Boolean(a.value && a.value.trim().length > 0)
      })

      if (!hasLang) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/require-lang-on-html',
          message: '<html> element must include a non-empty "lang" attribute',
          severity: 'warning',
          help: 'Add `lang="en"` (or a dynamic `:lang="locale"`) to the <html> tag.',
        })
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-accesskey
// ---------------------------------------------------------------------------

export const noAccesskeyRule: RuleModule = {
  meta: {
    docs: 'Disallow the `accesskey` attribute because it conflicts with screen reader and browser keyboard shortcuts.',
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
        if (attr.baseName.toLowerCase() === 'accesskey') {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/no-accesskey',
            message: 'Avoid using the "accesskey" attribute',
            severity: 'warning',
            help: 'Remove `accesskey`; rely on semantic navigation or application-level keyboard shortcuts instead.',
          })
        }
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-obsolete-attributes
// ---------------------------------------------------------------------------

const OBSOLETE_HTML_ATTRIBUTES = new Set([
  'align',
  'bgcolor',
  'cellpadding',
  'cellspacing',
  'frameborder',
  'hspace',
  'marginheight',
  'marginwidth',
  'noshade',
  'nowrap',
  'scrolling',
  'valign',
  'vspace',
])

export const noObsoleteAttributesRule: RuleModule = {
  meta: {
    docs: 'Disallow obsolete HTML4 presentational attributes (`align`, `bgcolor`, `cellpadding`, `valign`, `frameborder`, etc.).',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || !isNativeHtmlTag(tok.tagName))
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      for (const attr of tok.attributes) {
        if (attr.isTemplateDirective)
          continue
        const lower = attr.name.toLowerCase()
        if (OBSOLETE_HTML_ATTRIBUTES.has(lower)) {
          issues.push({
            filePath: ctx.filePath,
            line: attr.line,
            column: attr.column,
            ruleId: 'stx/no-obsolete-attributes',
            message: `Obsolete HTML attribute "${attr.name}" on <${tok.tagName}>`,
            severity: 'warning',
            help: 'Use CSS utility classes instead of obsolete HTML4 presentational attributes.',
          })
        }
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/no-duplicate-meta
// ---------------------------------------------------------------------------

const REPEATABLE_META_KEYS = new Set([
  'og:image',
  'og:image:url',
  'og:image:secure_url',
  'og:locale:alternate',
  'article:tag',
  'twitter:image',
  'theme-color',
])

export const noDuplicateMetaRule: RuleModule = {
  meta: {
    docs: 'Disallow duplicate `<meta name="...">` or `<meta property="...">` declarations in the same template.',
    recommended: true,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []
    const seen = new Set<string>()

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'meta')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      // Skip conditional meta tags (`:if`, `:else-if`, `:else`) and media-scoped meta tags
      const hasConditionalOrMedia = tok.attributes.some((a) => {
        const lower = a.name.toLowerCase()
        return lower === ':if' || lower === ':else-if' || lower === ':else' || lower === 'media'
      })
      if (hasConditionalOrMedia)
        continue

      const keyAttr = tok.attributes.find((a) => {
        const lower = a.name.toLowerCase()
        return (lower === 'name' || lower === 'property') && a.value && a.value.trim().length > 0
      })
      if (!keyAttr || !keyAttr.value)
        continue

      const keyVal = keyAttr.value.trim().toLowerCase()
      if (REPEATABLE_META_KEYS.has(keyVal))
        continue

      const fullKey = `${keyAttr.name.toLowerCase()}:${keyVal}`
      if (seen.has(fullKey)) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/no-duplicate-meta',
          message: `Duplicate <meta ${keyAttr.name}="${keyAttr.value}"> declaration`,
          severity: 'warning',
          help: 'Keep only one <meta> tag per name/property in a document head.',
        })
      }
      else {
        seen.add(fullKey)
      }
    }

    return issues
  },
}

// ---------------------------------------------------------------------------
// stx/prefer-loading-lazy (opt-in, fixable)
// ---------------------------------------------------------------------------

export const preferLoadingLazyRule: RuleModule = {
  meta: {
    docs: 'Prefer `loading="lazy"` on `<img>` elements unless `loading` or `fetchpriority="high"` is explicitly specified (opt-in, auto-fixable).',
    recommended: false,
  },

  check: (content, ctx) => {
    const parsed = parseStx(content)
    const issues: LintIssue[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'img')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const hasLoadingOrHighPriority = tok.attributes.some((a) => {
        const lower = a.baseName.toLowerCase()
        if (lower === 'loading')
          return true
        if (lower === 'fetchpriority' && a.value?.trim().toLowerCase() === 'high')
          return true
        return false
      })

      if (!hasLoadingOrHighPriority) {
        issues.push({
          filePath: ctx.filePath,
          line: tok.line,
          column: tok.column,
          ruleId: 'stx/prefer-loading-lazy',
          message: '<img> element is missing a "loading" attribute (consider `loading="lazy"`)',
          severity: 'warning',
          help: 'Add `loading="lazy"` for offscreen images or `loading="eager"` / `fetchpriority="high"` for LCP hero images.',
        })
      }
    }

    return issues
  },

  fix: (content) => {
    const parsed = parseStx(content)
    const edits: TextEdit[] = []

    for (const tok of parsed.tokens) {
      if (tok.kind !== 'open' || tok.tagName.toLowerCase() !== 'img')
        continue
      if (isInsidePreformatted(parsed, tok.start))
        continue

      const hasLoadingOrHighPriority = tok.attributes.some((a) => {
        const lower = a.baseName.toLowerCase()
        if (lower === 'loading')
          return true
        if (lower === 'fetchpriority' && a.value?.trim().toLowerCase() === 'high')
          return true
        return false
      })
      if (hasLoadingOrHighPriority)
        continue

      const closeLen = tok.selfClosing ? 2 : 1
      let insertAt = tok.end - closeLen
      while (insertAt > tok.start && (content[insertAt - 1] === ' ' || content[insertAt - 1] === '\t'))
        insertAt--
      edits.push({ start: insertAt, end: insertAt, replacement: ' loading="lazy"' })
    }

    return applyTextEdits(content, edits)
  },
}
