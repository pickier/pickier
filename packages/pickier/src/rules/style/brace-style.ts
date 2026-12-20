import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

/**
 * Enforce consistent brace style for blocks.
 * Default: "1tbs" (one true brace style) - opening brace on same line, closing brace on new line.
 *
 * Detects violations like:
 * - Closing brace on same line as next block (else, catch, finally, etc.)
 * - Opening brace on new line instead of same line
 */
function isBlockHeaderLine(prevTrimmed: string): boolean {
  if (!prevTrimmed || prevTrimmed.startsWith('//') || prevTrimmed.startsWith('/*') || prevTrimmed.endsWith('*/'))
    return false
  if (prevTrimmed.endsWith('{') || prevTrimmed.endsWith(',') || prevTrimmed.endsWith('(') || prevTrimmed.endsWith('[') || prevTrimmed.endsWith(';'))
    return false
  if (/[=:]\s*$/.test(prevTrimmed))
    return false
  if (prevTrimmed.endsWith('=>'))
    return true
  if (/\b(?:else|try|finally|do|catch|static)$/.test(prevTrimmed))
    return true
  if (/^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function|class|interface|namespace|module|enum|if|else|for|while|switch|catch|with)\b/.test(prevTrimmed))
    return true
  if (/^(?:(?:public|private|protected|static|readonly|override|async|get|set)\s+)+[$A-Z_][\w$]*\s*(?:<[^>]*>)?\s*\(/i.test(prevTrimmed))
    return true
  return false
}

export const braceStyle: RuleModule = {
  meta: {
    docs: 'Enforce consistent brace style for blocks',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      // Skip comment lines
      if (trimmed.startsWith('//') || trimmed.startsWith('/*')) continue

      // Check for closing brace followed by else/catch/finally on same line
      const closingBraceWithNext = /\}\s+(?:else|catch|finally)\b/
      if (closingBraceWithNext.test(trimmed)) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: trimmed.indexOf('}') + 1,
          ruleId: 'style/brace-style',
          message: 'Closing curly brace appears on the same line as the subsequent block',
          severity: 'error',
        })
      }

      // Check for opening brace on new line (should be on same line for 1tbs style)
      // This detects cases where the opening { is alone on its own line
      if (trimmed === '{' && i > 0) {
        const prevLine = lines[i - 1].trim()
        if (isBlockHeaderLine(prevLine)) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: 1,
            ruleId: 'style/brace-style',
            message: 'Opening curly brace should be on the same line',
            severity: 'error',
          })
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    const out: string[] = []
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      const masked = maskedLines[i] ?? line
      const trimmed = line.trim()

      if (trimmed.startsWith('//') || trimmed.startsWith('/*')) {
        out.push(line)
        continue
      }

      // 1. Opening `{` alone on its own line -> attach to previous block header line
      if (trimmed === '{' && out.length > 0) {
        const prevRaw = out[out.length - 1]!
        const prevTrimmed = prevRaw.trim()
        const prevMasked = maskedLines[i - 1] ?? prevRaw
        // Never move `{` onto a line ending with a line comment
        const prevHasLineComment = prevMasked.includes('//')
        if (!prevHasLineComment && isBlockHeaderLine(prevTrimmed)) {
          out[out.length - 1] = `${prevRaw.trimEnd()} {`
          changed = true
          continue
        }
      }

      // 2. `} else` / `} catch` / `} finally` on same line (verified on masked code)
      const m = masked.match(/\}\s+(?:else|catch|finally)\b/)
      if (m && m.index !== undefined) {
        const lead = line.match(/^([ \t]*)/)?.[1] ?? ''
        const braceIdx = m.index
        const before = line.slice(0, braceIdx + 1)
        const after = line.slice(braceIdx + 1).trimStart()
        out.push(before)
        out.push(`${lead}${after}`)
        changed = true
        continue
      }

      out.push(line)
    }

    return changed ? out.join(eol) : content
  },
}
