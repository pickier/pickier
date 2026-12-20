import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource } from '../../lexer'

/**
 * Context-aware rule that flags capturing groups in regex literals
 * only when the captured values are not used.
 *
 * Captures are considered "used" when:
 * - The regex has backreferences (\1, \2, etc.)
 * - The regex result is accessed via .match(), .exec(), .matchAll()
 * - The regex is used in .replace() with $1/$2 references or a function callback
 * - The regex is assigned to a variable that is later used with .exec()
 *
 * Captures are considered "unused" when:
 * - Used only in .test() or .search()
 * - Not assigned or used in a context that accesses match groups
 */

/**
 * Determine if capturing groups are used in the surrounding context.
 * Returns true if captures appear to be used (should NOT flag).
 */
function areCapturesUsed(content: string, regexStart: number, regexEnd: number): boolean {
  // Look at what comes after the regex: .test(), .exec(), etc.
  let afterIdx = regexEnd
  while (afterIdx < content.length && (content[afterIdx] === ' ' || content[afterIdx] === '\t')) afterIdx++

  // Check for method call on the regex: /pattern/.exec(str)
  if (content[afterIdx] === '.') {
    const rest = content.slice(afterIdx + 1, afterIdx + 20)
    // .test() - captures are NOT used
    if (/^test\s*\(/.test(rest)) return false
    // .exec() - captures ARE used
    if (/^exec\s*\(/.test(rest)) return true
  }

  // Look backwards to see what precedes the regex
  let beforeIdx = regexStart - 1
  while (beforeIdx >= 0 && (content[beforeIdx] === ' ' || content[beforeIdx] === '\t')) beforeIdx--

  // Check for string method calls: str.match(/regex/), str.matchAll(/regex/), str.replace(/regex/, ...)
  // Look for .match( or .matchAll( or .replace( or .replaceAll( or .search( or .split(
  if (content[beforeIdx] === '(') {
    // Find the method name before the (
    const methodEnd = beforeIdx
    let methodStart = methodEnd - 1
    while (methodStart >= 0 && (content[methodStart] === ' ' || content[methodStart] === '\t')) methodStart--
    // Now methodStart should point to the end of the method name
    const slice = content.slice(Math.max(0, methodStart - 20), methodStart + 1)

    if (/\.match\s*$/.test(slice)) return true
    if (/\.matchAll\s*$/.test(slice)) return true
    if (/\.exec\s*$/.test(slice)) return true
    if (/\.replace\s*$/.test(slice)) return true
    if (/\.replaceAll\s*$/.test(slice)) return true
    if (/\.split\s*$/.test(slice)) return true
    if (/\.search\s*$/.test(slice)) return false
    if (/\.test\s*$/.test(slice)) return false
  }

  // Check if the regex is assigned to a variable: const re = /pattern/
  // Then check if that variable is used with .exec() or passed to .match()
  const lineStart = content.lastIndexOf('\n', regexStart) + 1
  const beforeRegex = content.slice(lineStart, regexStart).trim()
  const assignMatch = beforeRegex.match(/(?:const|let|var)\s+([$A-Z_][\w$]*)(?:\s*:\s*[^=]+)?\s*=\s*$/i)
  if (assignMatch) {
    const varName = assignMatch[1]
    const esc = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Search forward in the content for uses of this variable
    const afterContent = content.slice(regexEnd)
    // Check for varName.exec( or varName.test(
    const execPattern = new RegExp(`(?<![$\\w])${esc}\\.exec\\s*\\(`)
    const testPattern = new RegExp(`(?<![$\\w])${esc}\\.test\\s*\\(`)
    const matchPattern = new RegExp(`\\.match(?:All)?\\s*\\(\\s*${esc}\\s*\\)`)
    const replacePattern = new RegExp(`\\.replace(?:All)?\\s*\\(\\s*${esc}(?![$\\w])`)

    const hasExec = execPattern.test(afterContent)
    const hasMatch = matchPattern.test(afterContent)
    const hasReplace = replacePattern.test(afterContent)
    const hasTest = testPattern.test(afterContent)

    // If used with exec/match/replace, captures are used
    if (hasExec || hasMatch || hasReplace) return true
    // If ONLY used with test, captures are not used
    if (hasTest) return false
    // If we can't determine usage, be conservative and skip
    return true
  }

  // For other contexts (e.g., passed as argument, used in condition), be conservative
  // and assume captures might be used
  return true
}

/**
 * Skip past a regex literal starting at idx, even if it has no capturing groups.
 * Returns the position after the regex (past flags), or idx+1 if not a regex.
 */
function firstCapturingGroupOffset(pattern: string): number {
  if (/\\[1-9]|\\k<[^>\s]+>/.test(pattern))
    return -1
  let inCharClass = false
  for (let j = 0; j < pattern.length; j++) {
    if (pattern[j] === '\\') {
      j++
      continue
    }
    if (pattern[j] === '[' && !inCharClass) {
      inCharClass = true
      continue
    }
    if (pattern[j] === ']' && inCharClass) {
      inCharClass = false
      continue
    }
    if (inCharClass)
      continue
    if (pattern[j] === '('
      && pattern.slice(j + 1, j + 3) !== '?:'
      && pattern.slice(j + 1, j + 3) !== '?='
      && pattern.slice(j + 1, j + 3) !== '?!'
      && pattern.slice(j + 1, j + 4) !== '?<='
      && pattern.slice(j + 1, j + 4) !== '?<!') {
      return j
    }
  }
  return -1
}

function findIssues(content: string, ctx: RuleContext): LintIssue[] {
  if (!content.includes('(') || !content.includes('/'))
    return []
  const issues: LintIssue[] = []
  const filePath = ctx.filePath
  const { regions } = lexSource(content)

  let lineStarts: number[] | null = null
  const lineColAt = (offset: number): { line: number, col: number } => {
    if (lineStarts === null) {
      lineStarts = [0]
      for (let p = 0; p < content.length; p++) {
        if (content.charCodeAt(p) === 10)
          lineStarts.push(p + 1)
      }
    }
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    return { line: lo + 1, col: offset - lineStarts[lo] + 1 }
  }

  for (const region of regions) {
    if (region.kind !== 'regex')
      continue
    const patternStart = region.start - 1
    const pattern = content.slice(region.start, region.end)
    const firstCapOffset = firstCapturingGroupOffset(pattern)
    if (firstCapOffset < 0)
      continue
    let patternEnd = region.end + 1
    while (patternEnd < content.length && /[dgimsuvy]/.test(content[patternEnd]))
      patternEnd++

    if (!areCapturesUsed(content, patternStart, patternEnd)) {
      const reportPos = region.start + firstCapOffset
      const { line, col } = lineColAt(reportPos)
      issues.push({
        filePath,
        line,
        column: col,
        ruleId: 'regexp/no-unused-capturing-group',
        message: 'Unused capturing group in regular expression; use non-capturing group (?:...) instead',
        severity: 'error',
      })
    }
  }

  return issues
}

export const noUnusedCapturingGroupRule: RuleModule = {
  meta: {
    docs: 'Flags regex literals with unused capturing groups (context-aware)',
    recommended: false,
  },
  check(content, ctx) {
    return findIssues(content, ctx)
  },
}
