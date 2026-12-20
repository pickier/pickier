import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const NEW_CTOR_RE = /(?<!\.)\bnew\s+([A-Z][a-zA-Z0-9_$.]*)/g

interface NewWithoutParensHit {
  start: number
  insertPos: number
  name: string
}

function findNewWithoutParens(masked: string): NewWithoutParensHit[] {
  const hits: NewWithoutParensHit[] = []
  NEW_CTOR_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = NEW_CTOR_RE.exec(masked)) !== null) {
    let end = m.index + m[0].length
    // Skip balanced nested type arguments `<Map<string, Array<number>>>`
    let afterWs = end
    while (afterWs < masked.length && (masked[afterWs] === ' ' || masked[afterWs] === '\t'))
      afterWs++
    if (masked[afterWs] === '<') {
      let depth = 1
      let k = afterWs + 1
      while (k < masked.length && depth > 0) {
        if (masked[k] === '<') depth++
        else if (masked[k] === '>' && masked[k - 1] !== '=') depth--
        k++
      }
      if (depth !== 0)
        continue
      end = k
    }
    let nextIdx = end
    while (nextIdx < masked.length && (masked[nextIdx] === ' ' || masked[nextIdx] === '\t'))
      nextIdx++
    const nextCh = masked[nextIdx]
    // Already invoked with `(` or indexed `[` or member access `.`
    if (nextCh === '(' || nextCh === '[' || nextCh === '.')
      continue
    hits.push({ start: m.index, insertPos: end, name: m[1] })
  }
  return hits
}

export const newParensRule: RuleModule = {
  meta: {
    docs: 'Require parentheses when invoking a constructor with no arguments',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('new'))
      return []
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.includes('new'))
        continue
      for (const hit of findNewWithoutParens(line)) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: hit.start + 1,
          ruleId: 'style/new-parens',
          message: `Missing parentheses invoking constructor '${hit.name}'`,
          severity: 'warning',
          help: 'Add () after the constructor name.',
        })
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('new'))
      return content
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const rawLines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)
    let changed = false

    for (let i = 0; i < rawLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      if (!masked.includes('new'))
        continue
      const hits = findNewWithoutParens(masked)
      if (hits.length === 0)
        continue
      let raw = rawLines[i]
      for (let k = hits.length - 1; k >= 0; k--) {
        const pos = hits[k]!.insertPos
        raw = `${raw.slice(0, pos)}()${raw.slice(pos)}`
      }
      if (raw !== rawLines[i]) {
        rawLines[i] = raw
        changed = true
      }
    }

    return changed ? rawLines.join(eol) : content
  },
}
