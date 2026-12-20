import type { PickierConfig, RuleContext } from './types'
import { maskNonCode } from './lexer'
import { ShellContinuation } from './rules/shell/_continuation'
import { shellSourceLines } from './rules/shell/_shared'
import { formatPaddingLinesBetweenStatements } from './rules/style/padding-line-between-statements'
import { applyTextEdits, parseStx } from './rules/stx/_parser'
import {
  attributeQuotesRule,
  firstAttributeLinebreakRule,
  htmlClosingBracketNewlineRule,
  htmlClosingBracketSpacingRule,
  noMultiSpacesRule,
  noSpacesAroundEqualSignsInAttributeRule,
} from './rules/stx/attribute-formatting'
import { maxAttributesPerLineRule } from './rules/stx/max-attributes-per-line'
import { noInlineDomAccessRule } from './rules/stx/reactivity'
import { extractJsScriptBlocks } from './rules/stx/script-blocks'
import {
  elementNewlineRule,
  htmlCommentContentSpacingRule,
  htmlIndentRule,
  htmlSelfClosingRule,
  mustacheInterpolationSpacingRule,
  paddingLineBetweenBlocksRule,
} from './rules/stx/template-formatting'

const CODE_EXTS = new Set(['.ts', '.js', '.mts', '.mjs', '.cts', '.cjs'])
const JSON_EXTS = new Set(['.json', '.jsonc'])
const YAML_EXTS = new Set(['.yaml', '.yml'])
const STX_EXTS = new Set(['.stx'])
const HTML_EXTS = new Set(['.html', '.htm'])
const CSS_EXTS = new Set(['.css'])
const SHELL_EXTS = new Set(['.sh', '.bash', '.zsh', '.ksh', '.dash'])
const MARKDOWN_EXTS = new Set(['.md', '.mdx', '.markdown'])
const SHELL_SHEBANG_RE = /^#!\s*(?:\/usr\/bin\/env\s+)?(?:ba|z|k|da)?sh\b/

// Pre-compiled regex patterns for the hot loop (avoids re-creation per line)
const _RE_LEADING_WS = /^[ \t]*/
// Indent tracking counts braces, brackets AND parens — tracking only `{`
// flattened multi-line arrays and call arguments to the enclosing level
const RE_CLOSING_BRACE = /^[}\])]/
const RE_TRAILING_LINE_COMMENT = /\s*\/\/.*$/
// maskNonCode preserves delimiters. Remove its blanked comments only for
// indentation classification, where comment markers are not code tokens.
const RE_MASKED_COMMENTS = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*/g
const RE_CONTROL_OPEN = /^(?:if|else\s+if|for|while)\s*\(/
/** Lines isHangingControlLine could say yes to; the rest skip the mask. */
const RE_CONTROL_START = /^(?:if|else|for|while|do)\b/
// `.method()` chain links, ternary branches, and logical-operator operands
// that start a line continue the previous statement. `?.` is optional
// chaining; a lone `:` could be a case label so require a space after it.
const RE_CONTINUATION_LINE = /^(?:\.[\w$[]|\?[\s.:]|:\s|&&|\|\|)/
// A `switch (...) {` header, so the block it opens can be told apart from an
// object literal: only inside a switch body does a `default:` line mean a case
// label rather than a property named `default`.
const RE_SWITCH_HEADER = /^switch\s*\(/
// A `case <expr>:` or `default:` label. The body it opens is NOT braced, so
// the brace tracking above cannot see it at all - see caseDepth below.
const RE_CASE_LABEL = /^(?:case\b[\s\S]*:|default\s*:)/
// A line that ends at its arrow leaves the body for the line below, which
// belongs one level deeper. Tested on masked, comment-stripped code so an
// arrow inside a string or trailing comment cannot stand in for a real one.
const RE_ARROW_TAIL = /=>$/

/**
 * Brace-less control-flow line whose single statement hangs one level deeper:
 * `if (x)` / `else if (x)` / `for (...)` / `while (...)` where the line ends
 * exactly at the `)` closing the condition, or a bare `else` / `do`. A
 * single-line `if (x) stmt()` is NOT hanging — the line also ends with `)`,
 * so the closing paren of the condition must be matched, not pattern-matched.
 */
function isHangingControlLine(code: string): boolean {
  // Both patterns are anchored on `if` / `else` / `for` / `while` / `do`
  const first = code.charCodeAt(0)
  if (first !== 105 && first !== 101 && first !== 102 && first !== 119 && first !== 100)
    return false
  const m = RE_CONTROL_OPEN.exec(code)
  if (!m)
    return /^(?:else|do)\s*$/.test(code)
  let depth = 0
  let inStr: string | null = null
  for (let i = m[0].length - 1; i < code.length; i++) {
    const ch = code[i]
    if (inStr) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === inStr)
        inStr = null
      continue
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      inStr = ch
      continue
    }
    if (ch === '(') {
      depth++
    }
    else if (ch === ')') {
      depth--
      if (depth === 0)
        return code.slice(i + 1).trim().length === 0
    }
  }
  return false // condition not closed on this line
}
const RE_FOR_LOOP = /^\s*for\s*\(/
const RE_EMPTY_SEMI = new RegExp('^\\s*' + ';' + '\\s*$')
const RE_DUP_SEMI = new RegExp(';' + '{2,}\\s*$')
// Only after `)` or a word char (`if (x){`, `try{`) — `[{`, `({` and `${`
// must stay tight (#1369)
const RE_SPACE_BEFORE_BRACE = /([\w)])\{/g
const RE_SPACE_AFTER_BRACE_KW = /\{(return|if|for|while|switch|const|let|var|function)\b/g
const RE_COMMA_SPACE = /,(\S)/g
// Lookbehind also excludes compound assignment (`+=`, `-=`, `*=`, `/=`, `%=`,
// `&&=`, `||=`, `??=`, `^=`) — splitting them produced `t / = d` (#1369)
const RE_EQUALS_SPACE = /(?<![=!<>+\-*/%&|^?])=(?![=><])/g
const RE_PLUS_OP = /(\w)(?<!\b\d+(?:\.\d+)?[eE])\+(?=\w)/g
const RE_MINUS_OP = /(\w)(?<!\b\d+(?:\.\d+)?[eE])-(?=\w)/g
const RE_STAR_OP = /(\w)\*(?=\w)/g
const RE_SLASH_OP = /(\w)\/(?=\w)/g
// Lookbehind requires code before the `;` so the leading-semicolon ASI-guard
// idiom (`;(window as any).foo = ...`) keeps its conventional tight form
const RE_SEMI_SPACE = new RegExp('(?<=\\S);' + '([^\\s' + ';' + '])', 'g')
// Conservative on purpose: only space `<` / `>` against a numeric operand
// (`i<10`, `(a+b)>0`), while excluding TS numeric literal type arguments like
// `Vec<3>` (`(?!\d*>)`). Identifier-vs-identifier comparisons (`a<b`) are
// indistinguishable from generic type arguments (`Map<string, number>`,
// `foo<Bar>()`) on a single line, and `(\S)>` also matched the `>` of an
// unspaced arrow (`x=>y` → `x= > y`) — so those forms are left untouched
// rather than risk changing program semantics (#1369).
const RE_LT_OP = /([\w)\]])<(\d)(?!\d*>)/g
const RE_GT_OP = /([\w)\]])>(\d)/g
const RE_MULTI_SPACE = /\s{2,}/g
const RE_BLANK_LINE = /^\s*$/
const RE_LINE_COMMENT = /^\s*\/\//
const RE_BLOCK_COMMENT = /^\s*\/\*/
const RE_IMPORT_STMT = /^\s*import\b/
// An import statement is complete once its module source string is present:
// `... from 'mod'` or a side-effect `import 'mod'`
const RE_IMPORT_COMPLETE = /\bfrom\s*['"][^'"]+['"]|^\s*import\s+['"][^'"]+['"]/
const RE_PACKAGE_JSON = /package\.json$/i
const RE_TSCONFIG_JSON = /[jt]sconfig(?:\..+)?\.json$/i
const RE_TRAILING_WS = /[ \t]+$/
const RE_LEADING_BLANKS = /^\n+/

function getFileExt(filePath: string): string {
  const idx = filePath.lastIndexOf('.')
  return idx >= 0 ? filePath.slice(idx) : ''
}

function isCodeFileExt(filePath: string): boolean {
  return CODE_EXTS.has(getFileExt(filePath))
}

function isJsonFileExt(filePath: string): boolean {
  return JSON_EXTS.has(getFileExt(filePath))
}

function isYamlFileExt(filePath: string): boolean {
  return YAML_EXTS.has(getFileExt(filePath))
}

function isMarkdownFileExt(filePath: string): boolean {
  return MARKDOWN_EXTS.has(getFileExt(filePath))
}

function isStxFileExt(filePath: string): boolean {
  return STX_EXTS.has(getFileExt(filePath).toLowerCase())
}

function isHtmlFileExt(filePath: string): boolean {
  return HTML_EXTS.has(getFileExt(filePath).toLowerCase())
}

function isCssFileExt(filePath: string): boolean {
  return CSS_EXTS.has(getFileExt(filePath).toLowerCase())
}

const RE_YAML_BLOCK_SCALAR = /(?:^|\n)[ \t]*(?:[^#\n]*?(?::|-))[ \t]*[|>][+-]?\d*(?:[ \t]+#[^\n]*)?(?:\n|$)/

/**
 * Format YAML files safely:
 * - Always converts invalid leading hard tabs to spaces (outside block scalars)
 * - For simple comment-free, block-scalar-free YAML without explicit quoted values,
 *   formats canonically via `Bun.YAML`
 * - For YAML containing comments, block scalars (`|`, `>`), or intentional quoting,
 *   preserves comments, block scalar bodies, and quotes verbatim while fixing
 *   leading tabs, trailing whitespace, and excessive blank lines
 */
function formatYaml(content: string, cfg: PickierConfig): string {
  const indentSize = Math.max(1, cfg.format.indent || 2)
  const tabSpaces = ' '.repeat(indentSize)
  const maxBlanks = Math.max(0, cfg.format.maxConsecutiveBlankLines)
  const lines = content.split('\n')
  const out: string[] = []

  let blockScalarIndent = -1
  let blankRun = 0

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!
    const expandedLead = line.replace(/^\t+/, tabs => tabSpaces.repeat(tabs.length))
    const trimmed = expandedLead.trim()
    const leadSpaces = expandedLead.length - expandedLead.trimStart().length

    // Track whether we are inside a block scalar (`|`, `>`, `|-`, `>-`, etc.)
    if (blockScalarIndent >= 0) {
      if (trimmed === '' || leadSpaces > blockScalarIndent) {
        out.push(cfg.format.trimTrailingWhitespace ? line.replace(/[ \t]+$/, '') : line)
        continue
      }
      blockScalarIndent = -1
    }

    line = expandedLead
    if (cfg.format.trimTrailingWhitespace)
      line = line.replace(/[ \t]+$/, '')

    if (line.trim() === '') {
      blankRun++
      if (blankRun <= maxBlanks)
        out.push('')
      continue
    }

    blankRun = 0
    out.push(line)

    // Detect block scalar header (e.g. `run: |`, `description: >-`, `- |`)
    const withoutComment = line.replace(/\s+#.*$/, '').trimEnd()
    if (/(?::|-)\s*[|>][+-]?\d*$/.test(withoutComment))
      blockScalarIndent = leadSpaces
  }

  const normalized = out.join('\n')

  // If the document has comments, block scalars, or quoted values, keep the
  // lossless formatting above so nothing is stripped or rewritten unexpectedly.
  if (RE_YAML_COMMENT.test(normalized) || RE_YAML_BLOCK_SCALAR.test(normalized) || /["']/.test(normalized))
    return normalized

  const bunYaml = (globalThis as any).Bun?.YAML
  if (!bunYaml || typeof bunYaml.parse !== 'function' || typeof bunYaml.stringify !== 'function')
    return normalized

  try {
    const parsed = bunYaml.parse(normalized)
    // YAML 1.2 forbids hard tabs for indentation — always use spaces
    const result = bunYaml.stringify(parsed, null, indentSize)
    return result.split('\n').map((l: string) => l.replace(/[ \t]+$/, '')).join('\n')
  }
  catch {
    return normalized
  }
}

/**
 * Format CSS files cleanly:
 * - Normalizes brace-based indentation (supporting nested rules & `@media`/`@layer`/`@supports`)
 * - Normalizes single space before `{` on selector/at-rule headers
 * - Normalizes single space after `:` in property declarations (`prop: value;`)
 * - Preserves block comments, quoted strings, `url(...)`, and pseudo-selectors verbatim
 */
function formatCss(content: string, cfg: PickierConfig): string {
  const indentUnit = cfg.format.indentStyle === 'tabs' ? '\t' : ' '.repeat(cfg.format.indent)
  const rawLines = content.split('\n')
  const out: string[] = []
  let depth = 0
  let inBlockComment = false
  let blankRun = 0
  const maxBlanks = Math.max(0, cfg.format.maxConsecutiveBlankLines)

  const countBracesOutsideStringsAndComments = (line: string): { open: number, close: number } => {
    let open = 0
    let close = 0
    let quote = ''
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!
      if (quote) {
        if (ch === '\\') {
          i++
          continue
        }
        if (ch === quote) quote = ''
        continue
      }
      if (ch === '/' && line[i + 1] === '*') {
        const end = line.indexOf('*/', i + 2)
        if (end === -1) break
        i = end + 1
        continue
      }
      if (ch === '\'' || ch === '"') {
        quote = ch
        continue
      }
      if (ch === '{') open++
      else if (ch === '}') close++
    }
    return { open, close }
  }

  for (const raw of rawLines) {
    const trimmed = raw.trim()
    if (inBlockComment) {
      out.push(raw.replace(RE_TRAILING_WS, ''))
      const closeIdx = raw.indexOf('*/')
      if (closeIdx !== -1) {
        inBlockComment = false
        const afterClose = raw.slice(closeIdx + 2)
        if (afterClose.trim().length > 0) {
          const { open, close } = countBracesOutsideStringsAndComments(afterClose)
          depth = Math.max(0, depth + open - close)
        }
      }
      blankRun = 0
      continue
    }

    if (trimmed === '') {
      blankRun++
      if (blankRun <= maxBlanks)
        out.push('')
      continue
    }
    blankRun = 0

    // Multi-line or inline block comment opening
    if (trimmed.startsWith('/*')) {
      out.push(`${indentUnit.repeat(depth)}${trimmed}`)
      const closeIdx = trimmed.indexOf('*/', 2)
      if (closeIdx === -1) {
        inBlockComment = true
      }
      else {
        const afterClose = trimmed.slice(closeIdx + 2)
        if (afterClose.trim().length > 0) {
          const { open, close } = countBracesOutsideStringsAndComments(afterClose)
          depth = Math.max(0, depth + open - close)
        }
      }
      continue
    }

    // Leading closing braces decrease indent for this line
    let leadingClose = 0
    while (leadingClose < trimmed.length && trimmed[leadingClose] === '}')
      leadingClose++
    const lineDepth = Math.max(0, depth - leadingClose)

    let body = trimmed
    // Normalize space before `{` when line opens a block (and doesn't contain strings/comments before `{`)
    if (body.endsWith('{') && !body.includes('"') && !body.includes('\'') && !body.includes('/*')) {
      body = body.replace(/\s*\{$/, ' {')
    }
    // Normalize `prop:val` -> `prop: val` for CSS declarations inside a block (not nested selectors like `a:hover,`)
    else if (lineDepth > 0 && !body.endsWith('{') && !body.endsWith(',') && !body.startsWith('@') && !body.startsWith('&') && !body.startsWith('/*')) {
      const declMatch = body.match(/^(--[\w-]+|[a-z-]+)\s*:\s*(\S.*)$/i)
      if (declMatch && !body.includes('{') && (body.endsWith(';') || declMatch[1].startsWith('--') || !/^:?[a-z-]+(?:\([^)]*\))?$/i.test(declMatch[2].trim()))) {
        body = `${declMatch[1]}: ${declMatch[2]}`
      }
    }

    out.push(`${indentUnit.repeat(lineDepth)}${body}`)

    const { open, close } = countBracesOutsideStringsAndComments(trimmed)
    const trailingClose = Math.max(0, close - leadingClose)
    depth = Math.max(0, lineDepth + open - trailingClose)
  }

  return out.join('\n')
}

function isStxRuleDisabled(cfg: PickierConfig, ruleId: string): boolean {
  const bare = ruleId.includes('/') ? ruleId.slice(ruleId.indexOf('/') + 1) : ruleId
  const pr = cfg.pluginRules as unknown as Record<string, unknown> | undefined
  const r = cfg.rules as unknown as Record<string, unknown> | undefined
  const check = (val: unknown): boolean => val === 'off' || (Array.isArray(val) && val[0] === 'off')
  return check(r?.[ruleId]) || check(r?.[bare]) || check(pr?.[ruleId]) || check(pr?.[bare])
}

function getStxRuleOptions(cfg: PickierConfig, ruleId: string): unknown {
  const bare = ruleId.includes('/') ? ruleId.slice(ruleId.indexOf('/') + 1) : ruleId
  const pr = cfg.pluginRules as unknown as Record<string, unknown> | undefined
  const r = cfg.rules as unknown as Record<string, unknown> | undefined
  const val = r?.[ruleId] ?? r?.[bare] ?? pr?.[ruleId] ?? pr?.[bare]
  return Array.isArray(val) ? val[1] : undefined
}

const STX_NAMED_IMPORT_RE = /^([ \t]*import\s+(?:type\s+)?\{)([^}]+)(\}\s+from\s+['"][^'"]+['"][ \t]*;?)$/

function sortStxScriptNamedImports(lines: string[]): string[] {
  return lines.map((line) => {
    const m = STX_NAMED_IMPORT_RE.exec(line)
    if (!m)
      return line
    const items = m[2]!.split(',').map(s => s.trim()).filter(Boolean)
    if (items.length <= 1)
      return line
    const sorted = [...items].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    return `${m[1]} ${sorted.join(', ')} ${m[3]}`
  })
}

/**
 * Format an `.stx` single-file component:
 * 1. Upgrade safe imperative DOM access/listeners in client `<script>` blocks
 *    to STX reactive primitives (`onMount`, `useEventListener`, ref signals,
 *    `navigate`, `refresh`, `goBack`, `goForward`, `useHead`) unless
 *    `stx/no-inline-dom-access` is off.
 * 2. Format inline JS/TS `<script>` blocks (sort named imports without
 *    dropping template-referenced symbols, normalize quotes/semicolons/spacing).
 * 3. Format STX template markup (block spacing, element newlines, attribute
 *    normalization, max-attributes-per-line, closing bracket alignment,
 *    self-closing components, mustache/comment spacing, and HTML indentation).
 */
function formatStx(content: string, cfg: PickierConfig, filePath: string): string {
  let out = content
  const baseCtx: RuleContext = { filePath, config: cfg }

  // 0) Rewrite safe imperative DOM selectors/listeners in client scripts to STX reactivity
  //    before script formatting and template attribute wrapping so rewritten calls and
  //    newly stamped `ref="..."` attributes are formatted cleanly in one pass.
  if (!isStxRuleDisabled(cfg, 'stx/no-inline-dom-access')) {
    const options = getStxRuleOptions(cfg, 'stx/no-inline-dom-access')
    out = noInlineDomAccessRule.fix!(out, { ...baseCtx, options })
  }

  // 1) Format inline JS/TS <script> blocks (never drop template-used imports!)
  const parsed = parseStx(out)
  const scripts = extractJsScriptBlocks(parsed)
  if (scripts.length > 0) {
    const edits: Array<{ start: number, end: number, replacement: string }> = []
    for (const block of scripts) {
      const leadingNlMatch = block.body.match(/^(\n+)/)
      const trailingWsMatch = block.body.match(/(\n[ \t]*)$/)
      const trimmedBody = block.body.replace(/^\n+/, '').replace(/\n[ \t]*$/, '')
      if (!trimmedBody.trim())
        continue
      const rawScriptLines = trimmedBody.split('\n').map(l => cfg.format.trimTrailingWhitespace ? l.replace(RE_TRAILING_WS, '') : l)
      const sortedLines = sortStxScriptNamedImports(rawScriptLines)
      const formattedBody = processCodeLinesFused(sortedLines, cfg).join('\n')
      const leading = leadingNlMatch ? '\n' : ''
      const trailing = trailingWsMatch ? trailingWsMatch[1] : ''
      const replacement = `${leading}${formattedBody}${trailing}`
      if (replacement !== block.body) {
        edits.push({ start: block.bodyStart, end: block.bodyEnd, replacement })
      }
    }
    out = applyTextEdits(out, edits)
  }

  // 2) Apply STX template formatting passes in canonical order
  // eslint-disable-next-line pickier/no-unused-vars
  const steps: Array<[string, (src: string, ctx: RuleContext) => string]> = [
    ['stx/padding-line-between-blocks', paddingLineBetweenBlocksRule.fix!],
    ['stx/element-newline', elementNewlineRule.fix!],
    ['stx/no-spaces-around-equal-signs-in-attribute', noSpacesAroundEqualSignsInAttributeRule.fix!],
    ['stx/no-multi-spaces', noMultiSpacesRule.fix!],
    ['stx/attribute-quotes', attributeQuotesRule.fix!],
    ['stx/html-self-closing', htmlSelfClosingRule.fix!],
    ['stx/max-attributes-per-line', maxAttributesPerLineRule.fix!],
    ['stx/first-attribute-linebreak', firstAttributeLinebreakRule.fix!],
    ['stx/html-closing-bracket-newline', htmlClosingBracketNewlineRule.fix!],
    ['stx/html-closing-bracket-spacing', htmlClosingBracketSpacingRule.fix!],
    ['stx/mustache-interpolation-spacing', mustacheInterpolationSpacingRule.fix!],
    ['stx/html-comment-content-spacing', htmlCommentContentSpacingRule.fix!],
    ['stx/html-indent', htmlIndentRule.fix!],
  ]

  for (const [ruleId, fixer] of steps) {
    if (isStxRuleDisabled(cfg, ruleId))
      continue
    const options = getStxRuleOptions(cfg, ruleId)
    out = fixer(out, { ...baseCtx, options })
  }

  return out
}

function isShellFileExt(filePath: string): boolean {
  return SHELL_EXTS.has(getFileExt(filePath))
}

function isShellFile(filePath: string, content: string): boolean {
  return isShellFileExt(filePath) || SHELL_SHEBANG_RE.test(content)
}

function processShellLinesFused(content: string, cfg: PickierConfig): string {
  const lines = shellSourceLines(content)
  const len = lines.length
  const result: string[] = []
  let blank = 0
  const indentSize = cfg.format.indent
  const useTab = cfg.format.indentStyle === 'tabs'
  let indentLevel = 0
  const continuation = new ShellContinuation()
  let inCase = false
  let caseDepth = 0

  for (let idx = 0; idx < len; idx++) {
    const source = lines[idx]
    const line = source.text
    if (source.heredoc) {
      result.push(line)
      blank = 0
      continue
    }
    if (/^\s*$/.test(line)) {
      if (source.protectedStart || source.protectedEnd) {
        result.push(line)
        blank = 0
      }
      else if (++blank <= Math.max(0, cfg.format.maxConsecutiveBlankLines)) {
        result.push('')
      }
      continue
    }
    blank = 0
    const trimmed = source.masked.trim()
    const text = line.trimStart()
    const output = !source.protectedEnd && cfg.format.trimTrailingWhitespace ? text.trimEnd() : text

    // Comment lines: just re-indent
    if (text.startsWith('#') && !source.protectedStart && idx > 0) {
      const indent = useTab ? '\t'.repeat(indentLevel) : ' '.repeat(indentLevel * indentSize)
      result.push(indent + output)
      continue
    }

    const flow = continuation.readMasked(trimmed, source.protectedEnd)

    // Detect case/esac blocks
    if (/^case\b/.test(trimmed) && /\bin\s*$/.test(trimmed)) {
      caseDepth++
      inCase = true
    }
    if (/^esac\b/.test(trimmed)) {
      caseDepth = Math.max(0, caseDepth - 1)
      if (caseDepth === 0) inCase = false
    }

    // Determine if this is a case pattern line (only inside case blocks)
    // A case pattern ends with ) but is NOT a subshell/command-substitution
    const isCasePattern = inCase
      && /\)\s*$/.test(trimmed)
      && !/\$\(/.test(trimmed) // not command substitution
      && !/^\s*\(/.test(trimmed) // not subshell
      && !trimmed.startsWith('#')

    // Case terminator: ;; or ;& or ;;&
    const isCaseTerminator = /^;[;&]\s*$/.test(trimmed)

    // Check if line should decrease indent BEFORE applying
    const shouldDecrease = /^(?:fi|done|esac|elif|else)\b/.test(trimmed) || /^\}/.test(trimmed)

    if (!flow.continuation && shouldDecrease)
      indentLevel = Math.max(0, indentLevel - 1)
    if (!flow.continuation && isCaseTerminator)
      indentLevel = Math.max(0, indentLevel - 1)

    const visualLevel = indentLevel + Number(flow.continuation)
    const indent = useTab ? '\t'.repeat(visualLevel) : ' '.repeat(visualLevel * indentSize)
    result.push(source.protectedStart ? line : indent + output)

    // A header may finish on a continuation line.
    if (flow.continuation) {
      if (flow.closesHeader)
        indentLevel++
      continue
    }

    // Check if line should increase indent AFTER applying
    if (/^then\b/.test(trimmed) || /^do\b/.test(trimmed) || /^else\b/.test(trimmed))
      indentLevel++
    else if (/^if\b/.test(trimmed) && /\bthen\s*$/.test(trimmed))
      indentLevel++
    else if (/^elif\b/.test(trimmed) && /\bthen\s*$/.test(trimmed))
      indentLevel++
    else if (/^(?:while|for|until)\b/.test(trimmed) && /\bdo\s*$/.test(trimmed))
      indentLevel++
    else if (/^case\b/.test(trimmed) && /\bin\s*$/.test(trimmed))
      indentLevel++
    else if (isCasePattern)
      indentLevel++
    else if (/\{\s*$/.test(trimmed) && !trimmed.startsWith('#'))
      indentLevel++
  }

  return result.join('\n')
}

/** A `#` comment, at the start of a line or after whitespace. */
const RE_YAML_COMMENT = /(?:^|\s)#/

// Indentation strings are rebuilt for every line; cache the common widths
const SPACES_CACHE: string[] = Array.from({ length: 129 }, (_, n) => ' '.repeat(n))

function toSpaces(count: number): string {
  if (count <= 0)
    return ''
  return count < SPACES_CACHE.length ? SPACES_CACHE[count] : ' '.repeat(count)
}

function makeIndent(visualLevels: number, cfg: PickierConfig): string {
  const style = cfg.format.indentStyle || 'spaces'
  if (style === 'tabs')
    return '\t'.repeat(Math.max(0, visualLevels))
  return toSpaces(Math.max(0, visualLevels * cfg.format.indent))
}

function convertDoubleToSingle(str: string): string {
  // strip surrounding quotes: "xyz" → xyz
  const inner = str.slice(1, -1)
  // Unescape escaped double quotes: \" → " (no longer needs escaping inside '...')
  // Callers guarantee the content has no unescaped single quotes.
  const result = inner.replace(/\\"/g, '"')
  return `'${result}'`
}

function convertSingleToDouble(str: string): string {
  const inner = str.slice(1, -1)
  // Unescape escaped single quotes: \' → '
  // Callers guarantee the content has no unescaped double quotes.
  const result = inner.replace(/\\'/g, '\'')
  return `"${result}"`
}

/**
 * A quoted string can only switch quote style without changing its runtime
 * value when it contains no unescaped occurrence of the target quote
 * (`"it's"` must stay double-quoted; rewriting it would corrupt the content).
 */
function hasUnescapedChar(content: string, ch: string): boolean {
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '\\') {
      i++
      continue
    }
    if (content[i] === ch)
      return true
  }
  return false
}

function fixQuotes(content: string, preferred: 'single' | 'double', filePath: string): string {
  if (!isCodeFileExt(filePath))
    return content
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++)
    lines[i] = fixQuotesLine(lines[i], preferred)
  return lines.join('\n')
}

/**
 * Fix quotes for a single line (extracted from fixQuotes for use in fused pipeline).
 * Converts string quote style to the preferred style.
 */
function fixQuotesLine(line: string, preferred: 'single' | 'double'): string {
  // Fast path: no quotes to convert
  const wantSingle = preferred === 'single'
  if (wantSingle ? !line.includes('"') : !line.includes('\''))
    return line

  const parts: string[] = []
  let i = 0
  let segStart = 0
  let inString: 0 | 1 | 2 | 3 = 0 // 0=none, 1=single, 2=double, 3=template
  let stringStart = 0

  while (i < line.length) {
    const ch = line[i]

    if (inString === 0) {
      if (ch === '/') {
        // Comments and regex literals are not strings — quotes inside them
        // must never be converted (corrupted /"([^"]*)"/ patterns, #1369)
        const nxt = line[i + 1]
        if (nxt === '/')
          break
        if (nxt === '*') {
          const end = line.indexOf('*/', i + 2)
          i = end === -1 ? line.length : end + 2
          continue
        }
        if (isRegexStart(line, i)) {
          const end = scanRegexEnd(line, i)
          if (end !== -1) {
            i = end
            continue
          }
        }
        i++
        continue
      }
      if (ch === '"') {
        inString = 2
        stringStart = i
        i++
        continue
      }
      if (ch === '\'') {
        inString = 1
        stringStart = i
        i++
        continue
      }
      if (ch === '`') {
        inString = 3
        i++
        continue
      }
      i++
    }
    else if (inString === 3) {
      // template literal — handle escapes and nested ${...} interpolations
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === '$' && line[i + 1] === '{') {
        // Skip balanced ${...} interpolation (including nested templates/strings)
        i += 2
        let braceDepth = 1
        while (i < line.length && braceDepth > 0) {
          const ic = line[i]
          if (ic === '\'' || ic === '"') {
            i = skipQuoted(line, i, ic)
            continue
          }
          if (ic === '`') {
            // Skip nested template literal
            i++
            let nestedDepth = 0
            while (i < line.length) {
              if (line[i] === '\\') {
                i += 2
                continue
              }
              if (line[i] === '$' && line[i + 1] === '{') {
                nestedDepth++
                i += 2
                continue
              }
              if (line[i] === '}' && nestedDepth > 0) {
                nestedDepth--
                i++
                continue
              }
              if (line[i] === '`' && nestedDepth === 0) {
                i++
                break
              }
              i++
            }
            continue
          }
          if (ic === '{')
            braceDepth++
          else if (ic === '}')
            braceDepth--
          i++
        }
        continue
      }
      if (ch === '`') inString = 0
      i++
    }
    else {
      // single or double string
      if (ch === '\\') {
        i += 2
        continue
      }
      const closeChar = inString === 1 ? '\'' : '"'
      if (ch === closeChar) {
        // Found closing quote — convert if needed
        const stringContent = line.slice(stringStart + 1, i)
        const targetQuote = wantSingle ? '\'' : '"'
        const needConvert = ((inString === 2 && wantSingle) || (inString === 1 && !wantSingle))
          && !hasUnescapedChar(stringContent, targetQuote)
        if (needConvert) {
          // Flush segment before string
          if (stringStart > segStart)
            parts.push(line.slice(segStart, stringStart))
          if (inString === 2)
            parts.push(convertDoubleToSingle(`"${stringContent}"`))
          else
            parts.push(convertSingleToDouble(`'${stringContent}'`))
          segStart = i + 1
        }
        inString = 0
        i++
        continue
      }
      i++
    }
  }

  // If no conversions happened, return original
  if (parts.length === 0)
    return line

  // Flush unclosed string or trailing segment
  if (segStart < line.length)
    parts.push(line.slice(segStart))
  return parts.join('')
}

/**
 * Normalize spacing for a single line (extracted from normalizeCodeSpacing).
 * Uses pre-compiled regex patterns and fast-path maskStrings.
 */
// Characters that trigger spacing normalization — if none are present, skip all 11 regex passes
function isSpacingCharCode(c: number): boolean {
  // { , = + - * / ; < >
  return c === 123 || c === 44 || c === 61 || c === 43 || c === 45 || c === 42 || c === 47 || c === 59 || c === 60 || c === 62
}

const RE_WHITESPACE_CHAR = /\s/

/**
 * Whether `RE_MULTI_SPACE` (`/\s{2,}/`) matches anywhere in `s` from `from`
 * on: two whitespace characters in a row, with the same definition of
 * whitespace. Most lines have none, and this is cheaper than the regex call
 * plus the slicing around it.
 */
function hasWhitespaceRun(s: string, from: number): boolean {
  let prev = false
  for (let i = from; i < s.length; i++) {
    const c = s.charCodeAt(i)
    const ws = c === 32 || (c >= 9 && c <= 13) || (c >= 128 && RE_WHITESPACE_CHAR.test(s[i]))
    if (ws && prev)
      return true
    prev = ws
  }
  return false
}

/**
 * `line` is the code with its indentation already removed; `indentLen` is how
 * long the indentation it will be printed with is. None of the rules can
 * match across indentation, so running them on the bare code gives the same
 * result as running them on the indented line, without first building and
 * flattening that line.
 */
const OP_PLUS = 1
const OP_MINUS = 2
const OP_STAR = 4
const OP_SLASH = 8
const OP_LT = 16
const OP_GT = 32

function isWordCharCode(c: number): boolean {
  return (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95
}

/**
 * Which operator rules can match `t`, as a bit set. Each needs more than its
 * character: `+ - * /` a word character on both sides (`/(\w)\+(\w)/`), `<`
 * and `>` a word character, `)` or `]` before and a digit after. The passes
 * before them only insert whitespace, which never creates such a pair, so a
 * rule whose pair is absent here cannot match when its turn comes. `>` is in
 * nearly every line (`=>`, generics) and almost never before a digit.
 */
function operatorCandidates(t: string): number {
  let ops = 0
  for (let i = 1; i < t.length - 1; i++) {
    const c = t.charCodeAt(i)
    if (c === 43 || c === 45 || c === 42 || c === 47) {
      if (isWordCharCode(t.charCodeAt(i - 1)) && isWordCharCode(t.charCodeAt(i + 1)))
        ops |= c === 43 ? OP_PLUS : c === 45 ? OP_MINUS : c === 42 ? OP_STAR : OP_SLASH
    }
    else if (c === 60 || c === 62) {
      const next = t.charCodeAt(i + 1)
      const prev = t.charCodeAt(i - 1)
      if (next >= 48 && next <= 57 && (isWordCharCode(prev) || prev === 41 || prev === 93))
        ops |= c === 60 ? OP_LT : OP_GT
    }
  }
  return ops
}

function normalizeSpacingLine(line: string, indentLen: number): string {
  // Fast path: skip very short lines (closing braces, etc.)
  if (indentLen + line.length < 4)
    return line

  // Fast path: skip comment lines
  let firstNonSpace = 0
  while (firstNonSpace < line.length && (line[firstNonSpace] === ' ' || line[firstNonSpace] === '\t'))
    firstNonSpace++
  if (firstNonSpace < line.length) {
    const c = line[firstNonSpace]
    if (c === '/' && (line[firstNonSpace + 1] === '/' || line[firstNonSpace + 1] === '*'))
      return line
    // Block-comment continuation lines (`* ...` inside /** ... */) are prose,
    // not code — spacing rules corrupted JSDoc examples like `${expr}` (#1369).
    if (c === '*')
      return line
  }

  // Fast path: if no operator/punctuation characters exist, nothing to normalize
  let hasSpacingChar = false
  for (let j = firstNonSpace; j < line.length; j++) {
    if (isSpacingCharCode(line.charCodeAt(j))) {
      hasSpacingChar = true
      break
    }
  }
  if (!hasSpacingChar)
    return line

  const { text, strings } = maskStrings(line)
  let t = text
  // Each pattern needs its literal character, and no replacement introduces
  // one, so a pattern whose character is absent can be skipped outright.
  if (t.includes('{')) {
    t = t.replace(RE_SPACE_BEFORE_BRACE, '$1 {')
    t = t.replace(RE_SPACE_AFTER_BRACE_KW, '{ $1')
  }
  if (t.includes(','))
    t = t.replace(RE_COMMA_SPACE, ', $1')
  if (t.includes('='))
    t = t.replace(RE_EQUALS_SPACE, ' = ')
  const ops = operatorCandidates(t)
  if (ops & OP_PLUS)
    t = t.replace(RE_PLUS_OP, '$1 + ')
  if (ops & OP_MINUS)
    t = t.replace(RE_MINUS_OP, '$1 - ')
  if (ops & OP_STAR)
    t = t.replace(RE_STAR_OP, '$1 * ')
  if (ops & OP_SLASH)
    t = t.replace(RE_SLASH_OP, '$1 / ')
  if (t.includes(';'))
    t = t.replace(RE_SEMI_SPACE, '; $1')
  if (ops & OP_LT)
    t = t.replace(RE_LT_OP, '$1 < $2')
  if (ops & OP_GT)
    t = t.replace(RE_GT_OP, '$1 > $2')

  // Collapse multi-spaces in code (not leading whitespace)
  if (hasWhitespaceRun(t, firstNonSpace)) {
    if (firstNonSpace > 0) {
      const rest = t.slice(firstNonSpace)
      t = t.slice(0, firstNonSpace) + rest.replace(RE_MULTI_SPACE, ' ')
    }
    else {
      t = t.replace(RE_MULTI_SPACE, ' ')
    }
  }

  if (t === text)
    return line

  return strings.length > 0 ? unmaskStrings(t, strings) : t
}

// ── Multi-line template-literal tracking ──────────────────────────────────
// The line-based formatter must never touch the *contents* of a template
// literal (re-indenting, re-spacing `${` → `$ {`, re-quoting, or trimming would
// corrupt the string and break interpolation). These helpers track, line by
// line, whether we are inside a template literal's text so such lines can be
// emitted verbatim. The scan degrades safely: on exotic input it can only ever
// under-format (skip a line), never corrupt one.
// `start` records the index of the backtick that opened the template, but only
// while scanning the line on which it opened (carried-over contexts from earlier
// lines are reset to -1 on entry). It lets callers split an opening line into a
// formattable code prefix and a verbatim template tail.
type TmplCtx = { t: 'tmpl', start: number } | { t: 'interp', braces: number }

/** True when the next character to process is inside template *text*. */
function inTemplateText(stack: TmplCtx[]): boolean {
  const top = stack[stack.length - 1]
  return top !== undefined && top.t === 'tmpl'
}

/** Skip a normal '...' / "..." string; returns the index past the close. */
function skipQuoted(line: string, i: number, quote: string): number {
  i++
  while (i < line.length) {
    const c = line[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === quote)
      return i + 1
    i++
  }
  return i
}

/**
 * Advance template-literal tracking across one line (mutates `stack`). `stack`
 * records nested template / `${...}` interpolation contexts so callers know,
 * per line, whether they're inside template text.
 *
 * Returns the split index for a line that *begins* in code but *ends* inside
 * template text: the position of the backtick that opened the outermost template
 * still open at end-of-line. Everything from that index to EOL is verbatim
 * template content; the prefix before it is ordinary code. Returns -1 when the
 * line does not end inside a template opened on this line (callers fall back to
 * their start-of-line `inTemplateText` check for fully-interior lines).
 */
function advanceTemplateState(line: string, stack: TmplCtx[]): number {
  // Carried-over template contexts opened on earlier lines are not split points
  // for *this* line — their text already started before column 0.
  for (const ctx of stack) {
    if (ctx.t === 'tmpl')
      ctx.start = -1
  }
  let firstTmplReentry = -1
  let i = 0
  while (i < line.length) {
    const top = stack[stack.length - 1]
    const ch = line[i]

    if (top === undefined || top.t === 'interp') {
      // Code context: top level, or inside ${ ... }.
      if (ch === '`') {
        stack.push({ t: 'tmpl', start: i })
        i++
        continue
      }
      if (ch === '\'' || ch === '"') {
        i = skipQuoted(line, i, ch)
        continue
      }
      if (ch === '/') {
        if (line[i + 1] === '/')
          break // line comment — nothing template-relevant after it
        // An inline block comment's text is prose, and a regex literal's
        // pattern is not code: the backtick in `/[a-z]+`/g` opens no
        // template. Read as one, the rest of the line was taken for template
        // text and the code before it formatted without the regex masked -
        // which spaced the pattern's own operators, `[a-z]` to `[a - z]`,
        // and quietly changed what it matches.
        if (line[i + 1] === '*') {
          const end = line.indexOf('*/', i + 2)
          if (end === -1)
            break // runs past end of line; nothing template-relevant after it
          i = end + 2
          continue
        }
        if (isRegexStart(line, i)) {
          const end = scanRegexEnd(line, i)
          if (end !== -1) {
            i = end
            continue
          }
        }
        i++
        continue
      }
      if (top !== undefined) {
        // Inside ${...}: balance braces so the matching } closes the interp.
        if (ch === '{') {
          top.braces++
          i++
          continue
        }
        if (ch === '}') {
          if (top.braces === 0) {
            stack.pop()
            if (firstTmplReentry < 0 && inTemplateText(stack))
              firstTmplReentry = i + 1
          }
          else {
            top.braces--
          }
          i++
          continue
        }
      }
      i++
    }
    else {
      // Inside template text.
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === '`') {
        stack.pop()
        i++
        continue
      }
      if (ch === '$' && line[i + 1] === '{') {
        stack.push({ t: 'interp', braces: 0 })
        i += 2
        continue
      }
      i++
    }
  }

  // If this line closed a multi-line `${...}` interpolation back into template text,
  // protect everything from that `}` onward verbatim (even if the template closes later on this line).
  if (firstTmplReentry >= 0)
    return firstTmplReentry

  // If the line ends inside template text, find the outermost (bottom-most)
  // template opened on this line — its backtick is where verbatim content begins.
  if (inTemplateText(stack)) {
    for (const ctx of stack) {
      if (ctx.t === 'tmpl' && ctx.start >= 0)
        return ctx.start
    }
  }
  return -1
}

/**
 * Determine whether a line ends inside a /* ... *​/ block comment.
 * `startsIn` is the state carried over from the previous line. Quoted strings,
 * regex literals, and template literals are skipped so comment markers inside
 * them don't flip the state; `//` line comments end scanning for the rest of the line.
 */
function blockCommentStateAfter(line: string, startsIn: boolean): boolean {
  let inBlock = startsIn
  let inStr: string | null = null
  let i = 0
  while (i < line.length) {
    const ch = line[i]
    if (inBlock) {
      if (ch === '*' && line[i + 1] === '/') {
        inBlock = false
        i += 2
        continue
      }
      i++
      continue
    }
    if (inStr) {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === inStr)
        inStr = null
      i++
      continue
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      inStr = ch
      i++
      continue
    }
    if (ch === '/') {
      if (line[i + 1] === '/')
        break
      if (line[i + 1] === '*') {
        inBlock = true
        i += 2
        continue
      }
      if (isRegexStart(line, i)) {
        const end = scanRegexEnd(line, i)
        if (end !== -1) {
          i = end
          continue
        }
      }
    }
    i++
  }
  return inBlock
}

/**
 * Fused single-pass code line processor.
 * Combines fixQuotes + fixIndentation + normalizeCodeSpacing + removeStylisticSemicolons
 * into ONE split/join cycle instead of four separate ones.
 */
function processCodeLinesFused(lines: string[], cfg: PickierConfig): string[] {
  const len = lines.length
  const result = new Array<string>(len)
  const preferred = cfg.format.quotes
  const doSemiRemoval = cfg.format.semi === true
  let indentLevel = 0
  let hangDepth = 0
  let inBlockComment = false
  // Levels a block inherits from the continuation line that opened it. A
  // callback in a method chain opens its block on a `.method(` line, which
  // is itself a level deeper than the statement, so its body belongs two
  // levels in - counted from the statement alone, the whole body and the
  // closing `})` came back a level short.
  const blockBumps: number[] = []
  let bumpDepth = 0
  // A `case`/`default:` label opens a body that carries no braces, so the
  // brace tracker above never counts a level for it and every statement in the
  // body came back at the label's own indentation:
  //
  //     case 'major':
  //     next.minor = 0          // belongs one level deeper
  //
  // That is what the formatter did to every switch it was run over. These
  // track, per open block, whether the block is a switch body and whether a
  // label inside it is currently owed a level.
  const blockIsSwitch: boolean[] = []
  const caseBumps: number[] = []
  let caseDepth = 0
  const tmplStack: TmplCtx[] = []

  for (let idx = 0; idx < len; idx++) {
    let line = lines[idx]

    // Lines inside a multi-line /* ... */ comment are prose, not code — emit
    // them verbatim. Re-indenting stripped the conventional ` * ` alignment
    // (which hasIndentIssue explicitly accepts) and quote/spacing rules
    // rewrote JSDoc text and code examples (#1369).
    if (inBlockComment) {
      inBlockComment = blockCommentStateAfter(line, true)
      result[idx] = line
      continue
    }

    // Lines inside a multi-line template literal's text are emitted verbatim —
    // re-indenting / re-spacing them corrupts the string and breaks ${...}.
    const protectedLine = inTemplateText(tmplStack)
    let splitIdx = -1
    if (tmplStack.length > 0 || line.indexOf('`') !== -1)
      splitIdx = advanceTemplateState(line, tmplStack)
    if (protectedLine) {
      result[idx] = line
      continue
    }

    // Track whether this plain code line leaves us inside a block comment.
    // Template-involved lines are skipped: their backtick content is already
    // handled above and must not be mistaken for comment markers.
    // Starting outside a comment, only a `/*` can leave the line inside one.
    if (splitIdx < 0 && tmplStack.length === 0)
      inBlockComment = line.includes('/*') && blockCommentStateAfter(line, false)

    // The line begins in code but ends inside a template opened on this line.
    // Format only the code prefix and re-attach the template tail verbatim so its
    // trailing whitespace / internal spacing is never collapsed (issue #1361).
    let tmplTail = ''
    let prefixEndedWithSpace = false
    let whitespaceOnlyTemplatePrefix = ''
    if (splitIdx >= 0) {
      tmplTail = line.slice(splitIdx)
      const prefix = line.slice(0, splitIdx)
      if (prefix.length === 0) {
        result[idx] = tmplTail
        continue
      }
      prefixEndedWithSpace = RE_TRAILING_WS.test(prefix)
      if (prefix.trim().length === 0)
        whitespaceOnlyTemplatePrefix = prefix
      line = prefix
    }

    if (line.length === 0) {
      result[idx] = ''
      continue
    }

    // Phase 1: Fix quotes
    line = fixQuotesLine(line, preferred)

    // Phase 2: Fix indentation (manual char loop avoids regex overhead)
    let wsEnd = 0
    while (wsEnd < line.length && (line.charCodeAt(wsEnd) === 32 || line.charCodeAt(wsEnd) === 9))
      wsEnd++
    const trimmed = line.slice(wsEnd).trimEnd()
    // Comments may contain delimiters or precede real code on the same line.
    // Classify the code that remains, without rewriting the authored comment.
    const indentationCode = trimmed.includes('//') || trimmed.includes('/*')
      ? maskNonCode(trimmed).replace(RE_MASKED_COMMENTS, ' ').trim()
      : trimmed

    // A closing line sits where the line that opened its block sat, so it
    // keeps that block's inherited levels for its own indent and gives them
    // up afterwards
    let closingBump = 0
    if (RE_CLOSING_BRACE.test(indentationCode)) {
      indentLevel = Math.max(0, indentLevel - 1)
      closingBump = blockBumps.pop() ?? 0
      // Given up before this line's own indent is measured: the brace closing
      // a switch belongs to the switch statement, not to its last case body.
      caseDepth -= caseBumps.pop() ?? 0
      blockIsSwitch.pop()
    }

    // Continuation lines (`.method()` chains, ternary `?` / `:` branches,
    // `&&` / `||` operands) conventionally sit one level deeper than the
    // statement they continue — previously they were flattened (#1369)
    const continuationBump = RE_CONTINUATION_LINE.test(indentationCode) ? 1 : 0

    // `default:` is a legal property name, so a label only counts inside a
    // switch body - never in an object literal that happens to declare one.
    const switchIdx = caseBumps.length - 1
    const isCaseLabel = switchIdx >= 0 && blockIsSwitch[switchIdx] === true && RE_CASE_LABEL.test(indentationCode)
    // The label announces the body; it does not sit in it.
    const caseLabelAdjust = isCaseLabel ? -(caseBumps[switchIdx] ?? 0) : 0

    const indent = cfg.format.preserveCodeIndentation
      ? line.slice(0, wsEnd)
      : makeIndent(indentLevel + bumpDepth + hangDepth + continuationBump + caseDepth + caseLabelAdjust, cfg)
    bumpDepth -= closingBump

    // Opens a block: ends in `{`, `[` or `(` (`trimmed` has no trailing whitespace)
    const lastCode = indentationCode.charCodeAt(indentationCode.length - 1)
    if (lastCode === 123 || lastCode === 91 || lastCode === 40) {
      indentLevel += 1
      // Only a chained call carries its own level into the block it opens:
      // the callback belongs to that `.method(` line. A wrapped condition
      // (`&& …) {`) is part of a statement header, and the block it opens
      // belongs to the statement, as does its body.
      const inherited = continuationBump === 1 && indentationCode.charCodeAt(0) === 46 ? 1 : 0
      blockBumps.push(inherited)
      blockIsSwitch.push(RE_SWITCH_HEADER.test(indentationCode))
      caseBumps.push(0)
      bumpDepth += inherited
      hangDepth = 0
    }
    else if (indentationCode) {
      // Brace-less control flow (`if (x)` / `else` / `for (...)` without `{`)
      // hangs its single statement one level deeper; previously that
      // statement was snapped back to the enclosing level (#1369).
      //
      // The decision is made on the masked line (lexer.ts), because both the
      // condition and the comment have to be read as code: a `//` inside a
      // string is not a comment, so stripping from it cut the condition in
      // half, and a quote inside a regex is not a string, so the condition
      // never closed. Either way the statement under it lost its level:
      //
      //     if (before.includes('//'))
      //       return true            // snapped back to the `if`'s level
      //
      // An arrow body hangs for the same reason and was lost the same way:
      //
      //     items.find(
      //       item =>
      //       item.endsWith('x')     // snapped back to the arrow's level
      //
      // Masking costs a lex, so only a line that could hang one is masked.
      if (!RE_CONTROL_START.test(indentationCode) && indentationCode.indexOf('=>') === -1) {
        hangDepth = 0
      }
      else {
        const masked = maskNonCode(indentationCode)
        const code = masked.includes('//') ? masked.replace(RE_TRAILING_LINE_COMMENT, '') : masked
        hangDepth = isHangingControlLine(code) || RE_ARROW_TAIL.test(code) ? hangDepth + 1 : 0
      }
    }

    if (isCaseLabel) {
      // An unbraced label owes its body one level until the next label or the
      // switch's own closing brace. A braced one (`case x: {`) owes nothing -
      // the brace tracker already counted that level on this same line.
      const opensOwnBlock = lastCode === 123 || lastCode === 91 || lastCode === 40
      const owed = opensOwnBlock ? 0 : 1
      caseDepth += owed - (caseBumps[switchIdx] ?? 0)
      caseBumps[switchIdx] = owed
    }

    // Phase 3: Normalize spacing. The rules run on the code alone and the
    // indentation is put in front afterwards; it is all spaces or tabs, so
    // the anchored semicolon patterns and trimEnd behave as on the full line.
    let body = normalizeSpacingLine(trimmed, indent.length)
    let dropLine = false

    // Phase 4: Remove stylistic semicolons (if enabled)
    if (doSemiRemoval) {
      if (!RE_FOR_LOOP.test(body)) {
        if (RE_EMPTY_SEMI.test(body)) {
          dropLine = true
        }
        else if (!body.includes('//') || RE_DUP_SEMI.test(maskNonCode(body))) {
          body = body.replace(RE_DUP_SEMI, ';')
        }
      }
    }

    // Spacing normalization can introduce a trailing space when a line ends
    // with an assignment operator. Run the configured whitespace guarantee
    // after every code transformation; template text bypasses this pipeline,
    // and an opening template's intentional separator is restored below.
    if (dropLine) {
      line = ''
    }
    else if (cfg.format.trimTrailingWhitespace) {
      body = body.trimEnd()
      line = body.length === 0 ? '' : indent + body
    }
    else {
      line = indent + body
    }

    if (splitIdx >= 0) {
      // Restore a single separating space the prefix may have had before the
      // backtick (e.g. `return \`…\``), then append the untouched template tail.
      if (whitespaceOnlyTemplatePrefix)
        line = whitespaceOnlyTemplatePrefix
      else if (prefixEndedWithSpace && !RE_TRAILING_WS.test(line))
        line += ' '
      line += tmplTail
    }

    result[idx] = line
  }

  return result
}

// A fence opener/closer: 3+ backticks or tildes, indentation allowed (fences
// nested in list items are indented past the usual three spaces)
const RE_MD_FENCE = /^[ \t]*(`{3,}|~{3,})(.*)$/
const RE_MD_ATX_HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/

/**
 * Whitespace normalization for markdown, which the code-oriented pass gets
 * wrong in two ways that change what a document means:
 *
 * - A fenced code block is literal content. Trailing spaces and blank runs
 *   inside it belong to the sample - often inside a string or template
 *   literal - so the block is copied through verbatim.
 * - Two or more trailing spaces before a non-blank line are a hard line
 *   break (`<br>`). They are kept, normalized to exactly two; trailing
 *   whitespace anywhere else is trimmed.
 *
 * Fences follow CommonMark: a block closes only on a run of the same
 * character at least as long as the opener with nothing after it, and an
 * unclosed fence runs to the end of the document.
 */
function normalizeMarkdownLines(rawLines: string[], cfg: PickierConfig): string[] {
  const trim = cfg.format.trimTrailingWhitespace
  const maxConsecutive = Math.max(0, cfg.format.maxConsecutiveBlankLines)
  const out: string[] = []
  let blank = 0
  let fenceChar = ''
  let fenceLen = 0

  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i]

    if (fenceChar !== '') {
      const close = l.indexOf(fenceChar) !== -1 ? RE_MD_FENCE.exec(l) : null
      if (close && close[1][0] === fenceChar && close[1].length >= fenceLen && close[2].trim() === '') {
        fenceChar = ''
        out.push(trim ? l.replace(RE_TRAILING_WS, '') : l)
      }
      else {
        out.push(l)
      }
      continue
    }

    if (l.length === 0 || l.trim() === '') {
      blank++
      if (blank <= maxConsecutive)
        out.push('')
      continue
    }
    blank = 0

    if (l.indexOf('```') !== -1 || l.indexOf('~~~') !== -1) {
      const open = RE_MD_FENCE.exec(l)
      if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
        fenceChar = open[1][0]
        fenceLen = open[1].length
        out.push(trim ? l.replace(RE_TRAILING_WS, '') : l)
        continue
      }
    }

    const last = l.charCodeAt(l.length - 1)
    if (!trim || (last !== 32 && last !== 9)) {
      out.push(l)
      continue
    }

    const trimmed = l.replace(RE_TRAILING_WS, '')
    const next = rawLines[i + 1]
    const hardBreak = l.endsWith('  ')
      && next !== undefined
      && next.trim() !== ''
      && !RE_MD_ATX_HEADING.test(l)
    out.push(hardBreak ? `${trimmed}  ` : trimmed)
  }

  return out
}

function collapseBlankLines(lines: string[], maxConsecutive: number): string[] {
  const out: string[] = []
  let blank = 0
  const stack: TmplCtx[] = []
  for (const l of lines) {
    // Blank lines inside a multi-line template literal are part of the string —
    // keep them verbatim rather than collapsing them.
    const protectedLine = inTemplateText(stack)
    if (stack.length > 0 || l.indexOf('`') !== -1)
      advanceTemplateState(l, stack)
    if (protectedLine) {
      out.push(l)
      blank = 0
      continue
    }
    if (l === '') {
      blank++
      if (blank <= maxConsecutive)
        out.push('')
    }
    else {
      blank = 0
      out.push(l)
    }
  }
  return out
}

export function formatCode(src: string, cfg: PickierConfig, filePath: string): string {
  if (src.length === 0)
    return ''
  // Leave SQL files untouched (linted by migration rules, never reformatted)
  if (getFileExt(filePath).toLowerCase() === '.sql')
    return src

  // OPTIMIZATION: Only replace \r\n when the file actually contains \r
  const normalized = src.includes('\r') ? src.replace(/\r\n/g, '\n') : src
  // Generic whitespace cleanup would change quoted shell values and heredocs.
  if (isShellFile(filePath, normalized))
    return applyFinalNewline(processShellLinesFused(normalized.replace(RE_LEADING_BLANKS, ''), cfg), cfg)
  // YAML files: preserve literal block scalars (`|`, `>`) and comments before generic blank-line collapsing.
  if (isYamlFileExt(filePath))
    return applyFinalNewline(formatYaml(normalized.replace(RE_LEADING_BLANKS, ''), cfg), cfg)

  const rawLines = normalized.split('\n')
  let lines: string[]

  if (isMarkdownFileExt(filePath)) {
    lines = normalizeMarkdownLines(rawLines, cfg)
  }
  else if (cfg.format.trimTrailingWhitespace) {
    // Combine trimming and blank line collapsing in one pass
    lines = []
    let blank = 0
    const maxConsecutive = Math.max(0, cfg.format.maxConsecutiveBlankLines)
    const stack: TmplCtx[] = []

    for (const l of rawLines) {
      // Inside a multi-line template literal, keep the line verbatim — trimming
      // trailing whitespace or collapsing blanks would change the string value.
      // `endsInTemplate` covers the opening line, whose tail (after the backtick)
      // is template content even though the line *starts* in code (issue #1361).
      const protectedLine = inTemplateText(stack)
      let endsInTemplate = false
      if (stack.length > 0 || l.indexOf('`') !== -1)
        endsInTemplate = advanceTemplateState(l, stack) >= 0
      if (protectedLine || endsInTemplate) {
        lines.push(l)
        blank = 0
        continue
      }

      // Fast path: skip regex for lines that don't end with whitespace
      const last = l[l.length - 1]
      const trimmed = (last === ' ' || last === '\t') ? l.replace(RE_TRAILING_WS, '') : l
      if (trimmed === '') {
        blank++
        if (blank <= maxConsecutive)
          lines.push('')
      }
      else {
        blank = 0
        lines.push(trimmed)
      }
    }
  }
  else {
    // Just collapse blank lines
    lines = collapseBlankLines(rawLines, Math.max(0, cfg.format.maxConsecutiveBlankLines))
  }

  let joined: string
  if (isCodeFileExt(filePath) && !(lines.length > 0 && lines[0].startsWith('#!'))) {
    // TS/JS without a shebang (so never shell): leading blank lines, imports
    // and the code pass all work on the one array, joined once at the end.
    let first = 0
    while (first < lines.length && lines[first] === '')
      first++
    if (first > 0)
      lines = lines.slice(first)
    lines = formatImportLines(lines) ?? lines
    joined = processCodeLinesFused(lines, cfg).join('\n')
    const paddingCfg = cfg.pluginRules?.['style/padding-line-between-statements']
      ?? cfg.pluginRules?.['padding-line-between-statements']
    const paddingSeverity = Array.isArray(paddingCfg) ? paddingCfg[0] : paddingCfg
    if (paddingSeverity && paddingSeverity !== 'off') {
      const paddingOpts = Array.isArray(paddingCfg) ? paddingCfg[1] : undefined
      joined = formatPaddingLinesBetweenStatements(joined, paddingOpts)
    }
    return applyFinalNewline(joined, cfg)
  }

  joined = lines.join('\n')
  // Remove any leading blank lines at the top of the file
  joined = joined.replace(RE_LEADING_BLANKS, '')

  // import management (ts/js only)
  if (isCodeFileExt(filePath))
    joined = formatImports(joined)

  // json/package/tsconfig sorting & pretty-printing
  if (isJsonFileExt(filePath)) {
    const sorted = trySortKnownJson(joined, filePath, cfg)
    if (sorted != null)
      joined = sorted
  }

  // Shell formatting: indentation normalization
  if (isShellFile(filePath, joined)) {
    joined = processShellLinesFused(joined, cfg)
  }
  // STX / HTML template formatting (embedded scripts + component markup)
  else if (isStxFileExt(filePath) || isHtmlFileExt(filePath)) {
    joined = formatStx(joined, cfg, filePath)
  }
  // CSS formatting
  else if (isCssFileExt(filePath)) {
    joined = formatCss(joined, cfg)
  }
  // FUSED: quotes + indentation + spacing + semicolons in ONE split/join pass
  else if (isCodeFileExt(filePath)) {
    joined = processCodeLinesFused(joined.split('\n'), cfg).join('\n')
  }
  else {
    joined = fixQuotes(joined, cfg.format.quotes, filePath)
  }

  return applyFinalNewline(joined, cfg)
}

/**
 * Final newline policy: replace the whole trailing run of newlines, however
 * long, so a second pass never changes it. Trimming one newline at a time
 * left runs that blank-line collapsing does not reach (an unclosed markdown
 * fence, maxConsecutiveBlankLines > 1) shrinking on every run.
 */
function applyFinalNewline(joined: string, cfg: PickierConfig): string {
  let end = joined.length
  while (end > 0 && joined.charCodeAt(end - 1) === 10)
    end--
  if (cfg.format.finalNewline === 'none')
    return end === joined.length ? joined : joined.slice(0, end)
  const tail = cfg.format.finalNewline === 'two' ? '\n\n' : '\n'
  if (joined.length - end === tail.length)
    return joined
  return joined.slice(0, end) + tail
}

/**
 * Whether the string opening at `openIdx` can switch to the target quote style
 * without changing its runtime value — i.e. it contains no unescaped target
 * quote before its closing quote. Mirrors the fixer's guard so the linter
 * never flags a quote the fixer refuses to rewrite.
 */
function quoteConvertible(line: string, openIdx: number, quote: string, target: string): boolean {
  for (let j = openIdx + 1; j < line.length; j++) {
    const c = line[j]
    if (c === '\\') {
      j++
      continue
    }
    if (c === quote)
      return true
    if (c === target)
      return false
  }
  return true
}

export function detectQuoteIssues(line: string, preferred: 'single' | 'double'): number[] {
  // return character indices (0-based) where offending quote starts

  // Skip TypeScript triple-slash directives (they must use double quotes)
  if (/^\s*\/\/\/\s*<reference/.test(line)) {
    return []
  }

  const indices: number[] = []

  // Track if we're inside any type of string to avoid flagging quotes inside them
  let inString: 'single' | 'double' | 'template' | null = null
  let escaped = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]

    if (escaped) {
      escaped = false
      continue
    }

    if (ch === '\\') {
      escaped = true
      continue
    }

    // Check for string boundaries
    if (!inString) {
      // Not inside any string - check if we're entering one
      if (ch === '/' && line[i + 1] === '/') {
        // Rest of the line is a comment — quotes there are prose, not code
        break
      }
      if (ch === '\'') {
        if (preferred === 'double' && quoteConvertible(line, i, '\'', '"')) {
          // Single quote when double is preferred
          indices.push(i)
        }
        inString = 'single'
        continue
      }
      else if (ch === '"') {
        if (preferred === 'single' && quoteConvertible(line, i, '"', '\'')) {
          // Double quote when single is preferred
          indices.push(i)
        }
        inString = 'double'
        continue
      }
      else if (ch === '`') {
        inString = 'template'
        continue
      }
    }
    else {
      // Inside a string - check if we're exiting
      if ((inString === 'single' && ch === '\'')
        || (inString === 'double' && ch === '"')
        || (inString === 'template' && ch === '`')) {
        inString = null
        continue
      }
    }
  }

  return indices
}

export function hasIndentIssue(
  leading: string,
  indentSize: number,
  indentStyle: 'spaces' | 'tabs' = 'spaces',
  lineContent?: string,
): boolean {
  if (indentStyle === 'tabs') {
    // For tabs style, require leading indentation to be tabs only
    return /[^\t]/.test(leading)
  }
  if (/\t/.test(leading))
    return true
  const spaces = leading.length

  // Block comment continuation lines ( * ...) and closing ( */) use
  // base_indent + 1 space for * alignment — this is standard convention
  // in JS/TS/CSS and should not be flagged
  if (lineContent && spaces % indentSize === 1) {
    const trimmed = lineContent.trimStart()
    if (trimmed.startsWith('* ') || trimmed.startsWith('*/') || trimmed === '*')
      return false
  }

  return spaces % indentSize !== 0
}

/**
 * Skip a template literal starting at `input[start] === '\`'`, returning the
 * index just past its closing backtick. Handles `${...}` interpolations —
 * including nested templates and quoted strings inside them — by balancing
 * braces, so the *correct* closing backtick is found rather than the first
 * backtick of a nested template. Returns input.length for an unterminated
 * (multi-line) opening.
 */
function skipTemplate(input: string, start: number): number {
  let i = start + 1
  while (i < input.length) {
    const c = input[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === '`')
      return i + 1
    if (c === '$' && input[i + 1] === '{') {
      i += 2
      let depth = 1
      while (i < input.length && depth > 0) {
        const d = input[i]
        if (d === '\\') {
          i += 2
          continue
        }
        if (d === '`') {
          i = skipTemplate(input, i)
          continue
        }
        if (d === '\'' || d === '"') {
          i = skipQuoted(input, i, d)
          continue
        }
        if (d === '{')
          depth++
        else if (d === '}')
          depth--
        i++
      }
      continue
    }
    i++
  }
  return i
}

// Keywords after which a `/` starts a regex literal rather than division
const REGEX_PRECEDING_KEYWORDS = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'do', 'else', 'case', 'yield', 'await'])

/**
 * Heuristic: does the `/` at `slashIdx` start a regex literal (vs division)?
 * A regex can start after an operator/opening punctuator or certain keywords;
 * after an identifier, number, `)` or `]` a `/` is division.
 */
function isRegexStart(input: string, slashIdx: number): boolean {
  let j = slashIdx - 1
  while (j >= 0 && (input[j] === ' ' || input[j] === '\t'))
    j--
  if (j < 0)
    return true
  const prev = input[j]
  if ('(,=:[!&|?;{}<>+-*%^~'.includes(prev))
    return true
  if (/[\w$]/.test(prev)) {
    let k = j
    while (k >= 0 && /[\w$]/.test(input[k]))
      k--
    return REGEX_PRECEDING_KEYWORDS.has(input.slice(k + 1, j + 1))
  }
  return false
}

/**
 * Scan a regex literal starting at `start` (pointing at the opening `/`).
 * Handles `\` escapes and `[...]` character classes (where `/` is literal).
 * Returns the index just past the closing `/` and its flags, or -1 when the
 * literal does not terminate on this line (then treated as division).
 */
function scanRegexEnd(input: string, start: number): number {
  let i = start + 1
  let inClass = false
  let classStart = -1
  while (i < input.length) {
    const c = input[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === '[' && !inClass) {
      inClass = true
      classStart = i
    }
    else if (c === ']' && inClass) {
      // `]` directly after `[` or `[^` is a literal, not the class end
      const bodyStart = input[classStart + 1] === '^' ? classStart + 2 : classStart + 1
      if (i !== bodyStart)
        inClass = false
    }
    else if (c === '/' && !inClass) {
      i++
      while (i < input.length && /[a-z]/i.test(input[i]))
        i++
      return i
    }
    i++
  }
  return -1
}

function maskStrings(input: string): { text: string, strings: string[] } {
  // Fast path: no quotes or slashes at all — skip character scan
  if (!input.includes('\'') && !input.includes('"') && !input.includes('`') && !input.includes('/'))
    return { text: input, strings: [] }

  const strings: string[] = []
  const parts: string[] = []
  let i = 0
  let segStart = 0
  while (i < input.length) {
    const ch = input[i]
    if (ch === '/') {
      const next = input[i + 1]
      if (next === '/') {
        // Trailing line comment — prose, masked so spacing rules don't
        // rewrite hyphenated words (`as-is` → `as - is`, #1369)
        if (i > segStart)
          parts.push(input.slice(segStart, i))
        strings.push(input.slice(i))
        parts.push(`@@S${strings.length - 1}@@`)
        segStart = input.length
        break
      }
      if (next === '*') {
        // Inline block comment — masked for the same reason
        const end = input.indexOf('*/', i + 2)
        const stop = end === -1 ? input.length : end + 2
        if (i > segStart)
          parts.push(input.slice(segStart, i))
        strings.push(input.slice(i, stop))
        parts.push(`@@S${strings.length - 1}@@`)
        i = stop
        segStart = i
        continue
      }
      if (isRegexStart(input, i)) {
        const end = scanRegexEnd(input, i)
        if (end !== -1) {
          // Mask the regex literal — spacing rules corrupted quantifiers
          // (`/a{2,3}/` → `/a {2, 3}/`) and character classes (#1369).
          if (i > segStart)
            parts.push(input.slice(segStart, i))
          strings.push(input.slice(i, end))
          parts.push(`@@S${strings.length - 1}@@`)
          i = end
          segStart = i
          continue
        }
      }
      i++
      continue
    }
    if (ch === '\'' || ch === '"' || ch === '`') {
      // Flush non-string segment
      if (i > segStart)
        parts.push(input.slice(segStart, i))
      const start = i
      if (ch === '`') {
        // Template: skip ${...} interpolations (which may contain nested
        // templates/strings) so the real closing backtick is matched.
        i = skipTemplate(input, i)
      }
      else {
        const close = ch
        i++
        while (i < input.length) {
          if (input[i] === '\\') {
            i += 2
            continue
          }
          if (input[i] === close) {
            i++
            break
          }
          i++
        }
      }
      strings.push(input.slice(start, i))
      parts.push(`@@S${strings.length - 1}@@`)
      segStart = i
      continue
    }
    i++
  }
  // Flush trailing segment
  if (segStart < input.length)
    parts.push(input.slice(segStart))
  return { text: parts.join(''), strings }
}

/**
 * Put the masked strings back: every `@@S<n>@@`, scanned left to right
 * without rescanning what was inserted — what `/@@S(\d+)@@/g` did, minus the
 * regex and callback per line.
 */
function unmaskStrings(text: string, strings: string[]): string {
  if (strings.length === 0)
    return text
  let out = ''
  let from = 0
  let i = text.indexOf('@@S')
  while (i !== -1) {
    let j = i + 3
    while (j < text.length && text.charCodeAt(j) >= 48 && text.charCodeAt(j) <= 57)
      j++
    if (j > i + 3 && text.charCodeAt(j) === 64 && text.charCodeAt(j + 1) === 64) {
      out += text.slice(from, i) + (strings[Number(text.slice(i + 3, j))] ?? '')
      from = j + 2
      i = text.indexOf('@@S', from)
    }
    else {
      i = text.indexOf('@@S', i + 1)
    }
  }
  return from === 0 ? text : out + text.slice(from)
}

type ImportKind = 'value' | 'type' | 'side-effect'

interface ParsedImport {
  kind: ImportKind
  source: string
  defaultName?: string
  namespaceName?: string
  named: Array<{ name: string, alias?: string }>
  namedTypes: Array<{ name: string, alias?: string }>
  original: string
  /** Comment lines written above this import, emitted above it again. */
  comments?: string[]
}

function isIdentCharCode(c: number): boolean {
  return (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 36
}

/**
 * Whether `name` appears in `text` as a whole identifier token, as the
 * pattern `/[$A-Z_][\w$]*\/gi` would split it: a run of `[\w$]` characters
 * holds one token, starting at its first non-digit and running to the end of
 * the run. Searching for the few imported names directly is much cheaper
 * than collecting every identifier in the file.
 */
function hasIdentifierToken(text: string, name: string): boolean {
  let from = 0
  while (true) {
    const p = text.indexOf(name, from)
    if (p === -1)
      return false
    from = p + 1
    if (isIdentCharCode(text.charCodeAt(p + name.length)))
      continue
    let q = p - 1
    let startsHere = true
    while (q >= 0) {
      const c = text.charCodeAt(q)
      if (!isIdentCharCode(c))
        break
      if (c < 48 || c > 57) {
        startsHere = false
        break
      }
      q--
    }
    if (startsHere)
      return true
  }
}

const RE_DIRECTIVE_PROLOGUE = /^\s*(['"])use (?:strict|client|server)\1\s*;?\s*$/

export function formatImports(source: string): string {
  // Fast path: if file doesn't start with import/comment/blank/directive-prologue, no import block to process
  const firstChar = source[0]
  if (firstChar !== 'i' && firstChar !== ' ' && firstChar !== '\t' && firstChar !== '/' && firstChar !== '\n' && firstChar !== '\'' && firstChar !== '"')
    return source

  const out = formatImportLines(source.split('\n'))
  return out === null ? source : out.join('\n')
}

/**
 * The import organizer on a file already split into lines. Returns the new
 * lines, or null when the file is left as it is, so formatCode can keep
 * working on one array instead of joining and re-splitting the file.
 */
function formatImportLines(lines: string[]): string[] | null {
  // Same fast path as formatImports, on the first character of the joined text
  const firstChar = lines.length === 0 ? undefined : lines[0].length > 0 ? lines[0][0] : lines.length > 1 ? '\n' : undefined
  if (firstChar !== 'i' && firstChar !== ' ' && firstChar !== '\t' && firstChar !== '/' && firstChar !== '\n' && firstChar !== '\'' && firstChar !== '"')
    return null

  const imports: ParsedImport[] = []
  // Comments must survive import organization (#1369 — they were silently
  // deleted before): lines before the first import stay above the block,
  // comments after the last import (e.g. a JSDoc for the following
  // declaration) belong to `rest`, and a comment between imports belongs to
  // the import under it and travels with it - emitted after the whole block,
  // it no longer described anything, and left there it was then read as a
  // trailing comment, which moved it again on the next run.
  const preamble: string[] = []
  // Comments whose import did not survive the organization, emitted after the
  // block so that nothing is lost
  const interleaved: string[] = []
  let idx = 0
  let lastEnd = 0 // just past the last consumed import statement
  let pendingStart = -1 // first comment line seen after the last import
  let sawImport = false

  while (idx < lines.length) {
    const line = lines[idx]
    if (RE_BLANK_LINE.test(line)) {
      idx++
      continue
    }
    if (!sawImport && RE_DIRECTIVE_PROLOGUE.test(line)) {
      preamble.push(line)
      idx++
      lastEnd = idx
      continue
    }
    if (RE_LINE_COMMENT.test(line) || RE_BLOCK_COMMENT.test(line)) {
      const start = idx
      if (RE_BLOCK_COMMENT.test(line)) {
        // consume the whole /* ... */ block (may span lines)
        while (idx < lines.length && !lines[idx].includes('*/'))
          idx++
        idx++
      }
      else {
        idx++
      }
      if (!sawImport) {
        for (let k = start; k < idx && k < lines.length; k++)
          preamble.push(lines[k])
        lastEnd = idx
      }
      else if (pendingStart < 0) {
        pendingStart = start
      }
      continue
    }
    if (!RE_IMPORT_STMT.test(line))
      break
    // Multi-line import statements: join lines until the module source string
    // appears. Previously the opening `import {` line was consumed and the
    // remaining specifier lines left behind as broken syntax (#1369).
    let stmt = line.trim()
    let stmtEnd = idx + 1
    while (!RE_IMPORT_COMPLETE.test(stmt) && stmtEnd < lines.length && stmtEnd - idx < 50) {
      stmt += ` ${lines[stmtEnd].trim()}`
      stmtEnd++
    }
    if (!RE_IMPORT_COMPLETE.test(stmt))
      return null
    const parsed = parseImportStatement(stmt)
    if (!parsed)
      return null
    // Comments buffered since the previous import belong to this one
    if (pendingStart >= 0) {
      const own: string[] = []
      for (let k = pendingStart; k < idx; k++) {
        if (!RE_BLANK_LINE.test(lines[k]))
          own.push(lines[k])
      }
      if (own.length > 0)
        parsed.comments = own
      pendingStart = -1
    }
    imports.push(parsed)
    idx = stmtEnd
    lastEnd = idx
    sawImport = true
  }
  if (imports.length === 0)
    return null

  // Trailing comments (no import after them) belong to the following code
  const restStart = pendingStart >= 0 ? pendingStart : lastEnd
  const restLines = lines.slice(restStart)
  // Leading blank lines dropped: what `rest.replace(/^\n+/, '')` did to the joined text
  let restFrom = 0
  while (restFrom < restLines.length && restLines[restFrom] === '')
    restFrom++
  const restClean = restFrom === 0 ? restLines : restLines.slice(restFrom)

  // Remove unused only for simple named (no alias). Keep defaults, namespaces, and all type specifiers.
  // Scan restLines in a single pass with early exit as soon as all pending identifiers are seen.
  const pendingNames = new Set<string>()
  for (const imp of imports) {
    if (imp.kind !== 'value')
      continue
    for (const s of imp.named) {
      if (!s.alias)
        pendingNames.add(s.name)
    }
  }
  const usedNames = new Set<string>()
  if (pendingNames.size > 0) {
    for (let li = 0; li < restLines.length && pendingNames.size > 0; li++) {
      const l = restLines[li]
      if (l.length === 0)
        continue
      for (const name of pendingNames) {
        if (hasIdentifierToken(l, name)) {
          usedNames.add(name)
          pendingNames.delete(name)
        }
      }
    }
  }
  for (const imp of imports) {
    if (imp.kind !== 'value')
      continue
    // keep default and namespace regardless
    imp.named = imp.named.filter(s => s.alias ? true : usedNames.has(s.name))
    // keep all type specifiers
  }

  // drop empty value type imports unless side-effect
  const nonEmpty = imports.filter((imp) => {
    if (imp.kind === 'side-effect')
      return true
    if (imp.kind === 'type')
      return Boolean(imp.defaultName || imp.namespaceName || imp.namedTypes.length > 0)
    return Boolean(imp.defaultName || imp.namespaceName || imp.named.length > 0 || imp.namedTypes.length > 0)
  })

  // An import that did not survive hands its comments to the next one that
  // did, which is what the comment described in the first place; anything
  // left over at the end is emitted after the block.
  const survives = new Set(nonEmpty)
  let carried: string[] = []
  for (const imp of imports) {
    const own = carried.length > 0 ? [...carried, ...(imp.comments ?? [])] : imp.comments
    if (!survives.has(imp)) {
      carried = own ?? []
      continue
    }
    if (own && own.length > 0)
      imp.comments = own
    carried = []
  }
  if (carried.length > 0)
    interleaved.push(...carried)

  // merge by source into one value and one type per module
  const bySource: Map<string, { values?: Map<string, ParsedImport>, type?: ParsedImport, standaloneTypes?: ParsedImport[], side?: ParsedImport[] }> = new Map()
  const keepComments = (into: ParsedImport, from: ParsedImport): void => {
    if (!from.comments)
      return
    into.comments = into.comments ? [...into.comments, ...from.comments] : [...from.comments]
  }
  for (const imp of nonEmpty) {
    const bucket = bySource.get(imp.source) || {}
    if (imp.kind === 'side-effect') {
      bucket.side = bucket.side || []
      bucket.side.push(imp)
    }
    else if (imp.kind === 'type') {
      // TypeScript requires default and namespace type bindings to remain
      // separate from named bindings and from aliases of the same export.
      if (imp.defaultName || imp.namespaceName) {
        bucket.standaloneTypes ??= []
        bucket.standaloneTypes.push(imp)
        bySource.set(imp.source, bucket)
        continue
      }
      if (!bucket.type)
        bucket.type = { kind: 'type', source: imp.source, named: [], namedTypes: [], original: '' }
      keepComments(bucket.type, imp)
      bucket.type.namedTypes = (bucket.type.namedTypes || []).concat(imp.namedTypes)
    }
    else {
      const hasValues = Boolean(imp.defaultName || imp.namespaceName || imp.named.length > 0)
      if (hasValues) {
        bucket.values ??= new Map()
        const key = JSON.stringify([imp.defaultName ?? '', imp.namespaceName ?? ''])
        let value = bucket.values.get(key)
        if (!value) {
          value = { kind: 'value', source: imp.source, defaultName: imp.defaultName, namespaceName: imp.namespaceName, named: [], namedTypes: [], original: '' }
          bucket.values.set(key, value)
        }
        keepComments(value, imp)
        value.named.push(...imp.named)
      }
      // if imp has namedTypes mixed in value, move them to type bucket
      if (imp.namedTypes.length > 0) {
        if (!bucket.type)
          bucket.type = { kind: 'type', source: imp.source, named: [], namedTypes: [], original: '' }
        if (!hasValues) keepComments(bucket.type, imp)
        bucket.type.namedTypes = bucket.type.namedTypes.concat(imp.namedTypes)
      }
    }
    bySource.set(imp.source, bucket)
  }

  // build output imports
  const entries: ParsedImport[] = []
  for (const [_sourcePath, bucket] of bySource) {
    if (bucket.standaloneTypes)
      entries.push(...bucket.standaloneTypes)
    if (bucket.side)
      entries.push(...bucket.side)
    if (bucket.values) {
      const defaults = [...bucket.values.values()].filter(value => value.defaultName && !value.namespaceName)
      const namespaces = [...bucket.values.values()].filter(value => value.namespaceName)
      const namedKey = JSON.stringify(['', ''])
      const named = bucket.values.get(namedKey)
      if (defaults.length === 1 && named) {
        defaults[0].named.push(...named.named)
        keepComments(defaults[0], named)
        bucket.values.delete(namedKey)
      }
      if (defaults.length === 1 && namespaces.length === 1 && defaults[0].named.length === 0 && !namespaces[0].defaultName) {
        namespaces[0].defaultName = defaults[0].defaultName
        keepComments(namespaces[0], defaults[0])
        bucket.values.delete(JSON.stringify([defaults[0].defaultName, '']))
      }
      for (const value of bucket.values.values()) {
        // Deduplicate merged value specifiers (matching type bucket behavior)
        const seenVal = new Set<string>()
        value.named = value.named.filter((s) => {
          const k = `${s.name}|${s.alias || ''}`
          if (seenVal.has(k))
            return false
          seenVal.add(k)
          return true
        })
        value.named.sort((a, b) => a.name.localeCompare(b.name))
        entries.push(value)
      }
    }
    if (bucket.type && bucket.type.namedTypes.length > 0) {
      // dedupe and sort
      const seen = new Set<string>()
      bucket.type.namedTypes = bucket.type.namedTypes
        .filter((s) => {
          const k = `${s.name}|${s.alias || ''}`
          if (seen.has(k))
            return false
          seen.add(k)
          return true
        })
      bucket.type.namedTypes.sort((a, b) => a.name.localeCompare(b.name))
      entries.push(bucket.type)
    }
  }

  // sort modules: types first, then side-effects, then values.
  // Within type and value kinds, sort externals before relatives. For values with same rank, sort by form (default, namespace, named), then by source.
  const rank = (p: string) => p.startsWith('.') ? 2 : (p.startsWith('node:') ? 0 : 1)
  const formRank = (imp: ParsedImport): number => {
    if (imp.kind !== 'value' && imp.kind !== 'type')
      return 99
    if (imp.defaultName)
      return 0
    if (imp.namespaceName)
      return 1
    return 2
  }
  entries.sort((a, b) => {
    if (a.kind !== b.kind) {
      if (a.kind === 'type')
        return -1
      if (b.kind === 'type')
        return 1
      if (a.kind === 'side-effect')
        return -1
      if (b.kind === 'side-effect')
        return 1
    }
    if (a.kind === 'type' && b.kind === 'type') {
      const ra = rank(a.source)
      const rb = rank(b.source)
      if (ra !== rb)
        return ra - rb
      const moduleOrder = a.source.localeCompare(b.source)
      if (moduleOrder) return moduleOrder
      const formOrder = formRank(a) - formRank(b)
      if (formOrder) return formOrder
      const left = a.defaultName ?? a.namespaceName ?? ''
      const right = b.defaultName ?? b.namespaceName ?? ''
      return left < right ? -1 : left > right ? 1 : 0
    }
    if (a.kind === 'value' && b.kind === 'value') {
      const ra = rank(a.source)
      const rb = rank(b.source)
      if (ra !== rb)
        return ra - rb
      const fa = formRank(a)
      const fb = formRank(b)
      if (fa !== fb)
        return fa - fb
      const moduleOrder = a.source.localeCompare(b.source)
      if (moduleOrder) return moduleOrder
      const left = a.defaultName ?? a.namespaceName ?? ''
      const right = b.defaultName ?? b.namespaceName ?? ''
      return left < right ? -1 : left > right ? 1 : 0
    }
    if (a.kind === 'side-effect' && b.kind === 'side-effect')
      return 0
    return a.source.localeCompare(b.source)
  })

  // If no imports remain after filtering, return the rest without import block.
  // Every line before the rest ended in a newline, so an empty rest still
  // leaves one behind.
  if (entries.length === 0) {
    if (preamble.length > 0 || interleaved.length > 0)
      return [...preamble, ...interleaved, ...(restClean.length > 0 ? restClean : [''])]
    return restClean
  }

  const out = [...preamble]
  for (const imp of entries) {
    if (imp.comments)
      out.push(...imp.comments)
    const rendered = renderImport(imp)
    if (rendered.includes('\n'))
      out.push(...rendered.split('\n'))
    else
      out.push(rendered)
  }
  // The blank line goes before the comments left over, not after them: on a
  // second run they read as comments belonging to the code below, which is
  // the same text only when the blank line is already above them.
  if (interleaved.length > 0) {
    out.push('')
    out.push(...interleaved)
  }
  // A blank line between the imports and the code, or the final newline
  out.push('')
  out.push(...restClean)
  return out
}

function renderImport(imp: ParsedImport): string {
  if (imp.kind === 'side-effect')
    return `import '${imp.source}'`
  if (imp.kind === 'type') {
    if (imp.defaultName)
      return `import type ${imp.defaultName} from '${imp.source}'`
    if (imp.namespaceName)
      return `import type * as ${imp.namespaceName} from '${imp.source}'`
    const named = imp.namedTypes.map(s => s.alias ? `${s.name} as ${s.alias}` : s.name).join(', ')
    return `import type { ${named} } from '${imp.source}'`
  }
  const parts: string[] = []
  if (imp.defaultName)
    parts.push(imp.defaultName)
  if (imp.namespaceName)
    parts.push(`* as ${imp.namespaceName}`)
  if (imp.named.length > 0) {
    const named = imp.named.map(s => s.alias ? `${s.name} as ${s.alias}` : s.name).join(', ')
    parts.push(`{ ${named} }`)
  }
  const left = parts.join(', ')
  return `import ${left} from '${imp.source}'`
}

function parseImportStatement(stmt: string): ParsedImport | undefined {
  // side-effect: import 'module' (anchored so import attributes `with { ... }` or trailing statements bail safely)
  let m = stmt.match(/^\s*import\s+['"]([^'"]+)['"]\s*;?$/)
  if (m) {
    return { kind: 'side-effect', source: m[1], named: [], namedTypes: [], original: stmt }
  }
  m = stmt.match(/^\s*import\s+type\s+([\w$]+)\s+from\s+['"]([^'"]+)['"]\s*;?$/)
  if (m)
    return { kind: 'type', source: m[2], defaultName: m[1], named: [], namedTypes: [], original: stmt }
  m = stmt.match(/^\s*import\s+type\s*\*\s*as\s+([\w$]+)\s+from\s+['"]([^'"]+)['"]\s*;?$/)
  if (m)
    return { kind: 'type', source: m[2], namespaceName: m[1], named: [], namedTypes: [], original: stmt }
  // type-only: import type { A, B as C } from 'x'
  m = stmt.match(/^\s*import\s+type\s*\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]\s*;?$/)
  if (m) {
    const spec = m[1]
    const source = m[2]
    const namedTypes: Array<{ name: string, alias?: string }> = []
    for (const s of spec.split(',').map(x => x.trim()).filter(Boolean)) {
      const mm = s.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/)
      if (!mm)
        return undefined
      namedTypes.push({ name: mm[1], alias: mm[2] })
    }
    return { kind: 'type', source, named: [], namedTypes, original: stmt }
  }
  // value import: default/namespace/named (with possible "type" in named)
  // Use non-backtracking parsing: locate the leading "import" and trailing "from 'src'" and slice
  const importLead = stmt.match(/^\s*import\s+/)
  const fromMatchRe = new RegExp('\\sfrom\\s+[\'"]([^\'"]+)[\'"]\\s*' + ';' + '?$')
  const fromMatch = stmt.match(fromMatchRe)
  if (!importLead || !fromMatch)
    return undefined
  const source = fromMatch[1]
  let left = stmt.slice(importLead[0].length, fromMatch.index).trim()
  let defaultName: string | undefined
  let namespaceName: string | undefined
  const named: Array<{ name: string, alias?: string }> = []
  const namedTypes: Array<{ name: string, alias?: string }> = []

  // extract named group if any
  const namedMatch = left.match(/\{([^}]*)\}/)
  if (namedMatch) {
    const inner = namedMatch[1]
    const items = inner.split(',').map(s => s.trim()).filter(Boolean)
    for (const it of items) {
      const isType = /^type\s+/.test(it) && !/^type\s+as\s+[\w$]+$/.test(it)
      const t = isType ? it.replace(/^type\s+/, '') : it
      const mm = t.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/)
      if (!mm)
        return undefined
      const entry = { name: mm[1], alias: mm[2] }
      if (isType)
        namedTypes.push(entry)
      else named.push(entry)
    }
    // remove named portion from left
    left = left.replace(/\{[\s\S]*?\}/, '').trim()
  }

  // process remaining: possible default and/or namespace
  if (left.length > 0) {
    const parts = left.split(',').map(s => s.trim()).filter(Boolean)
    for (const p of parts) {
      if (p.startsWith('* as '))
        namespaceName = p.slice(5).trim()
      else if (/^[\w$]+$/.test(p))
        defaultName = p
      else
        return undefined
    }
  }
  return { kind: 'value', source, defaultName, namespaceName, named, namedTypes, original: stmt }
}

// Sort known JSON files according to curated orders
function trySortKnownJson(input: string, filePath: string, cfg?: PickierConfig): string | null {
  if (RE_PACKAGE_JSON.test(filePath))
    return sortPackageJsonContent(input)
  if (RE_TSCONFIG_JSON.test(filePath))
    return sortTsconfigContent(input)
  // Pretty-print generic .json files (skip .jsonc which may contain comments)
  if (filePath.toLowerCase().endsWith('.json')) {
    const data = parseJsonSafe(input)
    if (data !== null) {
      const space = cfg?.format?.indentStyle === 'tabs' ? '\t' : (cfg?.format?.indent ?? 2)
      return JSON.stringify(data, null, space)
    }
  }
  return null
}

function parseJsonSafe(text: string): any | null {
  try {
    return JSON.parse(text)
  }
  catch {
    return null
  }
}

function sortObjectKeys(obj: Record<string, any>, order: string[], extraAscPatterns: RegExp[] = []): Record<string, any> {
  const out: Record<string, any> = {}
  // place ordered keys first
  for (const k of order) {
    if (Object.prototype.hasOwnProperty.call(obj, k))
      out[k] = obj[k]
  }
  // then keys matching extra patterns in asc
  for (const rx of extraAscPatterns) {
    const keys = Object.keys(obj).filter(k => rx.test(k) && !(k in out)).sort()
    for (const k of keys)
      out[k] = obj[k]
  }
  // finally remaining keys asc
  const remaining = Object.keys(obj).filter(k => !(k in out)).sort()
  for (const k of remaining)
    out[k] = obj[k]
  return out
}

function sortDepsAsc(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {}
  for (const k of Object.keys(obj).sort())
    out[k] = obj[k]
  return out
}

function sortPackageJsonContent(text: string): string {
  const data = parseJsonSafe(text)
  if (!data || typeof data !== 'object')
    return text
  const topOrder = [
    'publisher',
    'name',
    'displayName',
    'type',
    'version',
    'private',
    'packageManager',
    'description',
    'author',
    'contributors',
    'license',
    'funding',
    'homepage',
    'repository',
    'bugs',
    'keywords',
    'categories',
    'sideEffects',
    'imports',
    'exports',
    'main',
    'module',
    'unpkg',
    'jsdelivr',
    'types',
    'typesVersions',
    'bin',
    'icon',
    'files',
    'engines',
    'activationEvents',
    'contributes',
    'scripts',
    'peerDependencies',
    'peerDependenciesMeta',
    'dependencies',
    'optionalDependencies',
    'devDependencies',
    'pnpm',
    'overrides',
    'resolutions',
    'husky',
    'simple-git-hooks',
    'lint-staged',
    'eslintConfig',
  ]
  const sortedTop = sortObjectKeys(data, topOrder)
  // sort files array asc
  if (Array.isArray(sortedTop.files)) {
    const allStrings = sortedTop.files.every((v: any) => typeof v === 'string')
    if (allStrings)
      sortedTop.files = [...sortedTop.files].sort()
  }
  // sort deps blocks A-Z (skip array fields like bundledDependencies, sorting string arrays in place)
  for (const k of Object.keys(sortedTop)) {
    if (/^(?:dev|peer|optional|bundled)?[Dd]ependencies(?:Meta)?$/.test(k) || /^(?:resolutions|overrides|pnpm\.overrides)$/.test(k)) {
      const val = sortedTop[k]
      if (Array.isArray(val)) {
        if (val.every((v: any) => typeof v === 'string'))
          sortedTop[k] = [...val].sort()
      }
      else if (val && typeof val === 'object') {
        sortedTop[k] = sortDepsAsc(val)
      }
    }
  }
  // pnpm.overrides nested
  if (sortedTop.pnpm && typeof sortedTop.pnpm === 'object' && sortedTop.pnpm.overrides && typeof sortedTop.pnpm.overrides === 'object')
    sortedTop.pnpm.overrides = sortDepsAsc(sortedTop.pnpm.overrides)
  // Export conditions are evaluated in insertion order. Sorting them changes
  // runtime resolution, including nested conditions and fallback arrays.
  // git hooks order inside known containers
  const hookOrder = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'pre-rebase', 'post-rewrite', 'post-checkout', 'post-merge', 'pre-push', 'pre-auto-gc']
  for (const hk of ['gitHooks', 'husky', 'simple-git-hooks']) {
    if (sortedTop[hk] && typeof sortedTop[hk] === 'object')
      sortedTop[hk] = sortObjectKeys(sortedTop[hk], hookOrder)
  }
  return JSON.stringify(sortedTop, null, 2)
}

function sortTsconfigContent(text: string): string {
  const data = parseJsonSafe(text)
  if (!data || typeof data !== 'object')
    return text
  const topOrder = ['extends', 'compilerOptions', 'references', 'files', 'include', 'exclude']
  const outTop = sortObjectKeys(data, topOrder)
  if (outTop.compilerOptions && typeof outTop.compilerOptions === 'object') {
    const compilerOrder = [
      'incremental',
      'composite',
      'tsBuildInfoFile',
      'disableSourceOfProjectReferenceRedirect',
      'disableSolutionSearching',
      'disableReferencedProjectLoad',
      'target',
      'jsx',
      'jsxFactory',
      'jsxFragmentFactory',
      'jsxImportSource',
      'lib',
      'moduleDetection',
      'noLib',
      'reactNamespace',
      'useDefineForClassFields',
      'emitDecoratorMetadata',
      'experimentalDecorators',
      'libReplacement',
      'baseUrl',
      'rootDir',
      'rootDirs',
      'customConditions',
      'module',
      'moduleResolution',
      'moduleSuffixes',
      'noResolve',
      'paths',
      'resolveJsonModule',
      'resolvePackageJsonExports',
      'resolvePackageJsonImports',
      'typeRoots',
      'types',
      'allowArbitraryExtensions',
      'allowImportingTsExtensions',
      'allowUmdGlobalAccess',
      'allowJs',
      'checkJs',
      'maxNodeModuleJsDepth',
      'strict',
      'strictBindCallApply',
      'strictFunctionTypes',
      'strictNullChecks',
      'strictPropertyInitialization',
      'allowUnreachableCode',
      'allowUnusedLabels',
      'alwaysStrict',
      'exactOptionalPropertyTypes',
      'noFallthroughCasesInSwitch',
      'noImplicitAny',
      'noImplicitOverride',
      'noImplicitReturns',
      'noImplicitThis',
      'noPropertyAccessFromIndexSignature',
      'noUncheckedIndexedAccess',
      'noUnusedLocals',
      'noUnusedParameters',
      'useUnknownInCatchVariables',
      'declaration',
      'declarationDir',
      'declarationMap',
      'downlevelIteration',
      'emitBOM',
      'emitDeclarationOnly',
      'importHelpers',
      'importsNotUsedAsValues',
      'inlineSourceMap',
      'inlineSources',
      'mapRoot',
      'newLine',
      'noEmit',
      'noEmitHelpers',
      'noEmitOnError',
      'outDir',
      'outFile',
      'preserveConstEnums',
      'preserveValueImports',
      'removeComments',
      'sourceMap',
      'sourceRoot',
      'stripInternal',
      'allowSyntheticDefaultImports',
      'esModuleInterop',
      'forceConsistentCasingInFileNames',
      'isolatedDeclarations',
      'isolatedModules',
      'preserveSymlinks',
      'verbatimModuleSyntax',
      'erasableSyntaxOnly',
      'skipDefaultLibCheck',
      'skipLibCheck',
    ]
    outTop.compilerOptions = sortObjectKeys(outTop.compilerOptions, compilerOrder)
  }
  return JSON.stringify(outTop, null, 2)
}
