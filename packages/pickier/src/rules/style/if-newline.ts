import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

/**
 * Match a single-line `if (<balanced cond>) <stmt>` without braces,
 * using masked code so parentheses inside strings/regexes never misbalance.
 */
function splitInlineIf(rawLine: string, maskedLine: string): { indent: string, header: string, consequent: string } | null {
  const m = maskedLine.match(/^(\s*)if\s*\(/)
  if (!m)
    return null
  const openIdx = m[0].length - 1
  let depth = 1
  let closeIdx = -1
  for (let k = openIdx + 1; k < maskedLine.length; k++) {
    if (maskedLine[k] === '(') depth++
    else if (maskedLine[k] === ')') {
      depth--
      if (depth === 0) {
        closeIdx = k
        break
      }
    }
  }
  if (closeIdx === -1)
    return null
  const afterMasked = maskedLine.slice(closeIdx + 1).trimStart()
  if (!afterMasked || afterMasked.startsWith('{'))
    return null
  const afterRaw = rawLine.slice(closeIdx + 1).trimStart()
  if (!afterRaw || afterRaw.startsWith('{') || afterRaw.startsWith('//') || afterRaw.startsWith('/*'))
    return null
  return {
    indent: m[1],
    header: rawLine.slice(m[1].length, closeIdx + 1),
    consequent: afterRaw,
  }
}

export const ifNewlineRule: RuleModule = {
  meta: { docs: 'Enforce newline after if when without braces' },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = text.split(/\r?\n/)
    const maskedLines = maskNonCode(text).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      if (!splitInlineIf(lines[i], maskedLines[i] ?? ''))
        continue
      issues.push({
        filePath: ctx.filePath,
        line: i + 1,
        column: Math.max(1, lines[i].indexOf('if') + 1),
        ruleId: 'style/if-newline',
        message: 'Expect newline after if',
        severity: 'warning',
      })
    }

    return issues
  },
  fix: (text, ctx) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const indentUnit = ctx.config.format.indentStyle === 'tabs'
      ? '\t'
      : ' '.repeat(ctx.config.format.indent || 2)
    const lines = text.split(/\r?\n/)
    const maskedLines = maskNonCode(text).split(/\r?\n/)
    let changed = false
    const out: string[] = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const parts = splitInlineIf(line, maskedLines[i] ?? '')
      if (!parts) {
        out.push(line)
        continue
      }
      changed = true
      out.push(`${parts.indent}${parts.header}`)
      out.push(`${parts.indent}${indentUnit}${parts.consequent}`)
    }

    return changed ? out.join(eol) : text
  },
}
