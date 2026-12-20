import type { LintIssue, PickierPlugin, RuleContext, RuleModule } from '../types'
import { lexSource } from '../lexer'
import { getCodeBlockLines } from '../rules/markdown/_fence-tracking'

/**
 * Native spell-check plugin for pickier.
 * Uses @stacksjs/ts-spell-check as an optional dependency — gracefully degrades if not installed.
 *
 * Rules:
 *   spell/check          — Check spelling in all text
 *   spell/check-comments — Check spelling only in comments
 *   spell/check-markdown — Check spelling in markdown files
 */

// ── Cached module + checker ─────────────────────────────────────

let _tssc: any = null
let _checker: any = null
let _checkerPromise: Promise<any> | null = null
let _progWords: Set<string> | null = null
let _loaded = false
let _available = true

function ensureLoaded(): boolean {
  if (_loaded) return _available

  try {
    _tssc = require('@stacksjs/ts-spell-check')
    _checkerPromise = _tssc.SpellChecker.create({ minWordLength: 1, maxSuggestions: 3 })
      .then((c: any) => {
        _checker = c
        return c
      })
      .catch(() => {
        _available = false
        return null
      })
    _loaded = true
    return true
  }
  catch {
    _loaded = true
    _available = false
    return false
  }
}

function getCachedProgrammingWords(): Set<string> {
  if (!_progWords && _tssc?.getProgrammingWords)
    _progWords = _tssc.getProgrammingWords()
  return _progWords || new Set()
}

/**
 * Extract comment-only lines (preserving 1-based line numbers and column offsets) using the JS/TS lexer.
 * Falls back to `#` comments for shell/yaml/python-style files.
 */
function maskNonCommentContent(content: string, filePath: string): string[] {
  const isHashLang = /\.(?:sh|bash|zsh|ya?ml|py|rb|toml|ini|conf|dockerfile)$/i.test(filePath)
  if (isHashLang) {
    return content.split(/\r?\n/).map((line) => {
      const idx = line.indexOf('#')
      if (idx === -1)
        return ''
      return ' '.repeat(idx + 1) + line.slice(idx + 1)
    })
  }

  const chars: string[] = Array.from({ length: content.length }, (_, idx) => (content[idx] === '\n' ? '\n' : ' '))
  const lexed = lexSource(content)
  for (const region of lexed.regions) {
    if (region.kind !== 'comment')
      continue
    for (let i = region.start; i < region.end && i < content.length; i++)
      chars[i] = content[i]!
  }
  return chars.join('').split(/\r?\n/)
}

/**
 * Mask fenced code blocks, inline code spans, and URLs in markdown before spell-checking.
 */
function maskMarkdownNonProse(content: string): string[] {
  const rawLines = content.split(/\r?\n/)
  const codeLines = getCodeBlockLines(rawLines)
  return rawLines.map((line, idx) => {
    if (codeLines.has(idx))
      return ''
    // Blank inline code spans (`...`) and URLs (https://...) while preserving character offsets
    return line
      .replace(/`[^`]*`/g, m => ' '.repeat(m.length))
      .replace(/https?:\/\/\S+/gi, m => ' '.repeat(m.length))
  })
}

function runSpellCheckSync(
  ruleId: string,
  content: string,
  ctx: RuleContext,
  mode: 'all' | 'comments' | 'markdown',
): LintIssue[] {
  if (!_tssc || !_checker) return []

  const { extractWords, parseDirectives, isSuppressed } = _tssc
  const opts = ctx.options as any
  const userWords = new Set<string>((opts?.words || []).map((w: string) => w.toLowerCase()))
  const minLen = typeof opts?.minWordLength === 'number' && opts.minWordLength > 0 ? opts.minWordLength : 3
  const progWords = getCachedProgrammingWords()

  // Parse directives and collect inline words
  const directives = parseDirectives(content)
  for (const d of directives) {
    if (d.type === 'word')
      d.words.forEach((w: string) => userWords.add(w.toLowerCase()))
  }

  const lines = mode === 'comments'
    ? maskNonCommentContent(content, ctx.filePath)
    : mode === 'markdown'
      ? maskMarkdownNonProse(content)
      : content.split(/\r?\n/)

  const issues: LintIssue[] = []

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx]!
    if (!line.trim()) continue
    const lineNum = lineIdx + 1

    const words = extractWords(line)
    for (const { word, offset: wordOffset } of words) {
      if (word.length < minLen) continue
      if (word === word.toUpperCase() && word.length <= 5) continue
      if (userWords.has(word.toLowerCase())) continue
      if (progWords.has(word.toLowerCase())) continue
      if (isSuppressed(word, lineNum, directives, userWords)) continue

      if (_checker.isCorrect(word)) continue
      const suggestions = _checker.suggest(word)
      issues.push({
        filePath: ctx.filePath,
        line: lineNum,
        column: wordOffset + 1,
        ruleId,
        message: `Unknown word: "${word}"`,
        severity: 'warning',
        help: suggestions.length
          ? `Did you mean: ${suggestions.slice(0, 3).join(', ')}? Or add to config words.`
          : `Add "${word}" to your config words array, or use: // spell-check:ignore ${word}`,
      })
    }
  }

  return issues
}

// ── Rule factory ────────────────────────────────────────────────

function createSpellRule(
  ruleId: string,
  mode: 'all' | 'comments' | 'markdown',
): RuleModule {
  return {
    meta: {
      docs: ruleId === 'spell/check'
        ? 'Check spelling in text content'
        : ruleId === 'spell/check-comments'
          ? 'Check spelling in code comments only'
          : 'Check spelling in markdown files',
    },
    check(content: string, ctx: RuleContext): LintIssue[] {
      if (mode === 'markdown' && !/\.(?:md|mdx|markdown)$/i.test(ctx.filePath))
        return []
      if (!ensureLoaded() || !_tssc)
        return []
      if (_checker)
        return runSpellCheckSync(ruleId, content, ctx, mode)
      if (_checkerPromise) {
        return _checkerPromise.then(() => runSpellCheckSync(ruleId, content, ctx, mode)) as unknown as LintIssue[]
      }
      return []
    },
  }
}

// ── Plugin export ───────────────────────────────────────────────

const checkRule = createSpellRule('spell/check', 'all')
const checkCommentsRule = createSpellRule('spell/check-comments', 'comments')
const checkMarkdownRule = createSpellRule('spell/check-markdown', 'markdown')

export const spellPlugin: PickierPlugin = {
  name: 'spell',
  rules: {
    'check': checkRule,
    'check-comments': checkCommentsRule,
    'check-markdown': checkMarkdownRule,
  },
}
