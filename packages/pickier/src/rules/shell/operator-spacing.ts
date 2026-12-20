import type { RuleModule } from '../../types'
import { shellSourceLines } from './_shared'

/**
 * Enforce spaces inside test bracket expressions [ ] and [[ ]].
 * Missing spaces cause syntax errors or incorrect behavior.
 *
 * The rule ignores `[` and `]` that appear inside strings (`'...'`, `"..."`,
 * `$'...'`), parameter expansions (`${arr[@]}`, `${arr[0]}`), command
 * substitutions (`$(...)`) and comments, so valid bash such as
 * `${CERTS[@]}` or ANSI-C escapes like `$'\033[0;31m'` are not flagged.
 */
export const operatorSpacingRule: RuleModule = {
  meta: {
    docs: 'Enforce spaces inside [ ] and [[ ]] test expressions',
    recommended: true,
  },
  check(content, ctx) {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = shellSourceLines(content)
    for (let i = 0; i < lines.length; i++) {
      for (const issue of findBracketIssues(lines[i].masked, i + 1, ctx.filePath))
        issues.push(issue)
    }
    return issues
  },
  fix(content) {
    return shellSourceLines(content).map(line => applyBracketFixes(line.text, line.masked)).join('\n')
  },
}

function findTestExpressions(masked: string): Array<{ kind: 'single' | 'double', open: number, close: number }> {
  const exprs: Array<{ kind: 'single' | 'double', open: number, close: number }> = []
  let i = 0
  while (i < masked.length) {
    if (masked[i] === '[' && masked[i + 1] === '[' && isAtCommandPosition(masked, i)) {
      // Find matching `]]` (skipping POSIX char classes like `[:digit:]` inside `[[ ... ]]`)
      let j = i + 2
      let close = -1
      while (j + 1 < masked.length) {
        if (masked[j] === '[' && masked[j + 1] === ':') {
          const endCls = masked.indexOf(':]', j + 2)
          if (endCls !== -1) {
            j = endCls + 2
            continue
          }
        }
        if (masked[j] === ']' && masked[j + 1] === ']') {
          close = j
          break
        }
        j++
      }
      if (close !== -1) {
        exprs.push({ kind: 'double', open: i, close })
        i = close + 2
        continue
      }
    }
    else if (masked[i] === '[' && masked[i + 1] !== '[' && (i === 0 || masked[i - 1] !== '[') && isAtCommandPosition(masked, i)) {
      // Find matching single `]` at test-close boundary
      let j = i + 1
      let close = -1
      while (j < masked.length) {
        if (masked[j] === ']' && masked[j + 1] !== ']' && masked[j - 1] !== ']' && isTestCloseBracket(masked, j)) {
          close = j
          break
        }
        j++
      }
      if (close !== -1) {
        exprs.push({ kind: 'single', open: i, close })
        i = close + 1
        continue
      }
    }
    i++
  }
  return exprs
}

function findBracketIssues(
  masked: string,
  lineNo: number,
  filePath: string,
): ReturnType<RuleModule['check']> {
  const issues: ReturnType<RuleModule['check']> = []

  for (const expr of findTestExpressions(masked)) {
    if (expr.kind === 'double') {
      const afterOpen = masked[expr.open + 2]
      if (afterOpen !== undefined && afterOpen !== ' ' && afterOpen !== '\t' && afterOpen !== ']') {
        issues.push({
          filePath,
          line: lineNo,
          column: expr.open + 1,
          ruleId: 'shell/operator-spacing',
          message: 'Missing space after [[',
          severity: 'warning',
        })
      }
      const beforeClose = masked[expr.close - 1]
      if (beforeClose !== undefined && beforeClose !== ' ' && beforeClose !== '\t' && beforeClose !== '[') {
        issues.push({
          filePath,
          line: lineNo,
          column: expr.close + 1,
          ruleId: 'shell/operator-spacing',
          message: 'Missing space before ]]',
          severity: 'warning',
        })
      }
    }
    else {
      const afterOpen = masked[expr.open + 1]
      if (afterOpen !== undefined && afterOpen !== ' ' && afterOpen !== '\t' && afterOpen !== ']') {
        issues.push({
          filePath,
          line: lineNo,
          column: expr.open + 1,
          ruleId: 'shell/operator-spacing',
          message: 'Missing space after [',
          severity: 'warning',
        })
      }
      const beforeClose = masked[expr.close - 1]
      if (beforeClose !== undefined && beforeClose !== ' ' && beforeClose !== '\t' && beforeClose !== '[') {
        issues.push({
          filePath,
          line: lineNo,
          column: expr.close + 1,
          ruleId: 'shell/operator-spacing',
          message: 'Missing space before ]',
          severity: 'warning',
        })
      }
    }
  }

  return issues
}

function applyBracketFixes(line: string, masked: string): string {
  const inserts: Array<{ pos: number, text: string }> = []

  for (const expr of findTestExpressions(masked)) {
    if (expr.kind === 'double') {
      const afterOpen = masked[expr.open + 2]
      if (afterOpen !== undefined && afterOpen !== ' ' && afterOpen !== '\t' && afterOpen !== ']')
        inserts.push({ pos: expr.open + 2, text: ' ' })
      const beforeClose = masked[expr.close - 1]
      if (beforeClose !== undefined && beforeClose !== ' ' && beforeClose !== '\t' && beforeClose !== '[')
        inserts.push({ pos: expr.close, text: ' ' })
    }
    else {
      const afterOpen = masked[expr.open + 1]
      if (afterOpen !== undefined && afterOpen !== ' ' && afterOpen !== '\t' && afterOpen !== ']')
        inserts.push({ pos: expr.open + 1, text: ' ' })
      const beforeClose = masked[expr.close - 1]
      if (beforeClose !== undefined && beforeClose !== ' ' && beforeClose !== '\t' && beforeClose !== '[')
        inserts.push({ pos: expr.close, text: ' ' })
    }
  }

  if (inserts.length === 0)
    return line

  inserts.sort((a, b) => b.pos - a.pos)
  let fixed = line
  for (const { pos, text } of inserts)
    fixed = `${fixed.slice(0, pos)}${text}${fixed.slice(pos)}`
  return fixed
}

function isAtCommandPosition(masked: string, idx: number): boolean {
  // Scan backward over whitespace.
  let k = idx - 1
  while (k >= 0 && (masked[k] === ' ' || masked[k] === '\t'))
    k--
  if (k < 0)
    return true
  const prev = masked[k]
  if (prev === ';' || prev === '|' || prev === '&' || prev === '!' || prev === '(')
    return true
  // Allow after control keywords like `if`, `while`, `until`, `elif`.
  const textBefore = masked.slice(0, k + 1)
  if (/(?:^|\s)(?:if|while|until|elif|then|else|do)\s*$/.test(textBefore))
    return true
  return false
}

function isTestCloseBracket(masked: string, idx: number): boolean {
  const after = masked[idx + 1]
  if (after === undefined)
    return true
  return (
    after === ' '
    || after === '\t'
    || after === ';'
    || after === '|'
    || after === '&'
    || after === ')'
  )
}
