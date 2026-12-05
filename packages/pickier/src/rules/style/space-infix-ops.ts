import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { transformCodeRegions } from '../../lexer'

// Operators that need spacing - careful not to match inside strings/comments/regex
// We check for operators without space on either side
const INFIX_OPS = ['&&', '||', '??', '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '>>>=', '&=', '|=', '^=', '??=', '||=', '&&=']
const INFIX_FIX_RE = new RegExp(
  `([ \\t]*)(${[...INFIX_OPS].sort((a, b) => b.length - a.length).map(op => op.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})([ \\t]*)`,
  'g',
)

function isInStringOrComment(line: string, index: number): boolean {
  const before = line.slice(0, index)
  if (before.includes('//'))
    return true
  const singles = (before.match(/'/g) || []).length
  const doubles = (before.match(/"/g) || []).length
  const backticks = (before.match(/`/g) || []).length
  return singles % 2 === 1 || doubles % 2 === 1 || backticks % 2 === 1
}

export const spaceInfixOpsRule: RuleModule = {
  meta: {
    docs: 'Require spacing around infix operators (&&, ||, ??, assignment operators)',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const trimmed = line.trim()

      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'))
        continue

      for (const op of INFIX_OPS) {
        let searchFrom = 0
        let idx

        while ((idx = line.indexOf(op, searchFrom)) !== -1) {
          searchFrom = idx + op.length

          if (isInStringOrComment(line, idx))
            continue

          // Skip if this is part of a longer operator (e.g., &&= contains &&)
          if (op === '&&' && line[idx + 2] === '=')
            continue
          if (op === '||' && line[idx + 2] === '=')
            continue
          if (op === '??' && line[idx + 2] === '=')
            continue

          const charBefore = idx > 0 ? line[idx - 1] : ' '
          const charAfter = idx + op.length < line.length ? line[idx + op.length] : ' '

          if (charBefore !== ' ' && charBefore !== '\t') {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: idx + 1,
              ruleId: 'style/space-infix-ops',
              message: `Missing space before '${op}'`,
              severity: 'warning',
            })
          }

          if (charAfter !== ' ' && charAfter !== '\t' && charAfter !== '\n' && charAfter !== '\r') {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: idx + op.length + 1,
              ruleId: 'style/space-infix-ops',
              message: `Missing space after '${op}'`,
              severity: 'warning',
            })
          }
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    return transformCodeRegions(content, slice =>
      slice.replace(INFIX_FIX_RE, (full, beforeWs: string, op: string, afterWs: string, matchOffset: number) => {
        const prevCh = matchOffset > 0 ? slice[matchOffset - 1] : ''
        const nextIdx = matchOffset + full.length
        const nextCh = nextIdx < slice.length ? slice[nextIdx] : ''
        const needBefore = beforeWs.length === 0 && prevCh !== '' && prevCh !== '\n' && prevCh !== '\r'
        const needAfter = afterWs.length === 0 && nextCh !== '' && nextCh !== '\n' && nextCh !== '\r'
        const lead = needBefore ? ' ' : beforeWs
        const trail = needAfter ? ' ' : afterWs
        return `${lead}${op}${trail}`
      }),
    )
  },
}
