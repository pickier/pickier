import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

function isFunctionOpeningLine(codeLine: string): boolean {
  const beforeBrace = codeLine.slice(0, codeLine.lastIndexOf('{')).trimEnd()
  if (/\bfunction\b/.test(beforeBrace) || beforeBrace.endsWith('=>'))
    return true
  // Method definition (not control flow like if/for/while/switch/catch/with/else/try/finally/do)
  if (/\)\s*(?::\s*[^=]+)?$/.test(beforeBrace)
    && !/\b(?:if|for|while|switch|catch|with)\s*\(/.test(beforeBrace)) {
    return true
  }
  return false
}

export const noUselessReturnRule: RuleModule = {
  meta: {
    docs: 'Disallow redundant return statements',
    recommended: false,
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = text.split(/\r?\n/)
    const maskedLines = maskNonCode(text).split(/\r?\n/)
    const braceStack: Array<'func' | 'other'> = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const masked = maskedLines[i] ?? line
      const trimmed = masked.trim()

      // Check for bare `return` / `return;` directly inside a function body (not inside if/for/try/switch)
      if ((trimmed === 'return' || trimmed === 'return;') && braceStack[braceStack.length - 1] === 'func') {
        let isUseless = false
        for (let j = i + 1; j < maskedLines.length; j++) {
          const nextLine = (maskedLines[j] ?? '').trim()
          if (nextLine === '')
            continue
          if (nextLine === '}' || nextLine.startsWith('}'))
            isUseless = true
          break
        }
        if (isUseless) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: Math.max(1, line.indexOf('return') + 1),
            ruleId: 'eslint/no-useless-return',
            message: 'Unnecessary return statement',
            severity: 'warning',
          })
        }
      }

      // Update brace stack for this line
      for (let k = 0; k < masked.length; k++) {
        if (masked[k] === '{') {
          braceStack.push(isFunctionOpeningLine(masked.slice(0, k + 1)) ? 'func' : 'other')
        }
        else if (masked[k] === '}') {
          braceStack.pop()
        }
      }
    }

    return issues
  },
  fix: (text, ctx) => {
    const issues = noUselessReturnRule.check!(text, ctx)
    if (issues.length === 0)
      return text

    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    const linesToRemove = new Set(issues.map(issue => issue.line - 1))

    const fixed = lines.filter((_, i) => !linesToRemove.has(i))
    return fixed.join(eol)
  },
}
