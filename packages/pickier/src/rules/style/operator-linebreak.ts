import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

// Longest operators first; exclude `++`, `--`, `=>`, `<=`, `>=`, `==`, `!=`, and closing generic `>>`
const LINE_END_OP_RE = /(\&\&|\|\||\?\?|\*\*|<<<|>>>|<<|(?<![+])\+(?!\+)|(?<![=-])-(?![=-])|(?<!\*)\*(?!\*)|\/|%|\|(?!\|)|&(?!&)|\^)\s*$/

export const operatorLinebreakRule: RuleModule = {
  meta: {
    docs: 'Enforce operators at the beginning of continued lines',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const masked = maskedLines[i] ?? ''
      const trimmed = masked.trim()
      if (!trimmed)
        continue

      const match = trimmed.match(LINE_END_OP_RE)
      if (match && i + 1 < maskedLines.length) {
        const nextTrimmed = (maskedLines[i + 1] ?? '').trim()
        if (nextTrimmed) {
          const opIdx = masked.lastIndexOf(match[1])
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: opIdx + 1,
            ruleId: 'style/operator-linebreak',
            message: `Operator '${match[1]}' should be at the beginning of the next line`,
            severity: 'warning',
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
    const result: string[] = []
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const masked = maskedLines[i] ?? ''
      const trimmed = masked.trim()

      if (!trimmed) {
        result.push(line)
        continue
      }

      const match = trimmed.match(LINE_END_OP_RE)
      if (match && i + 1 < lines.length) {
        const nextMasked = (maskedLines[i + 1] ?? '').trim()
        // Never move an operator if the current line has a trailing inline comment after the operator
        const op = match[1]
        const opIdx = masked.lastIndexOf(op)
        const afterOpRaw = line.slice(opIdx + op.length).trim()
        if (nextMasked && afterOpRaw === '') {
          const nextLine = lines[i + 1]
          const nextTrimmed = nextLine.trim()
          const beforeOp = line.slice(0, opIdx).trimEnd()
          result.push(beforeOp)
          const indent = nextLine.match(/^(\s*)/)?.[1] || ''
          lines[i + 1] = `${indent}${op} ${nextTrimmed}`
          changed = true
          continue
        }
      }

      result.push(line)
    }

    return changed ? result.join(eol) : content
  },
}
