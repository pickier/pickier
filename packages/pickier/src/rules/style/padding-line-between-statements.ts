import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource, maskNonCode } from '../../lexer'

export interface PaddingLineBetweenStatementsOptions {
  /**
   * Require a blank line before multi-line control-flow / declaration blocks
   * (`if`, `for`, `while`, `switch`, `try`, `do`, `function`, `class`, multi-line `route.*`).
   * @default true
   */
  blankLineBeforeBlock?: boolean
  /**
   * Require a blank line after multi-line control-flow / declaration blocks.
   * @default true
   */
  blankLineAfterBlock?: boolean
  /**
   * Require a blank line after an early-exit guard (`if (...) return/throw/continue/break`)
   * before a non-guard statement.
   * @default true
   */
  blankLineAfterGuard?: boolean
  /**
   * Require a blank line after the top-level `import` block before the first statement.
   * @default true
   */
  blankLineAfterImports?: boolean
  /**
   * Require a blank line before `return` statements after non-trivial preceding statements.
   * @default false
   */
  blankLineBeforeReturn?: boolean
  /**
   * Keep an early-exit guard `if` attached to the declaration immediately above it
   * when the guard checks the variable just declared (e.g. `const user = ...` + `if (!user) return ...`).
   * @default true
   */
  keepGuardWithDeclaration?: boolean
  /**
   * Require blank lines around multi-line `route.<method>(...)` / `route.group(...)` blocks.
   * @default true
   */
  blankLineBetweenRouteBlocks?: boolean
}

const RULE_ID = 'style/padding-line-between-statements'

const EARLY_EXIT_STMT_RE = /^(?:return\b|throw\b|continue\b|break\b)/
const CHAIN_CONTINUATION_RE = /^(?:else\b|catch\b|finally\b)/
const DECL_IDENT_RE = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/
const DESTRUCTURED_DECL_RE = /^(?:export\s+)?(?:const|let|var)\s+[{\[]\s*([^}\]]+)[}\]]/
const ROUTE_CALL_RE = /^(?:await\s+)?route\.(?:get|post|put|patch|delete|options|any|match|fallback|group|domain|controller|version)\s*\(/
const SWITCH_CASE_RE = /^(?:case\b[\s\S]*:|default\s*:)/
const BREAK_OR_CONTINUE_RE = /^(?:break|continue)\b/
const IMPORT_LINE_RE = /^import\b/

type BlockKind = 'statement-block' | 'function-body' | 'switch' | 'object-or-type'
type HeaderKind = 'if' | 'else' | 'for' | 'while' | 'do' | 'switch' | 'try' | 'catch' | 'finally' | 'function' | 'class' | 'route' | 'other'

interface BlockFrame {
  kind: BlockKind
  headerKind: HeaderKind
  openLine: number
  /** Enclosing paren depth when this block opened (statements inside sit at this depth). */
  baseParenDepth: number
  /** Enclosing bracket depth when this block opened (statements inside sit at this depth). */
  baseBracketDepth: number
  /** Whether a single-statement route call owns this brace (e.g. `route.get('/x', async () => {`) */
  ownsRouteCall: boolean
}

interface PendingBoundary {
  /** 0-based line index where a blank line should be inserted before */
  insertBeforeLine: number
  /** 1-based line number for diagnostic reporting */
  reportLine: number
  message: string
  help: string
}

function resolveOptions(raw: unknown): Required<PaddingLineBetweenStatementsOptions> {
  const opts = (raw && typeof raw === 'object' ? raw : {}) as PaddingLineBetweenStatementsOptions
  return {
    blankLineBeforeBlock: opts.blankLineBeforeBlock !== false,
    blankLineAfterBlock: opts.blankLineAfterBlock !== false,
    blankLineAfterGuard: opts.blankLineAfterGuard !== false,
    blankLineAfterImports: opts.blankLineAfterImports !== false,
    blankLineBeforeReturn: opts.blankLineBeforeReturn === true,
    keepGuardWithDeclaration: opts.keepGuardWithDeclaration !== false,
    blankLineBetweenRouteBlocks: opts.blankLineBetweenRouteBlocks !== false,
  }
}

interface LineLexInfo {
  /** Pure structural code per line (strings/templates/regexes blanked, ALL line & multi-line block comments removed). */
  codeLines: string[]
  /** 0-based lines that begin inside a multi-line template literal or multi-line string. */
  protectedLines: Set<number>
  /** 0-based lines that are non-empty raw lines containing ONLY comments (including multi-line `/** ... *\/` delimiters). */
  commentOnlyLines: Set<number>
}

/**
 * Strip all comment regions (including their opening `//`, `/*`, and closing `*\/` delimiters)
 * across the full source while preserving newlines, and classify protected template/string
 * continuation lines and comment-only lines accurately.
 */
function analyzeLinesLexically(content: string, rawLines: string[]): LineLexInfo {
  const masked = maskNonCode(content)
  const lexed = lexSource(content)

  const lineStarts: number[] = [0]
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10)
      lineStarts.push(i + 1)
  }

  const offsetToLine = (offset: number): number => {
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
        return mid
    }
    return lineStarts.length - 1
  }

  // Blank out comment delimiters (`//`, `/*`, `*/`) in addition to masked comment interiors
  // so multi-line JSDoc headers/footers leave zero residual tokens in `codeLines`.
  const chars = Array.from(masked)
  const protectedLines = new Set<number>()

  for (const region of lexed.regions) {
    if (region.kind === 'comment') {
      const openStart = Math.max(0, region.start - 2)
      const isBlock = content[openStart] === '/' && content[openStart + 1] === '*'
      const closeEnd = isBlock && content.slice(region.end, region.end + 2) === '*/'
        ? region.end + 2
        : region.end
      for (let pos = openStart; pos < closeEnd && pos < chars.length; pos++) {
        if (chars[pos] !== '\n' && chars[pos] !== '\r')
          chars[pos] = ' '
      }
      continue
    }

    if (region.kind === 'template' || region.kind === 'string') {
      const startLine = offsetToLine(region.start)
      const endLine = offsetToLine(Math.max(region.start, region.end - 1))
      for (let ln = startLine + 1; ln <= endLine; ln++)
        protectedLines.add(ln)
    }
  }

  const codeOnly = chars.join('')
  const codeLines = codeOnly.split(/\r?\n/).map(l => l.trim())

  const commentOnlyLines = new Set<number>()
  for (let i = 0; i < rawLines.length; i++) {
    if (protectedLines.has(i))
      continue
    if (codeLines[i]!.length === 0 && rawLines[i]!.trim().length > 0)
      commentOnlyLines.add(i)
  }

  return { codeLines, protectedLines, commentOnlyLines }
}

function classifyControlHeaderStart(codeLine: string): HeaderKind | null {
  const trimmed = codeLine.trim()
  if (/^switch\s*\(/.test(trimmed)) return 'switch'
  if (/^if\s*\(/.test(trimmed)) return 'if'
  if (/^else\s+if\s*\(/.test(trimmed)) return 'else'
  if (/^for\s*(?:await\s*)?\(/.test(trimmed)) return 'for'
  if (/^while\s*\(/.test(trimmed)) return 'while'
  return null
}

function classifyOpeningBrace(codeLine: string, pendingControlHeader: HeaderKind | null): { kind: BlockKind, headerKind: HeaderKind, ownsRouteCall: boolean } {
  const trimmed = codeLine.trim()

  if (/^switch\s*\(/.test(trimmed))
    return { kind: 'switch', headerKind: 'switch', ownsRouteCall: false }
  if (/^if\s*\(/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'if', ownsRouteCall: false }
  if (/^else\s+if\s*\(/.test(trimmed) || /^else\b/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'else', ownsRouteCall: false }
  if (/^for\s*(?:await\s*)?\(/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'for', ownsRouteCall: false }
  if (/^while\s*\(/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'while', ownsRouteCall: false }
  if (/^do\b/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'do', ownsRouteCall: false }
  if (/^try\b/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'try', ownsRouteCall: false }
  if (/^catch\b/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'catch', ownsRouteCall: false }
  if (/^finally\b/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'finally', ownsRouteCall: false }
  if (/^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:async\s+)?function\b/.test(trimmed))
    return { kind: 'function-body', headerKind: 'function', ownsRouteCall: false }
  if (/^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:abstract\s+)?class\b/.test(trimmed))
    return { kind: 'statement-block', headerKind: 'class', ownsRouteCall: false }
  if (ROUTE_CALL_RE.test(trimmed) && (trimmed.includes('=>') || /\bfunction\b/.test(trimmed)))
    return { kind: 'function-body', headerKind: 'route', ownsRouteCall: true }
  if (/=>\s*\{$/.test(trimmed))
    return { kind: 'function-body', headerKind: 'other', ownsRouteCall: false }
  // Closing a multi-line control header (`if (\n  a\n  && b\n) {`)
  if (pendingControlHeader && /\)\s*\{$/.test(trimmed)) {
    return {
      kind: pendingControlHeader === 'switch' ? 'switch' : 'statement-block',
      headerKind: pendingControlHeader,
      ownsRouteCall: false,
    }
  }
  // Multi-line function / method / arrow signature ending on this line: `) {` or `): Foo {` or `) => {`
  if (/^\)\s*(?::[^{=]+)?(?:=>\s*)?\{$/.test(trimmed))
    return { kind: 'function-body', headerKind: 'other', ownsRouteCall: false }
  // Object / class method syntax inside a class/object body: `async handle(req) {`
  if (/^(?:(?:public|private|protected|static|readonly|override|async|get|set)\s+)*[A-Za-z_$#][\w$]*\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::[^{=]+)?\{$/.test(trimmed))
    return { kind: 'function-body', headerKind: 'other', ownsRouteCall: false }

  return { kind: 'object-or-type', headerKind: 'other', ownsRouteCall: false }
}

/**
 * Whether a line starts a multi-line control-flow or declaration block.
 */
function classifyMultiLineBlockStart(
  codeLine: string,
  opensNetBrace: boolean,
  opensMultiLineControlHeader: boolean,
  opts: Required<PaddingLineBetweenStatementsOptions>,
): HeaderKind | null {
  if (opensMultiLineControlHeader) {
    const header = classifyControlHeaderStart(codeLine)
    if (header && header !== 'else')
      return header
    return null
  }
  if (!opensNetBrace)
    return null
  const info = classifyOpeningBrace(codeLine, null)
  if (info.kind === 'object-or-type')
    return null
  if (info.headerKind === 'route')
    return opts.blankLineBetweenRouteBlocks ? 'route' : null
  if (
    info.headerKind === 'if'
    || info.headerKind === 'for'
    || info.headerKind === 'while'
    || info.headerKind === 'do'
    || info.headerKind === 'switch'
    || info.headerKind === 'try'
    || info.headerKind === 'function'
    || info.headerKind === 'class'
  ) {
    return info.headerKind
  }
  return null
}

/**
 * Extract the variable identifier(s) declared by a `const`/`let`/`var` line.
 */
function extractDeclaredIdentifiers(rawLine: string): string[] {
  const trimmed = rawLine.trim()
  const simple = DECL_IDENT_RE.exec(trimmed)
  if (simple)
    return [simple[1]!]
  const destructured = DESTRUCTURED_DECL_RE.exec(trimmed)
  if (destructured) {
    return destructured[1]!
      .split(',')
      .map(part => part.replace(/=.*$/, '').replace(/^.*:/, '').replace(/^\.\.\./, '').trim())
      .filter(id => /^[A-Za-z_$][\w$]*$/.test(id))
  }
  return []
}

/**
 * Extract the parenthesized condition text from an `if (...)` header (supporting up to 3 lines).
 */
function extractIfCondition(rawLines: string[], startLine: number): string | null {
  const joined = rawLines.slice(startLine, Math.min(rawLines.length, startLine + 4)).join(' ')
  const idx = joined.indexOf('if')
  if (idx === -1)
    return null
  const open = joined.indexOf('(', idx + 2)
  if (open === -1)
    return null
  let depth = 0
  for (let i = open; i < joined.length; i++) {
    const ch = joined[i]
    if (ch === '(')
      depth++
    else if (ch === ')') {
      depth--
      if (depth === 0)
        return joined.slice(open + 1, i)
    }
  }
  return null
}

/**
 * Check whether an `if (...) { ... }` block starting at `startLine` is a short
 * early-exit guard (e.g. `if (!user) {\n  return ...\n}` or `if (!key) {\n  throw new Error(\n    ...\n  )\n}`)
 * with no `else` branch.
 */
function isShortEarlyExitIfBlock(codeLines: string[], startLine: number): boolean {
  let depth = 0
  let started = false
  let firstBodyStmtIsExit = false
  let seenFirstBodyLine = false
  let topLevelBodyLines = 0
  let parenDepth = 0
  const maxEnd = Math.min(codeLines.length - 1, startLine + 8)

  for (let i = startLine; i <= maxEnd; i++) {
    const line = codeLines[i]!
    const prevDepth = depth
    const prevParen = parenDepth
    for (const ch of line) {
      if (ch === '{') {
        depth++
        started = true
      }
      else if (ch === '}') {
        depth--
      }
      else if (ch === '(') {
        parenDepth++
      }
      else if (ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1)
      }
    }
    if (started && prevDepth === 1 && depth >= 1 && line.length > 0 && !/^\}/.test(line)) {
      if (!seenFirstBodyLine) {
        seenFirstBodyLine = true
        firstBodyStmtIsExit = EARLY_EXIT_STMT_RE.test(line)
      }
      if (prevParen === 0)
        topLevelBodyLines++
    }
    if (started && depth <= 0) {
      // Find next non-empty code line after closing brace to check for `else`
      let nextIdx = i + 1
      while (nextIdx < codeLines.length && codeLines[nextIdx]!.length === 0) nextIdx++
      const next = codeLines[nextIdx] ?? ''
      if (/^else\b/.test(next))
        return false
      return firstBodyStmtIsExit && topLevelBodyLines <= 2
    }
  }
  return false
}

/**
 * Check whether a line is a single-line early-exit `if (...) return/throw/continue/break ...`.
 */
function isSingleLineGuardIf(codeLine: string): boolean {
  if (!/^if\s*\(/.test(codeLine))
    return false
  const open = codeLine.indexOf('(')
  if (open === -1)
    return false
  let depth = 0
  let close = -1
  for (let i = open; i < codeLine.length; i++) {
    const ch = codeLine[i]
    if (ch === '(')
      depth++
    else if (ch === ')') {
      depth--
      if (depth === 0) {
        close = i
        break
      }
    }
  }
  if (close === -1)
    return false
  const rest = codeLine.slice(close + 1).trim()
  if (!rest || rest.startsWith('{'))
    return false
  return EARLY_EXIT_STMT_RE.test(rest)
}

/**
 * Check whether a line is a braceless `if (...)` header whose body is on the next line.
 */
function isBracelessIfHeader(codeLine: string): boolean {
  if (!/^if\s*\(/.test(codeLine))
    return false
  const open = codeLine.indexOf('(')
  if (open === -1)
    return false
  let depth = 0
  let close = -1
  for (let i = open; i < codeLine.length; i++) {
    const ch = codeLine[i]
    if (ch === '(')
      depth++
    else if (ch === ')') {
      depth--
      if (depth === 0) {
        close = i
        break
      }
    }
  }
  if (close === -1)
    return false
  const rest = codeLine.slice(close + 1).trim()
  return rest.length === 0
}

function conditionMentionsAny(condition: string, idents: string[]): boolean {
  for (const id of idents) {
    const re = new RegExp(`\\b${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
    if (re.test(condition))
      return true
  }
  return false
}

interface ScopeTracker {
  /** Line index of the previous non-blank, non-comment statement end at this block level */
  prevStmtEndLine: number
  /** Kind of the previous statement at this block level */
  prevStmtKind: 'none' | 'normal' | 'import' | 'closed-block' | 'closed-do' | 'guard' | 'case-label'
  /** Identifiers declared by the previous statement (for guard-with-declaration pairing) */
  prevDeclIdents: string[]
  /** Number of statements seen in this block so far */
  stmtCount: number
}

function emptyScope(): ScopeTracker {
  return {
    prevStmtEndLine: -1,
    prevStmtKind: 'none',
    prevDeclIdents: [],
    stmtCount: 0,
  }
}

function analyzePaddingBoundaries(content: string, rawOptions?: unknown): PendingBoundary[] {
  const opts = resolveOptions(rawOptions)
  const rawLines = content.split(/\r?\n/)
  if (rawLines.length < 2)
    return []

  const { codeLines, protectedLines, commentOnlyLines } = analyzeLinesLexically(content, rawLines)

  const boundaries: PendingBoundary[] = []
  const seenInsertLines = new Set<number>()

  const blockStack: BlockFrame[] = []
  const scopeStack: ScopeTracker[] = [emptyScope()]

  let parenDepth = 0
  let bracketDepth = 0
  /** Pending braceless `if (...)` whose next line is the guarded statement */
  let pendingBracelessIfDepth: number | null = null
  let pendingBracelessIfIndent = -1
  /** Pending multi-line control header (`if (\n  a && b\n) {`) */
  let pendingControlHeader: HeaderKind | null = null
  let pendingControlHeaderDepth = -1
  /** Multi-line `import {\n  a,\n} from '...'` in progress */
  let inMultiLineImport = false

  const addBoundary = (insertBeforeLine: number, reportLine: number, message: string, help: string) => {
    if (insertBeforeLine <= 0 || insertBeforeLine >= rawLines.length)
      return
    if (seenInsertLines.has(insertBeforeLine))
      return
    // Never insert if there is already a blank line immediately before `insertBeforeLine`
    if (rawLines[insertBeforeLine - 1]!.trim() === '')
      return
    seenInsertLines.add(insertBeforeLine)
    boundaries.push({ insertBeforeLine, reportLine, message, help })
  }

  /**
   * Walk backward from `codeLineIdx` over any contiguous comment lines (including
   * multi-line JSDoc `/** ... *\/` blocks!) attached to it so blank lines are inserted
   * BEFORE the comment block rather than splitting a comment from the statement it describes.
   */
  const findInsertLineBefore = (codeLineIdx: number, prevStmtEndLine: number): number => {
    let target = codeLineIdx
    for (let k = codeLineIdx - 1; k > prevStmtEndLine; k--) {
      if (rawLines[k]!.trim() === '')
        break
      if (commentOnlyLines.has(k)) {
        target = k
      }
      else {
        break
      }
    }
    return target
  }

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i]!
    const codeLine = codeLines[i]!
    const trimmed = rawLine.trim()

    if (protectedLines.has(i)) {
      // Still update brace/paren/bracket depth from masked code (in case a template `${}` closed on this line)
      for (const ch of codeLine) {
        if (ch === '(') parenDepth++
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
        else if (ch === '[') bracketDepth++
        else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1)
        else if (ch === '{') {
          blockStack.push({ kind: 'object-or-type', headerKind: 'other', openLine: i, baseParenDepth: parenDepth, baseBracketDepth: bracketDepth, ownsRouteCall: false })
          scopeStack.push(emptyScope())
        }
        else if (ch === '}') {
          if (blockStack.length > 0) blockStack.pop()
          if (scopeStack.length > 1) scopeStack.pop()
        }
      }
      continue
    }

    if (trimmed === '' || commentOnlyLines.has(i))
      continue

    const preParenDepth = parenDepth
    const preBracketDepth = bracketDepth
    const currentFrame = blockStack[blockStack.length - 1]
    const inStatementScope = !currentFrame || currentFrame.kind !== 'object-or-type'
    const scope = scopeStack[scopeStack.length - 1]!

    // Track multi-line `import { ... } from '...'` at top level so we never treat its body as code statements
    if (inMultiLineImport) {
      for (const ch of codeLine) {
        if (ch === '{') {
          blockStack.push({ kind: 'object-or-type', headerKind: 'other', openLine: i, baseParenDepth: parenDepth, baseBracketDepth: bracketDepth, ownsRouteCall: false })
          scopeStack.push(emptyScope())
        }
        else if (ch === '}') {
          if (blockStack.length > 0) blockStack.pop()
          if (scopeStack.length > 1) scopeStack.pop()
        }
      }
      if (/\bfrom\s+['"`]/.test(codeLine) || (blockStack.length === 0 && codeLine.includes('}'))) {
        inMultiLineImport = false
        scopeStack[0]!.prevStmtEndLine = i
        scopeStack[0]!.prevStmtKind = 'import'
        scopeStack[0]!.prevDeclIdents = []
        scopeStack[0]!.stmtCount++
      }
      continue
    }

    // Count net brace / paren / bracket deltas on this line
    let lineBraceDelta = 0
    let leadingCloses = 0
    let seenNonClose = false
    for (const ch of codeLine) {
      if (!seenNonClose && ch === '}') {
        leadingCloses++
      }
      else {
        seenNonClose = true
      }
      if (ch === '{') lineBraceDelta++
      else if (ch === '}') lineBraceDelta--
      else if (ch === '(') parenDepth++
      else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
      else if (ch === '[') bracketDepth++
      else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1)
    }

    // Pop any leading closing braces BEFORE classifying a statement starting on this line
    let closedFrame: BlockFrame | undefined
    for (let c = 0; c < leadingCloses; c++) {
      if (blockStack.length > 0) {
        closedFrame = blockStack.pop()
        if (scopeStack.length > 1)
          scopeStack.pop()
      }
    }

    const postCloseFrame = blockStack[blockStack.length - 1]
    const postCloseScope = scopeStack[scopeStack.length - 1]!
    const postCloseInStatementScope = !postCloseFrame || postCloseFrame.kind !== 'object-or-type'
    const baseParen = postCloseFrame ? postCloseFrame.baseParenDepth : 0
    const baseBracket = postCloseFrame ? postCloseFrame.baseBracketDepth : 0

    // Case A: Pure closing line (e.g. `}`, `})`, `}).middleware('auth')`, `};`)
    if (leadingCloses > 0 && /^\}+(?:\s*[)\].,;].*)?$/.test(codeLine)) {
      pendingBracelessIfDepth = null
      // Closing a callback/object inside a multi-line `if (...)` header (`if (xs.some(x => {\n...\n}))\n  throw ...`)
      if (pendingControlHeader === 'if' && blockStack.length === pendingControlHeaderDepth && parenDepth === baseParen && !codeLine.includes('{')) {
        pendingControlHeader = null
        pendingBracelessIfDepth = blockStack.length
        pendingBracelessIfIndent = rawLine.length - rawLine.trimStart().length
        continue
      }
      if (closedFrame && postCloseInStatementScope && closedFrame.openLine < i) {
        const isClosedStmtBlock = closedFrame.kind !== 'object-or-type' && (
          closedFrame.headerKind === 'if'
          || closedFrame.headerKind === 'else'
          || closedFrame.headerKind === 'for'
          || closedFrame.headerKind === 'while'
          || closedFrame.headerKind === 'do'
          || closedFrame.headerKind === 'switch'
          || closedFrame.headerKind === 'try'
          || closedFrame.headerKind === 'catch'
          || closedFrame.headerKind === 'finally'
          || closedFrame.headerKind === 'function'
          || closedFrame.headerKind === 'class'
          || (closedFrame.headerKind === 'route' && opts.blankLineBetweenRouteBlocks)
        )
        if (isClosedStmtBlock) {
          postCloseScope.prevStmtEndLine = i
          postCloseScope.prevStmtKind = closedFrame.headerKind === 'do' ? 'closed-do' : 'closed-block'
          postCloseScope.prevDeclIdents = []
          postCloseScope.stmtCount++
        }
        else if (closedFrame.kind === 'object-or-type') {
          postCloseScope.prevStmtEndLine = i
          postCloseScope.prevStmtKind = 'normal'
          postCloseScope.prevDeclIdents = []
          postCloseScope.stmtCount++
        }
      }
      continue
    }

    const afterLeadingCloses = leadingCloses > 0 ? codeLine.replace(/^\}+\s*/, '') : codeLine

    // Top-level `import` statement (single-line or multi-line)
    if (blockStack.length === 0 && preParenDepth === 0 && preBracketDepth === 0 && IMPORT_LINE_RE.test(afterLeadingCloses) && !/^import\s*\(/.test(afterLeadingCloses)) {
      if (lineBraceDelta > 0) {
        inMultiLineImport = true
        for (let b = 0; b < lineBraceDelta; b++) {
          blockStack.push({ kind: 'object-or-type', headerKind: 'other', openLine: i, baseParenDepth: parenDepth, baseBracketDepth: bracketDepth, ownsRouteCall: false })
          scopeStack.push(emptyScope())
        }
      }
      else {
        postCloseScope.prevStmtEndLine = i
        postCloseScope.prevStmtKind = 'import'
        postCloseScope.prevDeclIdents = []
        postCloseScope.stmtCount++
      }
      continue
    }

    // Check if this line is the body of a pending braceless `if (...)`
    if (pendingBracelessIfDepth !== null && blockStack.length === pendingBracelessIfDepth && preParenDepth === baseParen && preBracketDepth === baseBracket) {
      const lineIndent = rawLine.length - rawLine.trimStart().length
      if (lineIndent > pendingBracelessIfIndent || EARLY_EXIT_STMT_RE.test(afterLeadingCloses)) {
        const isExit = EARLY_EXIT_STMT_RE.test(afterLeadingCloses)
        pendingBracelessIfDepth = null
        if (lineBraceDelta > 0) {
          for (let b = 0; b < lineBraceDelta; b++) {
            blockStack.push({ kind: 'object-or-type', headerKind: 'other', openLine: i, baseParenDepth: parenDepth, baseBracketDepth: bracketDepth, ownsRouteCall: false })
            scopeStack.push(emptyScope())
          }
        }
        if (postCloseInStatementScope && lineBraceDelta === 0) {
          postCloseScope.prevStmtEndLine = i
          postCloseScope.prevStmtKind = isExit ? 'guard' : 'normal'
          postCloseScope.prevDeclIdents = []
        }
        continue
      }
      pendingBracelessIfDepth = null
    }

    // Evaluate statement boundary when we are at statement level (at this block's base paren/bracket depth)
    const atStatementStart = preParenDepth === baseParen && preBracketDepth === baseBracket && postCloseInStatementScope && leadingCloses === 0
    const opensNetBrace = lineBraceDelta > 0
    const opensMultiLineControlHeader = atStatementStart && parenDepth > baseParen && classifyControlHeaderStart(afterLeadingCloses) !== null
    const blockStartKind = atStatementStart ? classifyMultiLineBlockStart(afterLeadingCloses, opensNetBrace, opensMultiLineControlHeader, opts) : null

    if (atStatementStart && postCloseScope.prevStmtEndLine >= 0 && !CHAIN_CONTINUATION_RE.test(afterLeadingCloses)) {
      const insertBeforeLine = findInsertLineBefore(i, postCloseScope.prevStmtEndLine)
      const isSwitchLabel = SWITCH_CASE_RE.test(afterLeadingCloses)
      const isDoWhileTail = postCloseScope.prevStmtKind === 'closed-do' && /^while\b/.test(afterLeadingCloses)
      const isBreakOrContinue = BREAK_OR_CONTINUE_RE.test(afterLeadingCloses)

      if (!isSwitchLabel && !isDoWhileTail) {
        const nextCodeIdx = (() => {
          let k = i + 1
          while (k < codeLines.length && (codeLines[k]!.length === 0 || commentOnlyLines.has(k))) k++
          return k
        })()
        const isSingleGuardNext = isSingleLineGuardIf(afterLeadingCloses) || (isBracelessIfHeader(afterLeadingCloses) && EARLY_EXIT_STMT_RE.test(codeLines[nextCodeIdx] ?? ''))
        const isBlockGuardNext = blockStartKind === 'if' && isShortEarlyExitIfBlock(codeLines, i)

        // 0) After top-level `import` block before the first non-import statement
        if (opts.blankLineAfterImports && blockStack.length === 0 && postCloseScope.prevStmtKind === 'import') {
          addBoundary(
            insertBeforeLine,
            insertBeforeLine + 1,
            'Expected blank line after import statements',
            'Add a blank line separating imports from the rest of the module.',
          )
        }
        // 1) After a closed multi-line block statement
        else if (opts.blankLineAfterBlock && (postCloseScope.prevStmtKind === 'closed-block' || postCloseScope.prevStmtKind === 'closed-do') && !isBreakOrContinue) {
          addBoundary(
            insertBeforeLine,
            insertBeforeLine + 1,
            'Expected blank line after block statement',
            'Add a blank line after a multi-line control-flow or declaration block to separate logical sections.',
          )
        }
        // 2) After an early-exit guard (`if (...) return/throw/continue/break`)
        else if (opts.blankLineAfterGuard && postCloseScope.prevStmtKind === 'guard' && !isSingleGuardNext && !isBlockGuardNext && !isBreakOrContinue) {
          addBoundary(
            insertBeforeLine,
            insertBeforeLine + 1,
            'Expected blank line after early-exit guard statement',
            'Add a blank line after an early-exit guard clause before continuing with the main logic.',
          )
        }
        // 3) Before a multi-line block statement
        else if (opts.blankLineBeforeBlock && blockStartKind !== null && postCloseScope.prevStmtKind !== 'case-label') {
          let keepAttached = false
          if (opts.keepGuardWithDeclaration && isBlockGuardNext && postCloseScope.prevDeclIdents.length > 0) {
            const cond = extractIfCondition(rawLines, i)
            if (cond && conditionMentionsAny(cond, postCloseScope.prevDeclIdents))
              keepAttached = true
          }
          if (!keepAttached) {
            addBoundary(
              insertBeforeLine,
              insertBeforeLine + 1,
              `Expected blank line before \`${blockStartKind === 'route' ? 'route' : blockStartKind}\` block`,
              'Add a blank line before multi-line control-flow or declaration blocks to improve readability.',
            )
          }
        }
        // 4) Optional blank line before `return`
        else if (opts.blankLineBeforeReturn && /^return\b/.test(afterLeadingCloses) && postCloseScope.stmtCount >= 2 && postCloseScope.prevStmtKind !== 'case-label') {
          addBoundary(
            insertBeforeLine,
            insertBeforeLine + 1,
            'Expected blank line before `return` statement',
            'Add a blank line before the return statement.',
          )
        }
      }
    }

    if (opensMultiLineControlHeader) {
      pendingControlHeader = classifyControlHeaderStart(afterLeadingCloses)
      pendingControlHeaderDepth = blockStack.length
    }

    // Update block stack for any braces opened on this line (minus any non-leading closes)
    const remainingDelta = lineBraceDelta + leadingCloses
    if (remainingDelta > 0) {
      const matchedPending = !opensMultiLineControlHeader && pendingControlHeader !== null && blockStack.length === pendingControlHeaderDepth
        ? pendingControlHeader
        : null
      const openInfo = opensMultiLineControlHeader
        ? { kind: (/=>\s*\{$/.test(afterLeadingCloses) ? 'function-body' : 'object-or-type') as BlockKind, headerKind: 'other' as HeaderKind, ownsRouteCall: false }
        : classifyOpeningBrace(afterLeadingCloses, matchedPending)
      if (matchedPending)
        pendingControlHeader = null
      for (let b = 0; b < remainingDelta; b++) {
        const frame: BlockFrame = b === 0
          ? { kind: openInfo.kind, headerKind: openInfo.headerKind, openLine: i, baseParenDepth: parenDepth, baseBracketDepth: bracketDepth, ownsRouteCall: openInfo.ownsRouteCall }
          : { kind: 'object-or-type', headerKind: 'other', openLine: i, baseParenDepth: parenDepth, baseBracketDepth: bracketDepth, ownsRouteCall: false }
        blockStack.push(frame)
        scopeStack.push(emptyScope())
      }
      pendingBracelessIfDepth = null
    }
    else if (remainingDelta < 0) {
      for (let b = 0; b < -remainingDelta; b++) {
        if (blockStack.length > 0)
          blockStack.pop()
        if (scopeStack.length > 1)
          scopeStack.pop()
      }
      pendingBracelessIfDepth = null
    }
    else if (atStatementStart) {
      if (SWITCH_CASE_RE.test(afterLeadingCloses)) {
        postCloseScope.prevStmtEndLine = i
        postCloseScope.prevStmtKind = 'case-label'
        postCloseScope.prevDeclIdents = []
      }
      else if (isBracelessIfHeader(afterLeadingCloses)) {
        pendingBracelessIfDepth = blockStack.length
        pendingBracelessIfIndent = rawLine.length - rawLine.trimStart().length
      }
      else if (isSingleLineGuardIf(afterLeadingCloses)) {
        postCloseScope.prevStmtEndLine = i
        postCloseScope.prevStmtKind = 'guard'
        postCloseScope.prevDeclIdents = []
        postCloseScope.stmtCount++
      }
      else if (parenDepth === baseParen && bracketDepth === baseBracket) {
        const isDoWhileClose = postCloseScope.prevStmtKind === 'closed-do' && /^while\b/.test(afterLeadingCloses)
        postCloseScope.prevStmtEndLine = i
        postCloseScope.prevStmtKind = isDoWhileClose ? 'closed-block' : 'normal'
        postCloseScope.prevDeclIdents = isDoWhileClose ? [] : extractDeclaredIdentifiers(rawLine)
        postCloseScope.stmtCount++
      }
    }
    else if (inStatementScope && parenDepth === baseParen && bracketDepth === baseBracket && lineBraceDelta === 0) {
      // Multi-line statement (like a multi-line function call) or multi-line control header without braces finished
      if (pendingControlHeader === 'if' && blockStack.length === pendingControlHeaderDepth) {
        pendingControlHeader = null
        if (/\)\s*$/.test(afterLeadingCloses)) {
          pendingBracelessIfDepth = blockStack.length
          pendingBracelessIfIndent = rawLine.length - rawLine.trimStart().length
        }
        else {
          scope.prevStmtEndLine = i
          scope.prevStmtKind = 'normal'
          scope.prevDeclIdents = []
          scope.stmtCount++
        }
      }
      else {
        pendingControlHeader = null
        scope.prevStmtEndLine = i
        scope.prevStmtKind = 'normal'
        scope.prevDeclIdents = []
        scope.stmtCount++
      }
    }
  }

  return boundaries
}

/**
 * Format JS/TS code by inserting logical blank lines around control-flow blocks,
 * early-exit guards, imports, and multi-line route blocks.
 */
export function formatPaddingLinesBetweenStatements(content: string, rawOptions?: unknown): string {
  const boundaries = analyzePaddingBoundaries(content, rawOptions)
  if (boundaries.length === 0)
    return content

  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = content.split(/\r?\n/)
  const insertSet = new Set(boundaries.map(b => b.insertBeforeLine))
  const out: string[] = []

  for (let i = 0; i < lines.length; i++) {
    if (insertSet.has(i))
      out.push('')
    out.push(lines[i]!)
  }

  return out.join(eol)
}

export const paddingLineBetweenStatementsRule: RuleModule = {
  meta: {
    docs: 'Enforce logical blank lines around control-flow blocks, early-exit guards, imports, and multi-line route declarations',
    recommended: true,
  },

  check(content: string, context: RuleContext): LintIssue[] {
    const boundaries = analyzePaddingBoundaries(content, context.options)
    return boundaries.map(b => ({
      filePath: context.filePath,
      line: b.reportLine,
      column: 1,
      ruleId: RULE_ID,
      message: b.message,
      severity: 'warning',
      help: b.help,
    }))
  },

  fix(content: string, context: RuleContext): string {
    return formatPaddingLinesBetweenStatements(content, context.options)
  },
}
