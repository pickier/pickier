import type { RuleModule } from '../../types'

// Heuristic version of `top-level-function`:
// Top-level functions should be declared with `function` keyword instead of
// `const foo = () => {}` or `const foo = function() {}` at top level.
// We detect zero-indentation `const <id> = <fn>` patterns and report.

export const topLevelFunctionRule: RuleModule = {
  meta: { docs: 'Enforce top-level functions to use function declarations' },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []

    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      // Skip indented lines and comments
      if (/^\s+/.test(line))
        continue
      if (/^\s*(?:\/\/|\/\*)/.test(line))
        continue

      // Match: const name = (...)
      const m = line.match(/^const\s+([A-Za-z_$][\w$]*)\s*=(.*)$/)
      if (!m)
        continue
      const rhs = m[2].trim()
      // detect arrow fn or function expression on same line
      if (/^\(?[A-Z_$,]*(?:\)\s*)?=>/i.test(rhs) || /^function\b/.test(rhs)) {
        const col = line.indexOf('const') + 1
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: col,
          ruleId: 'pickier/top-level-function',
          message: 'Top-level functions should be declared with function keyword',
          severity: 'warning',
        })
        continue
      }

      // If initializer spills to next lines, peek ahead a couple lines
      if (rhs.trim().length === 0 || /[,({]$/.test(rhs.trim())) {
        const next = lines[i + 1] || ''
        if (/^\s*(?:\(?[A-Za-z_$,]*(?:\)\s*)?=>|function\b)/.test(next)) {
          const col = line.indexOf('const') + 1
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: col,
            ruleId: 'pickier/top-level-function',
            message: 'Top-level functions should be declared with function keyword',
            severity: 'warning',
          })
        }
      }
    }

    return issues
  },
  fix: (text) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      if (/^\s/.test(line) || !line.startsWith('const '))
        continue

      // Safe block-body anonymous function expression: `const foo = [async] function(...) {`
      const fnExpr = line.match(/^const\s+([A-Za-z_$][\w$]*)\s*=\s*(async\s+)?function\s*(\([^)]*\)\s*(?::[^{]+)?\{.*)$/)
      if (fnExpr) {
        lines[i] = `${fnExpr[2] ?? ''}function ${fnExpr[1]}${fnExpr[3]}`
        changed = true
        continue
      }

      // Safe block-body arrow function with parenthesized params: `const foo = [async] (...) => {`
      const arrowBlock = line.match(/^const\s+([A-Za-z_$][\w$]*)\s*=\s*(async\s+)?(\([^)]*\))(\s*:[^{=]+)?\s*=>\s*(\{.*)$/)
      if (arrowBlock) {
        // Ensure body doesn't reference lexical `this` or `arguments` before converting arrow -> function
        let depth = 0
        let usesLexicalThis = false
        for (let j = i; j < lines.length; j++) {
          const l = lines[j]!
          if (/\b(?:this|arguments)\b/.test(l)) {
            usesLexicalThis = true
            break
          }
          for (let c = 0; c < l.length; c++) {
            if (l[c] === '{') depth++
            else if (l[c] === '}') depth--
          }
          if (depth <= 0)
            break
        }
        if (!usesLexicalThis) {
          const retType = arrowBlock[4] ? arrowBlock[4].trimEnd() : ''
          lines[i] = `${arrowBlock[2] ?? ''}function ${arrowBlock[1]}${arrowBlock[3]}${retType} ${arrowBlock[5]}`
          changed = true
        }
      }
    }

    return changed ? lines.join(eol) : text
  },
}
