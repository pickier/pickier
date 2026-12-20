import type { RuleModule } from '../../types'

// ---------------------------------------------------------------------------
// Tailwind CSS class ordering
//
// Enforces the canonical Tailwind class order used by prettier-plugin-tailwindcss
// and eslint-plugin-tailwindcss. Classes are grouped by category and sorted
// within each group alphabetically.
//
// Supported attribute patterns (HTML / JSX / Vue / STX):
//   class="..."          className="..."        :class="..."
//   class={`...`}        className={`...`}
//   clsx(...)            cn(...)                tw(...)
//   cva(...)             tv(...)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Tailwind class ordering — canonical group order
// Each entry is a prefix (or exact match) that maps to a sort-group index.
// Groups follow the official Tailwind docs order:
//   Layout → Flexbox/Grid → Spacing → Sizing → Typography → Backgrounds →
//   Borders → Effects → Filters → Tables → Transitions → Transforms →
//   Interactivity → SVG → Accessibility → Variants (responsive/state)
// ---------------------------------------------------------------------------

const GROUP_ORDER: Array<[RegExp, number]> = [
  // ── Variants / responsive prefixes (always last within their class) ──────
  // handled separately via prefix stripping

  // ── More-specific multi-word prefixes that would otherwise be shadowed ────
  [/^(overflow-ellipsis|overflow-clip)/, 5],
  [/^(bg-blend)/, 8],
  [/^(border-collapse|border-separate|border-spacing)/, 10],

  // ── Layout ───────────────────────────────────────────────────────────────
  [/^(block|inline|inline-block|flex|inline-flex|grid|inline-grid|flow-root|contents|hidden|table|table-caption|table-cell|table-column|table-column-group|table-footer-group|table-header-group|table-row-group|table-row|list-item|subgrid)$/, 0],
  [/^(container|columns|break-after|break-before|break-inside|box-decoration|box-border|box-content|float|clear|isolation|object|overflow|overscroll|position|inset|top|right|bottom|left|start|end|z-|aspect|order)/, 1],
  [/^(static|fixed|absolute|relative|sticky)$/, 1],
  [/^(visible|invisible|collapse)$/, 1],

  // ── Flexbox & Grid ────────────────────────────────────────────────────────
  [/^(basis|flex-|grow|shrink|order|grid-|col-|row-|auto-cols|auto-rows|gap|justify|items|content|self|place)/, 2],

  // ── Spacing ───────────────────────────────────────────────────────────────
  [/^(p|px|py|ps|pe|pt|pr|pb|pl|m|mx|my|ms|me|mt|mr|mb|ml|space|indent)-/, 3],
  [/^(-?(p|px|py|ps|pe|pt|pr|pb|pl|m|mx|my|ms|me|mt|mr|mb|ml|space|indent)-)/, 3],

  // ── Sizing ────────────────────────────────────────────────────────────────
  [/^(w-|h-|min-w|max-w|min-h|max-h|size-)/, 4],

  // ── Typography ────────────────────────────────────────────────────────────
  [/^(font|text|tracking|leading|list|placeholder|vertical|whitespace|break|hyphens|content|truncate|overflow-ellipsis|overflow-clip|line-clamp|underline|overline|line-through|no-underline|uppercase|lowercase|capitalize|normal-case|italic|not-italic|ordinal|slashed-zero|lining-nums|oldstyle-nums|proportional-nums|tabular-nums|diagonal-fractions|stacked-fractions|normal-nums|antialiased|subpixel-antialiased)/, 5],

  // ── Backgrounds ───────────────────────────────────────────────────────────
  [/^(bg-|from-|via-|to-|gradient-)/, 6],

  // ── Borders ───────────────────────────────────────────────────────────────
  [/^(border|rounded|outline|ring|divide|accent)/, 7],

  // ── Effects ───────────────────────────────────────────────────────────────
  [/^(shadow|opacity|mix-blend|bg-blend)/, 8],

  // ── Filters ───────────────────────────────────────────────────────────────
  [/^(blur|brightness|contrast|drop-shadow|grayscale|hue-rotate|invert|saturate|sepia|backdrop)/, 9],

  // ── Tables ────────────────────────────────────────────────────────────────
  [/^(border-collapse|border-separate|border-spacing|table-auto|table-fixed|caption)/, 10],

  // ── Transitions & Animation ───────────────────────────────────────────────
  [/^(transition|duration|ease|delay|animate)/, 11],

  // ── Transforms ────────────────────────────────────────────────────────────
  [/^(scale|rotate|translate|skew|origin|transform|perspective)/, 12],

  // ── Interactivity ────────────────────────────────────────────────────────
  [/^(appearance|cursor|caret|pointer-events|resize|scroll|snap|touch|select|will-change)/, 13],

  // ── SVG ───────────────────────────────────────────────────────────────────
  [/^(fill|stroke)/, 14],

  // ── Accessibility ─────────────────────────────────────────────────────────
  [/^(sr-only|not-sr-only)$/, 15],
]

// Matches variant prefixes that appear BEFORE any [...] bracket.
// e.g. "hover:", "md:", "dark:hover:", "2xl:" — but NOT "[mask-type:alpha]".
// Segments may start with a digit (e.g. "2xl").
const VARIANT_RE = /^([a-z0-9][-a-z0-9]{0,50}:)+(?!\[)/

// Strips leading variant prefixes safely (won't eat into arbitrary properties).
function stripVariants(cls: string): string {
  // Walk colon-separated segments; stop as soon as we hit a segment starting with '['
  let i = 0
  while (i < cls.length) {
    if (cls[i] === '[') break
    const colon = cls.indexOf(':', i)
    if (colon === -1) break
    // The segment after the colon must not start with '[' (arbitrary property)
    if (cls[colon + 1] === '[') break
    i = colon + 1
  }
  return cls.slice(i)
}

function getGroupIndex(cls: string): number {
  // Strip variant prefixes (hover:, md:, dark:, focus:, etc.)
  // Also strip leading ! important modifier
  let base = stripVariants(cls)
  if (base.startsWith('!')) base = base.slice(1)
  for (const [re, idx] of GROUP_ORDER) {
    if (re.test(base))
      return idx
  }
  return 99 // unknown — sort last
}

const RESPONSIVE_ORDER: Record<string, number> = Object.assign(Object.create(null), {
  sm: 1,
  md: 2,
  lg: 3,
  xl: 4,
  '2xl': 5,
})

function getVariantPriority(cls: string): number {
  const match = cls.match(VARIANT_RE)
  if (!match)
    return 0
  const variants = match[0].slice(0, -1).split(':')
  let priority = 10
  for (const v of variants) {
    if (RESPONSIVE_ORDER[v] !== undefined)
      priority += RESPONSIVE_ORDER[v]
    else
      priority += 20 // state variants (hover, focus, dark, etc.)
  }
  return priority
}

interface ClassSortKey {
  group: number
  variant: number
}

const MAX_SORT_KEY_CACHE = 10_000
const sortKeyCache = new Map<string, ClassSortKey>()

function getClassSortKey(cls: string): ClassSortKey {
  const cached = sortKeyCache.get(cls)
  if (cached)
    return cached
  const key = {
    group: getGroupIndex(cls),
    variant: getVariantPriority(cls),
  }
  if (sortKeyCache.size >= MAX_SORT_KEY_CACHE)
    sortKeyCache.clear()
  sortKeyCache.set(cls, key)
  return key
}

function sortClasses(classes: string[]): string[] {
  return [...classes].sort((a, b) => {
    const aKey = getClassSortKey(a)
    const bKey = getClassSortKey(b)
    const ga = aKey.group
    const gb = bKey.group
    if (ga !== gb)
      return ga - gb
    const va = aKey.variant
    const vb = bKey.variant
    if (va !== vb)
      return va - vb
    return a.localeCompare(b)
  })
}

// ---------------------------------------------------------------------------
// Attribute value extraction helpers
// ---------------------------------------------------------------------------

// Matches: class="...", className="...", :class="...", x-class="...", x-bind:class="..."
// Word-starting attribute names use `\b` (so `'class="..."'` inside JS strings
// still matches), while colon-prefixed `:class` uses a non-word boundary since
// `:` is not a word character and `\b:class` never matched `<div :class="...">`.
const ATTR_RE = /(?:\b(?:class|className|x-class|x-bind:class)|(?:^|[\s<'"`]):class)\s*=\s*(?:"([^"]*?)"|'([^']*?)')/g

// Matches template literal class strings: class={`...`}, className={`...`}
const ATTR_TMPL_RE = /(?:\b(?:class|className)|(?:^|[\s<'"`]):class)\s*=\s*\{`([^`]*?)`\}/g

// Matches utility function calls: clsx("..."), cn("..."), tw("..."), cva("..."), tv("...")
const UTIL_FN_RE = /\b(?:clsx|cn|tw|cva|tv)\s*\(\s*(?:"([^"]*?)"|'([^']*?)')/g

interface ClassMatch {
  value: string
  start: number
  end: number
}

function looksLikeJsExpression(value: string): boolean {
  // Strip bracket groups first — tailwind arbitrary values and properties
  // like `[mask-type:alpha]`, `w-[calc(100%-1rem)]`, `bg-[url('a.png')]`
  // legitimately contain `:`, `(`, `)`, `=`, and quotes inside `[...]`.
  const noBrackets = value.replace(/\[[^\]]*\]/g, '')
  // A quote outside of `[...]` means the attribute is assembled by string
  // concatenation and the captured value straddles the quote boundary, e.g.
  //   '<span class="rounded-full ' + statusClass(s) + '">'
  // captures `rounded-full ' + statusClass(s) + `. What the interpolated
  // expression contributes is unknowable here, and the surrounding quotes and
  // `+` are source syntax, not classes — sorting them destroys the file.
  // Never strip these as string literals: doing so deletes the very JS markers
  // checked for below and makes the concatenation look like a plain class list.
  if (/['"`]/.test(noBrackets))
    return true
  // Unambiguous JS markers:
  //   - `{` / `}`         object literal or template expression
  //   - `(` / `)`         function call or grouping
  //   - ` ? ` / ` && ` …  ternary / logical operators with whitespace
  //                       (tailwind variants like `hover:` have no spaces)
  //   - `=`               assignment / comparison
  //   - reserved words    `true`, `false`, `null`, `undefined`, `function`,
  //                       `return`, `typeof`, `instanceof`
  if (/[{}()=]/.test(noBrackets))
    return true
  if (/ \? | && | \|\| /.test(noBrackets))
    return true
  if (/\b(?:true|false|null|undefined|function|return|typeof|instanceof)\b/.test(noBrackets))
    return true
  return false
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function extractClassValues(content: string, extraAttrs?: string[], extraCallees?: string[]): ClassMatch[] {
  const matches: ClassMatch[] = []
  const hasCustomAttrs = Boolean(extraAttrs && extraAttrs.length > 0)
  const hasCustomCallees = Boolean(extraCallees && extraCallees.length > 0)
  const hasClass = content.includes('class')
  const hasEq = content.includes('=')
  const hasParen = content.includes('(')
  const wantAttr = hasClass && hasEq
  const wantAttrTmpl = wantAttr && content.includes('{`')
  const wantUtil = hasParen && (content.includes('clsx') || content.includes('cn') || content.includes('tw') || content.includes('cva') || content.includes('tv'))

  if (!wantAttr && !wantAttrTmpl && !wantUtil && !hasCustomAttrs && !hasCustomCallees)
    return matches

  const regexes: RegExp[] = []
  if (wantAttr) regexes.push(ATTR_RE)
  if (wantAttrTmpl) regexes.push(ATTR_TMPL_RE)
  if (wantUtil) regexes.push(UTIL_FN_RE)
  if (hasCustomAttrs && hasEq) {
    const alt = extraAttrs!.map(escapeRegex).join('|')
    regexes.push(new RegExp(`(?:^|[\\s<])(?::|x-bind:)?(?:${alt})\\s*=\\s*(?:"([^"]*?)"|'([^']*?)')`, 'g'))
  }
  if (hasCustomCallees && hasParen) {
    const alt = extraCallees!.map(escapeRegex).join('|')
    regexes.push(new RegExp(`\\b(?:${alt})\\s*\\(\\s*(?:"([^"]*?)"|'([^']*?)')`, 'g'))
  }

  for (const re of regexes) {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(content)) !== null) {
      const value = m[1] ?? m[2] ?? ''
      if (!value.trim())
        continue
      // Skip dynamic binding expressions (`:class` with ternaries,
      // object literals, etc.) so we don't rewrite JS as class names.
      if (looksLikeJsExpression(value))
        continue
      const valueStart = content.indexOf(value, m.index)
      if (valueStart === -1)
        continue
      matches.push({ value, start: valueStart, end: valueStart + value.length })
    }
  }

  // Sort and deduplicate by start offset
  matches.sort((a, b) => a.start - b.start)
  const deduped: ClassMatch[] = []
  for (const m of matches) {
    if (deduped.length === 0 || deduped[deduped.length - 1]!.start !== m.start)
      deduped.push(m)
  }
  return deduped
}

function parseClasses(value: string): string[] {
  // Split on whitespace but NOT inside [...] brackets (arbitrary values may
  // contain spaces when written as e.g. bg-[url('a b')] — rare but valid).
  const classes: string[] = []
  let current = ''
  let depth = 0
  for (const ch of value) {
    if (ch === '[') {
      depth++
      current += ch
    }
    else if (ch === ']') {
      depth = Math.max(0, depth - 1)
      current += ch
    }
    else if (/\s/.test(ch) && depth === 0) {
      if (current) {
        classes.push(current)
        current = ''
      }
    }
    else {
      current += ch
    }
  }
  if (current) classes.push(current)
  return classes
}

// ---------------------------------------------------------------------------
// Rule implementation
// ---------------------------------------------------------------------------

export const sortTailwindClassesRule: RuleModule = {
  meta: {
    docs: 'Enforce consistent Tailwind CSS class ordering (layout → spacing → typography → etc.).',
    recommended: true,
    // Markup in a TS file lives inside template literals, so this rule has to
    // reach in there. It reorders a class list and touches nothing else.
    editsStringContent: true,
  },

  check: (content, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const matches = extractClassValues(content, ctx.config?.tailwind?.attributes, ctx.config?.tailwind?.callees)

    for (const { value, start } of matches) {
      const classes = parseClasses(value)
      if (classes.length < 2)
        continue
      const sortedClasses = sortClasses(classes)
      if (!classes.every((c, i) => c === sortedClasses[i])) {
        // Calculate line/column from start offset
        const before = content.slice(0, start)
        const line = (before.match(/\n/g) ?? []).length + 1
        const lastNl = before.lastIndexOf('\n')
        const column = lastNl === -1 ? start + 1 : start - lastNl

        issues.push({
          filePath: ctx.filePath,
          line,
          column,
          ruleId: 'pickier/sort-tailwind-classes',
          message: `Tailwind classes are not in the recommended order. Expected: "${sortedClasses.join(' ')}"`,
          severity: 'warning',
          help: 'Run with --fix to automatically sort Tailwind classes, or reorder them manually.',
        })
      }
    }

    return issues
  },

  fix: (content, ctx) => {
    const matches = extractClassValues(content, ctx.config?.tailwind?.attributes, ctx.config?.tailwind?.callees)
    if (matches.length === 0)
      return content

    // Apply replacements from end to start to preserve offsets
    const sorted = [...matches].reverse()
    let result = content

    for (const { value, start, end } of sorted) {
      const classes = parseClasses(value)
      if (classes.length < 2)
        continue
      const sortedClasses = sortClasses(classes)
      if (classes.every((c, i) => c === sortedClasses[i]))
        continue
      const sortedValue = sortedClasses.join(' ')
      result = result.slice(0, start) + sortedValue + result.slice(end)
    }

    return result
  },
}
