import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

const TYPE_BLOCK_START_RE = /^\s*(?:export\s+)?(?:declare\s+)?(?:interface\s+[\w$]+|type\s+[\w$]+(?:\s*<[^>]*>)?\s*=).*\{/

export const memberDelimiterStyleRule: RuleModule = {
  meta: {
    docs: 'Enforce consistent member delimiter style in interfaces and type literals',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)
    const maskedLines = maskNonCode(content).split(/\r?\n/)

    let inInterface = false
    let braceDepth = 0
    let parenDepth = 0
    let interfaceDepth = 0

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const masked = maskedLines[i] ?? line
      const trimmed = masked.trim()

      if (!trimmed)
        continue

      if (TYPE_BLOCK_START_RE.test(masked)) {
        inInterface = true
        interfaceDepth = braceDepth + 1
      }

      const prevParenDepth = parenDepth
      for (const ch of masked) {
        if (ch === '{') braceDepth++
        else if (ch === '}') braceDepth--
        else if (ch === '(') parenDepth++
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
      }

      if (inInterface && braceDepth < interfaceDepth) {
        inInterface = false
        continue
      }

      if (!inInterface || braceDepth !== interfaceDepth || prevParenDepth > 0 || parenDepth > 0)
        continue

      // Skip closing brace
      if (trimmed === '}' || trimmed === '};' || trimmed === '},')
        continue

      // Check if line ends with comma (should be semicolon in interfaces)
      if (trimmed.endsWith(',')) {
        if (trimmed.startsWith('|') || trimmed.startsWith('&'))
          continue

        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: line.length,
          ruleId: 'ts/member-delimiter-style',
          message: 'Expected semicolon delimiter in interface, found comma',
          severity: 'warning',
        })
      }

      // Check if member line is missing a delimiter entirely
      if (!trimmed.endsWith(';') && !trimmed.endsWith(',') && !trimmed.endsWith('{') && !trimmed.endsWith('(')) {
        if (trimmed.match(/^\w+[\s?]*:/) || trimmed.match(/^\[/) || trimmed.match(/^readonly\b/)) {
          issues.push({
            filePath: context.filePath,
            line: i + 1,
            column: line.length + 1,
            ruleId: 'ts/member-delimiter-style',
            message: 'Missing semicolon delimiter in interface member',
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

    let inInterface = false
    let braceDepth = 0
    let parenDepth = 0
    let interfaceDepth = 0

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const masked = maskedLines[i] ?? line
      const trimmed = masked.trim()

      if (TYPE_BLOCK_START_RE.test(masked)) {
        inInterface = true
        interfaceDepth = braceDepth + 1
      }

      const prevBraceDepth = braceDepth
      const prevParenDepth = parenDepth
      for (const ch of masked) {
        if (ch === '{') braceDepth++
        else if (ch === '}') braceDepth--
        else if (ch === '(') parenDepth++
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
      }

      if (inInterface && braceDepth < interfaceDepth) {
        inInterface = false
        result.push(line)
        continue
      }

      if (inInterface && prevBraceDepth === interfaceDepth && prevParenDepth === 0 && parenDepth === 0 && trimmed !== '}' && trimmed !== '};' && trimmed !== '},') {
        let fixed = line
        if (trimmed.endsWith(',')) {
          const commaIdx = masked.lastIndexOf(',')
          if (commaIdx !== -1)
            fixed = `${line.slice(0, commaIdx)};${line.slice(commaIdx + 1)}`
        }
        result.push(fixed)
        continue
      }

      result.push(line)
    }

    return result.join(eol)
  },
}
