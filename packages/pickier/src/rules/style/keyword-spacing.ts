import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

// Do not match member calls like `promise.catch(fn)`
const KW_OPEN_PAREN_RE = /(?<!\.)\b(if|for|while|switch|catch)\(/g
const CLOSE_KW_RE = /([)}])(else|catch|finally)\b/g

const KEYWORDS = ['if', 'else', 'for', 'while', 'do', 'switch', 'case', 'return', 'throw', 'try', 'catch', 'finally', 'const', 'let', 'var', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'yield', 'await', 'async', 'from', 'import', 'export', 'default', 'class', 'extends', 'as', 'break', 'continue']

const KEYWORD_PATTERN = new RegExp(
  `(?:^|[^\\w$.])(${KEYWORDS.join('|')})(?=[^\\w$]|$)`,
  'g',
)

export const keywordSpacingRule: RuleModule = {
  meta: {
    docs: 'Require space before and after keywords',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    for (let i = 0; i < maskedLines.length; i++) {
      const line = maskedLines[i]
      if (!line.trim())
        continue

      let match
      KEYWORD_PATTERN.lastIndex = 0
      while ((match = KEYWORD_PATTERN.exec(line)) !== null) {
        const prefix = match[0].charAt(0) === match[1].charAt(0) ? '' : match[0].charAt(0)
        const kwStart = match.index + prefix.length
        const kwEnd = kwStart + match[1].length

        if (kwStart > 0) {
          const charBefore = line[kwStart - 1]
          if (charBefore === ')' || charBefore === '}') {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: kwStart + 1,
              ruleId: 'style/keyword-spacing',
              message: `Missing space before keyword '${match[1]}'`,
              severity: 'warning',
            })
          }
        }

        if (kwEnd < line.length) {
          const charAfter = line[kwEnd]
          if (charAfter === '(' && (match[1] === 'if' || match[1] === 'for' || match[1] === 'while' || match[1] === 'switch' || match[1] === 'catch')) {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: kwEnd + 1,
              ruleId: 'style/keyword-spacing',
              message: `Missing space after keyword '${match[1]}'`,
              severity: 'warning',
            })
          }
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    return transformCodeRegions(content, (slice) => {
      let fixed = slice.replace(KW_OPEN_PAREN_RE, '$1 (')
      fixed = fixed.replace(CLOSE_KW_RE, '$1 $2')
      return fixed
    })
  },
}
