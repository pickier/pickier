import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

/**
 * SC2006: Use $(...) notation instead of legacy backtick `...` command substitution.
 * Backticks are harder to nest and read. $() is the modern POSIX-compliant alternative.
 */
export const commandSubstitutionRule: RuleModule = {
  meta: {
    docs: 'Use $() instead of backticks for command substitution',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = shellSourceLines(content)

    for (let i = 0; i < lines.length; i++) {
      const { text: line, heredoc, protectedStart } = lines[i]
      if (heredoc || protectedStart)
        continue

      const trimmed = line.replace(/^\s+/, '')
      if (trimmed.startsWith('#'))
        continue

      // Scan character by character tracking BOTH single and double quotes
      let inSQ = false
      let inDQ = false
      for (let j = 0; j < line.length; j++) {
        const ch = line[j]

        if (ch === '#' && !inSQ && !inDQ && (j === 0 || /\s/.test(line[j - 1])))
          break
        if (ch === '\\' && !inSQ) {
          j++
          continue
        }
        if (ch === '\'' && !inDQ) {
          inSQ = !inSQ
          continue
        }
        if (ch === '"' && !inSQ) {
          inDQ = !inDQ
          continue
        }
        if (inSQ)
          continue

        if (ch === '`') {
          issues.push({
            filePath: ctx.filePath,
            line: i + 1,
            column: j + 1,
            ruleId: 'shell/command-substitution',
            message: 'Use $(...) instead of backticks for command substitution',
            severity: 'error',
            help: 'Replace `cmd` with $(cmd) for better readability and nesting support',
          })
          for (j++; j < line.length && line[j] !== '`'; j++) {
            if (line[j] === '\\') j++
          }
        }
      }
    }
    return issues
  },
  fix(content) {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = shellSourceLines(content)
    let changed = false

    const result = lines.map((entry) => {
      const line = entry.text
      if (entry.heredoc || entry.protectedStart)
        return line

      let out = ''
      let inSQ = false
      let inDQ = false
      let i = 0
      while (i < line.length) {
        const ch = line[i]
        if (ch === '#' && !inSQ && !inDQ && (i === 0 || /\s/.test(line[i - 1]))) {
          out += line.slice(i)
          break
        }
        if (ch === '\\' && !inSQ) {
          out += line.slice(i, i + 2)
          i += 2
          continue
        }
        if (ch === '\'' && !inDQ) {
          inSQ = !inSQ
          out += ch
          i++
          continue
        }
        if (ch === '"' && !inSQ) {
          inDQ = !inDQ
          out += ch
          i++
          continue
        }
        if (inSQ) {
          out += ch
          i++
          continue
        }

        if (ch === '`') {
          // Find closing backtick on the same line; leave multi-line backticks untouched
          let inner = ''
          let k = i + 1
          let closed = false
          while (k < line.length) {
            if (line[k] === '\\' && k + 1 < line.length) {
              const next = line[k + 1]
              // In POSIX backticks, only \$, \`, \\ (and \" inside double quotes) are unescaped
              if (next === '$' || next === '`' || next === '\\' || (inDQ && next === '"')) {
                inner += next
              }
              else {
                inner += `\\${next}`
              }
              k += 2
              continue
            }
            if (line[k] === '`') {
              closed = true
              k++
              break
            }
            inner += line[k]
            k++
          }
          if (!closed) {
            out += line.slice(i)
            break
          }
          out += `$(${inner})`
          i = k
          changed = true
        }
        else {
          out += ch
          i++
        }
      }
      return out
    })
    return changed ? result.join(eol) : content
  },
}
