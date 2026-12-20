import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const MULTILINE_TRAILING_COMMA_RE = /,\s*$/
const CLOSING_BRACKET_RE = new RegExp('^\\s*[}\\])](?:\\s*' + ';' + '?\\s*)?$')
const BLOCK_HEADER_RE = /\b(?:if|else|for|while|do|switch|try|catch|finally|function|class|interface|namespace|enum)\b|=>\s*$/

/**
 * Determine for each line whether a closing `}`, `]`, or `)` at the start of
 * that line closes a comma-delimited list (object/array/call/params/import)
 * rather than a statement block (`if`/`function`/`class`/`try`/arrow body).
 */
function computeClosingKind(maskedLines: string[]): Array<'list' | 'block' | null> {
  const stack: Array<{ ch: string, kind: 'list' | 'block' }> = []
  const lineCloses: Array<'list' | 'block' | null> = Array.from({ length: maskedLines.length }, () => null)

  for (let i = 0; i < maskedLines.length; i++) {
    const line = maskedLines[i] ?? ''
    const trimmed = line.trim()
    const isCloserLine = CLOSING_BRACKET_RE.test(trimmed)

    for (let k = 0; k < line.length; k++) {
      const ch = line[k]
      if (ch === '[' || ch === '(') {
        stack.push({ ch, kind: 'list' })
      }
      else if (ch === '{') {
        const before = line.slice(0, k).trimEnd()
        // Object literal or import/export specifier list vs statement/class/interface block
        const isImportExport = /\b(?:import|export)(?:\s+type)?\s*$/.test(before)
        const isObjLiteral = /(?:[=(:,[]|\breturn)\s*$/.test(before) && !BLOCK_HEADER_RE.test(before)
        stack.push({ ch: '{', kind: (isImportExport || isObjLiteral) ? 'list' : 'block' })
      }
      else if (ch === '}' || ch === ']' || ch === ')') {
        const popped = stack.pop()
        if (isCloserLine && lineCloses[i] === null && popped) {
          lineCloses[i] = popped.kind
        }
      }
    }
  }
  return lineCloses
}

function shouldHaveTrailingComma(prevTrimmed: string, nextCloseKind: 'list' | 'block' | null): boolean {
  if (nextCloseKind !== 'list')
    return false
  if (!prevTrimmed || prevTrimmed === '{' || prevTrimmed === '[' || prevTrimmed === '(')
    return false
  if (MULTILINE_TRAILING_COMMA_RE.test(prevTrimmed))
    return false
  if (prevTrimmed.endsWith('{') || prevTrimmed.endsWith('[') || prevTrimmed.endsWith('(') || prevTrimmed.endsWith(';') || prevTrimmed.endsWith('=>'))
    return false
  return true
}

export const commaDangleRule: RuleModule = {
  meta: {
    docs: 'Require trailing commas in multiline constructs',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    const closeKinds = computeClosingKind(maskedLines)

    for (let i = 1; i < lines.length; i++) {
      const trimmed = (maskedLines[i] ?? '').trim()
      if (!CLOSING_BRACKET_RE.test(trimmed))
        continue

      const prevMasked = (maskedLines[i - 1] ?? '').trim()
      if (!shouldHaveTrailingComma(prevMasked, closeKinds[i]))
        continue

      const prevLine = lines[i - 1]
      issues.push({
        filePath: context.filePath,
        line: i,
        column: prevLine.length + 1,
        ruleId: 'style/comma-dangle',
        message: 'Missing trailing comma',
        severity: 'warning',
        help: 'Add a trailing comma after the last element in multiline constructs.',
      })
    }

    return issues
  },
  fix(content: string): string {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    const closeKinds = computeClosingKind(maskedLines)
    const result: string[] = []
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      if (i + 1 < lines.length) {
        const nextTrimmed = (maskedLines[i + 1] ?? '').trim()
        const masked = (maskedLines[i] ?? '').replace(/(?:\/\/|\/\*\s*\*\/)\s*$/, '')
        const trimmed = masked.trim()

        if (CLOSING_BRACKET_RE.test(nextTrimmed) && shouldHaveTrailingComma(trimmed, closeKinds[i + 1])) {
          // Insert comma right after the last non-whitespace code character (before any trailing inline comment)
          let insertAt = masked.length
          while (insertAt > 0 && /\s/.test(masked[insertAt - 1]))
            insertAt--
          result.push(`${line.slice(0, insertAt)},${line.slice(insertAt)}`)
          changed = true
          continue
        }
      }

      result.push(line)
    }

    return changed ? result.join(eol) : content
  },
}
