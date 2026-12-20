import type { RuleModule } from '../../types'
import { maskNonCode } from '../../lexer'

// Heuristic: flag 'await' only when at top level (brace depth 0),
// outside of comments/strings/templates/regexes, and not part of 'for await'.
//
// The scan runs over the shared lexer's code-only view of the file. It used to
// track strings and comments itself, without regex literals: the `/*` inside
// `/\/?\*\*\/*\*\*$/` opened a block comment, and from there a backtick or an
// apostrophe in a real comment further down decided the brace depth - so an
// `await` inside a function was reported as top-level, or a real one missed.
function isInsideExpressionAsyncArrow(code: string, awaitPos: number): boolean {
  // Scan backwards from `awaitPos` stopping at statement/block boundaries (`;`, `{`, `}`).
  // If we reach an arrow `=>` at paren/bracket depth <= 0 whose header has `async`,
  // then `await` is inside an expression-body async arrow function, not top-level.
  let pDepth = 0
  let bDepth = 0
  for (let k = awaitPos - 1; k >= 1; k--) {
    const ch = code[k]
    if (ch === ';' || ch === '{' || ch === '}')
      return false
    if (ch === ')') pDepth++
    else if (ch === '(') {
      if (pDepth > 0) pDepth--
    }
    else if (ch === ']') bDepth++
    else if (ch === '[') {
      if (bDepth > 0) bDepth--
    }
    else if (ch === '>' && code[k - 1] === '=' && pDepth === 0 && bDepth === 0) {
      // Found `=>` at top level of this expression. Scan backwards for `async`
      // before the arrow's parameter list, stopping at `;`, `{`, `}`, or `=>`.
      let hParen = 0
      let hAngle = 0
      let j = k - 2
      while (j >= 0) {
        const hc = code[j]
        if (hc === ';' || hc === '{' || hc === '}')
          return false
        if (hc === ')') hParen++
        else if (hc === '(') {
          if (hParen > 0) hParen--
          else return false
        }
        else if (hc === '>') hAngle++
        else if (hc === '<') {
          if (hAngle > 0) hAngle--
        }
        else if (hParen === 0 && hAngle === 0 && hc === 'c' && j >= 4 && code.slice(j - 4, j + 1) === 'async') {
          const beforeOk = j - 4 === 0 || /[^$\w]/.test(code[j - 5])
          const afterOk = j + 1 >= code.length || /[^$\w]/.test(code[j + 1])
          if (beforeOk && afterOk)
            return true
        }
        j--
      }
      return false
    }
  }
  return false
}

export const noTopLevelAwaitRule: RuleModule = {
  meta: { docs: 'Disallow top-level await in TypeScript/JavaScript files' },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const ext = ctx.filePath.split('.').pop() || ''
    if (!['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'].includes(ext))
      return issues

    const code = maskNonCode(text)
    let depth = 0
    let col = 0
    let lineNo = 1

    for (let i = 0; i < code.length; i++) {
      const ch = code[i]
      col++

      if (ch === '\n') {
        lineNo++
        col = 0
        continue
      }

      if (ch === '{') {
        depth++
        continue
      }
      if (ch === '}') {
        if (depth > 0)
          depth--
        continue
      }

      // detect 'await' token
      if (ch === 'a' && code.slice(i, i + 5) === 'await') {
        const isWordBoundaryBefore = i === 0 || /[^$\w]/.test(code[i - 1])
        const isWordBoundaryAfter = /[^$\w]/.test(code[i + 5] || ' ')
        if (depth === 0 && isWordBoundaryBefore && isWordBoundaryAfter) {
          // Skip property access (`obj.await`, `obj?.await`)
          let prev = i - 1
          while (prev >= 0 && /\s/.test(code[prev])) prev--
          const isProperty = prev >= 0 && code[prev] === '.'
          // Skip `for await` with any whitespace (spaces, tabs, newlines)
          const isForAwait = prev >= 2 && code.slice(prev - 2, prev + 1) === 'for'
            && (prev - 2 === 0 || /[^$\w]/.test(code[prev - 3]))
            && prev < i - 1
          if (!isProperty && !isForAwait && !isInsideExpressionAsyncArrow(code, i))
            issues.push({ filePath: ctx.filePath, line: lineNo, column: col, ruleId: 'ts/no-top-level-await', message: 'Do not use top-level await', severity: 'error' })
        }
        i += 4
        col += 4
      }
    }

    return issues
  },
}
