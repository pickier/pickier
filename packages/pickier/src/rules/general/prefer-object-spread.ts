import type { RuleModule } from '../../types'

export const preferObjectSpreadRule: RuleModule = {
  meta: {
    docs: 'Prefer object spread ({...obj}) over Object.assign() for object composition',
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = text.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Skip comment-only lines
      if (/^\s*\/\//.test(line))
        continue

      // Strip inline comments
      const commentIdx = line.indexOf('//')
      const codeOnly = commentIdx >= 0 ? line.slice(0, commentIdx) : line

      // Match Object.assign() calls
      // Look for: Object.assign({}, ...) or Object.assign(target, ...)
      const assignMatches = codeOnly.matchAll(/\bObject\.assign\s*\(/g)

      for (const match of assignMatches) {
        const startIdx = match.index!
        const beforeAssign = codeOnly.slice(0, startIdx)

        // Skip if inside a string (basic check)
        const singleQuotes = (beforeAssign.match(/'/g) || []).length
        const doubleQuotes = (beforeAssign.match(/"/g) || []).length
        const backticks = (beforeAssign.match(/`/g) || []).length

        if (singleQuotes % 2 !== 0 || doubleQuotes % 2 !== 0 || backticks % 2 !== 0) {
          continue
        }

        // Find the opening parenthesis
        const openParenIdx = startIdx + 'Object.assign'.length
        const restOfLine = codeOnly.slice(openParenIdx)

        // Try to parse the first argument
        let firstArgEnd = -1
        let parenDepth = 1
        let braceDepth = 0
        let bracketDepth = 0
        let inString: 'single' | 'double' | 'template' | null = null
        let escaped = false

        for (let k = 1; k < restOfLine.length; k++) {
          const ch = restOfLine[k]

          if (escaped) {
            escaped = false
            continue
          }

          if (ch === '\\' && inString) {
            escaped = true
            continue
          }

          if (!inString) {
            if (ch === '\'') {
              inString = 'single'
            }
            else if (ch === '"') {
              inString = 'double'
            }
            else if (ch === '`') {
              inString = 'template'
            }
            else if (ch === '(') {
              parenDepth++
            }
            else if (ch === ')') {
              parenDepth--
              if (parenDepth === 0) {
                // End of Object.assign call
                break
              }
            }
            else if (ch === '{') {
              braceDepth++
            }
            else if (ch === '}') {
              braceDepth--
            }
            else if (ch === '[') {
              bracketDepth++
            }
            else if (ch === ']') {
              bracketDepth--
            }
            else if (ch === ',' && parenDepth === 1 && braceDepth === 0 && bracketDepth === 0) {
              firstArgEnd = k
              break
            }
          }
          else {
            if ((inString === 'single' && ch === '\'')
              || (inString === 'double' && ch === '"')
              || (inString === 'template' && ch === '`')) {
              inString = null
            }
          }
        }

        if (firstArgEnd === -1) {
          // Only one argument or couldn't parse - skip
          continue
        }

        const firstArg = restOfLine.slice(1, firstArgEnd).trim()

        // Check if first argument is an empty object literal {}
        // This is the most common case for preferring spread
        if (firstArg === '{}') {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: startIdx + 1,
            ruleId: 'prefer-object-spread',
            message: 'Prefer object spread over Object.assign',
            severity: 'error',
            help: 'Use object spread syntax: {...obj} instead of Object.assign({}, obj)',
          })
        }
        // Also flag cases where the first argument is not being mutated in a clear way
        // (i.e., it's not a variable by itself, suggesting it's being used for merging)
        else if (firstArg === '{}' || /^\{.*\}$/.test(firstArg)) {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: startIdx + 1,
            ruleId: 'prefer-object-spread',
            message: 'Prefer object spread over Object.assign for object literals',
            severity: 'error',
            help: 'Use object spread syntax: {...obj1, ...obj2}',
          })
        }
      }
    }

    return issues
  },
  fix: (text) => {
    if (!text.includes('Object.assign'))
      return text
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    let changed = false

    const splitTopLevelArgs = (src: string): string[] | null => {
      const parts: string[] = []
      let depth = 0
      let quote: string | null = null
      let escaped = false
      let start = 0
      for (let k = 0; k < src.length; k++) {
        const ch = src[k]
        if (escaped) {
          escaped = false
          continue
        }
        if (quote) {
          if (ch === '\\') escaped = true
          else if (ch === quote) quote = null
          continue
        }
        if (ch === '\'' || ch === '"' || ch === '`') {
          quote = ch
        }
        else if (ch === '(' || ch === '[' || ch === '{') {
          depth++
        }
        else if (ch === ')' || ch === ']' || ch === '}') {
          depth--
          if (depth < 0) return null
        }
        else if (ch === ',' && depth === 0) {
          parts.push(src.slice(start, k).trim())
          start = k + 1
        }
      }
      if (depth !== 0 || quote !== null)
        return null
      const tail = src.slice(start).trim()
      if (tail)
        parts.push(tail)
      return parts
    }

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i]
      if (!line.includes('Object.assign'))
        continue
      const trimmed = line.trim()
      if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*'))
        continue

      let searchFrom = 0
      while (true) {
        const match = /\bObject\.assign\s*\(/.exec(line.slice(searchFrom))
        if (!match)
          break
        const callStart = searchFrom + match.index
        const openParen = callStart + match[0].length - 1
        // Find matching closing paren
        let depth = 1
        let quote: string | null = null
        let escaped = false
        let closeParen = -1
        for (let k = openParen + 1; k < line.length; k++) {
          const ch = line[k]
          if (escaped) {
            escaped = false
            continue
          }
          if (quote) {
            if (ch === '\\') escaped = true
            else if (ch === quote) quote = null
            continue
          }
          if (ch === '\'' || ch === '"' || ch === '`') quote = ch
          else if (ch === '(') depth++
          else if (ch === ')') {
            depth--
            if (depth === 0) {
              closeParen = k
              break
            }
          }
        }
        if (closeParen === -1)
          break
        const inner = line.slice(openParen + 1, closeParen)
        const args = splitTopLevelArgs(inner)
        if (args && args.length >= 2 && args[0] === '{}') {
          const spreadArgs = args.slice(1).map((arg) => {
            if (arg.startsWith('...'))
              return arg
            return `...${arg}`
          })
          const replacement = `{${spreadArgs.join(', ')}}`
          line = line.slice(0, callStart) + replacement + line.slice(closeParen + 1)
          searchFrom = callStart + replacement.length
          changed = true
        }
        else {
          searchFrom = closeParen + 1
        }
      }
      lines[i] = line
    }

    return changed ? lines.join(eol) : text
  },
}
