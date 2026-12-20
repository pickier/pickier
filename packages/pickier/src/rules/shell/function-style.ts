import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

/**
 * Enforce consistent function declaration style in shell scripts.
 * Default: prefer `name() {` over `function name {` (POSIX-compatible).
 */
export const functionStyleRule: RuleModule = {
  meta: {
    docs: 'Enforce consistent function declaration style',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = shellSourceLines(content)

    for (let i = 0; i < lines.length; i++) {
      const { text, masked, heredoc } = lines[i]
      if (heredoc)
        continue
      const trimmed = masked.trimStart()
      const funcKeywordMatch = trimmed.match(/^function\s+(\w+)\s*(?:\(\s*\))?\s*\{?\s*$/)
      if (funcKeywordMatch) {
        const funcName = funcKeywordMatch[1]
        const col = text.indexOf('function')
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: col + 1,
          ruleId: 'shell/function-style',
          message: `Use \`${funcName}() {\` instead of \`function ${funcName}\` — POSIX-compatible style`,
          severity: 'warning',
          help: `Replace with: ${funcName}() {`,
        })
      }
    }
    return issues
  },
  fix(content) {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = shellSourceLines(content)
    let changed = false
    const result = lines.map(({ text, masked, heredoc }, i) => {
      if (heredoc)
        return text
      const match = masked.match(/^(\s*)function\s+(\w+)\s*(?:\(\s*\))?\s*(\{?)\s*$/)
      if (!match)
        return text
      const [, indent, name, brace] = match
      // Preserve Allman style (`function foo\n{`) without inserting a duplicate `{`
      const nextTrimmed = lines[i + 1]?.masked.trim() ?? ''
      const suffix = brace ? ' {' : (nextTrimmed.startsWith('{') ? '' : ' {')
      changed = true
      return `${indent}${name}()${suffix}`
    })
    return changed ? result.join(eol) : content
  },
}
