import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

const FN_CALL_RE = /[^a-zA-Z_$](function\s*\([^)]*\)\s*\{[^}]*\})\s*\(/g
const FN_CALL_FIX_RE = /([^a-zA-Z_$(\n])(function\s*\([^)]*\)\s*\{[^}]*\})\s*\(/g

export const wrapIifeRule: RuleModule = {
  meta: {
    docs: 'Require parentheses around immediately invoked function expressions (IIFEs)',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    if (!content.includes('function'))
      return []

    const issues: LintIssue[] = []
    const masked = maskNonCode(content)

    // Simple heuristic: find `function(...){...}(` patterns in code only
    FN_CALL_RE.lastIndex = 0
    let match: RegExpExecArray | null

    for (match = FN_CALL_RE.exec(masked); match !== null; match = FN_CALL_RE.exec(masked)) {
      // Check if already wrapped: (function(){})()
      if (match.index > 0 && masked[match.index] === '(')
        continue

      const lineNum = masked.slice(0, match.index).split('\n').length
      const lastNewline = masked.lastIndexOf('\n', match.index)
      const column = match.index - lastNewline

      issues.push({
        filePath: context.filePath,
        line: lineNum,
        column,
        ruleId: 'style/wrap-iife',
        message: 'Wrap immediately invoked function expressions in parentheses',
        severity: 'warning',
      })
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('function'))
      return content
    // Wrap unparenthesized IIFEs in code regions only: function(){...}() -> (function(){...})()
    return transformCodeRegions(content, (slice) => {
      if (!slice.includes('function'))
        return slice
      return slice.replace(FN_CALL_FIX_RE, '$1($2)(')
    })
  },
}
