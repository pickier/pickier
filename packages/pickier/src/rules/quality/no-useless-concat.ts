import type { RuleModule } from '../../types'
import { maskSource } from '../../lexer'

const CONCAT_RE = /(['"])([^'"\\]*)\1\s*\+\s*\1([^'"\\]*)\1/g

function hasHigherPrecedenceNeighbor(line: string, matchStart: number, matchEnd: number): boolean {
  const before = line.slice(0, matchStart).trimEnd()
  const after = line.slice(matchEnd).trimStart()
  // e.g. `'1' + '2' * 3` (`'16'` != `36`) or `2 * '1' + '2'`
  if (/^[*/%]/.test(after))
    return true
  if (/[*/%-]$/.test(before))
    return true
  return false
}

export const noUselessConcatRule: RuleModule = {
  meta: {
    docs: 'Disallow unnecessary concatenation of literals or template literals',
    recommended: false,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = maskSource(text, { comments: true }).split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      CONCAT_RE.lastIndex = 0
      let match
      while ((match = CONCAT_RE.exec(line)) !== null) {
        if (hasHigherPrecedenceNeighbor(line, match.index, match.index + match[0].length))
          continue
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: Math.max(1, match.index + 1),
          ruleId: 'eslint/no-useless-concat',
          message: 'Unexpected string concatenation of literals',
          severity: 'warning',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const rawLines = text.split(/\r?\n/)
    const maskedLines = maskSource(text, { comments: true }).split(/\r?\n/)
    let changed = false

    for (let i = 0; i < rawLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      if (!masked.includes('+'))
        continue
      const raw = rawLines[i]
      // Only replace matches that exist at the exact same offsets in comment-masked text
      let out = ''
      let cursor = 0
      CONCAT_RE.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = CONCAT_RE.exec(masked)) !== null) {
        const end = m.index + m[0].length
        if (hasHigherPrecedenceNeighbor(masked, m.index, end))
          continue
        out += raw.slice(cursor, m.index) + `${m[1]}${m[2]}${m[3]}${m[1]}`
        cursor = end
        changed = true
      }
      if (cursor > 0) {
        rawLines[i] = out + raw.slice(cursor)
      }
    }

    return changed ? rawLines.join(eol) : text
  },
}
