import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines, replaceOutsideInlineCode } from './_fence-tracking'

const RAW_URL_RE = /https?:\/\/[^\s<>`)\]"']+/g

function findBareUrlsInSegment(segment: string): Array<{ start: number, end: number, url: string }> {
  const results: Array<{ start: number, end: number, url: string }> = []
  RAW_URL_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = RAW_URL_RE.exec(segment)) !== null) {
    const start = m.index
    const rawUrl = m[0]
    const end = start + rawUrl.length
    const prev = start > 0 ? segment[start - 1] : ''
    const next = end < segment.length ? segment[end] : ''

    // Skip autolinks `<https://...>`, markdown links `[text](https://...)`, and HTML attributes `href="https://..."`
    if (prev === '<' || prev === '=' || prev === '"' || prev === '\'')
      continue
    if (prev === '(' && start >= 2 && segment[start - 2] === ']')
      continue
    if (next === '>' && prev === '<')
      continue
    if ((next === '"' || next === '\'') && prev === next)
      continue

    // Trim trailing sentence punctuation (`https://example.com.` -> `https://example.com`)
    let trimmedEnd = end
    while (trimmedEnd > start && /[.,;:!?]/.test(segment[trimmedEnd - 1]))
      trimmedEnd--
    const url = segment.slice(start, trimmedEnd)
    if (url.length <= 'https://'.length)
      continue
    results.push({ start, end: trimmedEnd, url })
  }
  return results
}

function advanceHtmlCommentState(line: string, inComment: boolean): { nextInComment: boolean, maskedLine: string } {
  let state = inComment
  let out = ''
  let i = 0
  while (i < line.length) {
    if (state) {
      const end = line.indexOf('-->', i)
      if (end === -1) {
        out += ' '.repeat(line.length - i)
        return { nextInComment: true, maskedLine: out }
      }
      out += ' '.repeat(end + 3 - i)
      i = end + 3
      state = false
    }
    else {
      const start = line.indexOf('<!--', i)
      if (start === -1) {
        out += line.slice(i)
        return { nextInComment: false, maskedLine: out }
      }
      out += line.slice(i, start)
      i = start
      state = true
    }
  }
  return { nextInComment: state, maskedLine: out }
}

/**
 * MD034 - Bare URL used
 */
export const noBareUrlsRule: RuleModule = {
  meta: {
    docs: 'Bare URLs should be wrapped in angle brackets',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)
    let inHtmlComment = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (codeLines.has(i))
        continue

      const { nextInComment, maskedLine } = advanceHtmlCommentState(line, inHtmlComment)
      inHtmlComment = nextInComment
      if (!maskedLine.trim())
        continue

      // Skip reference link definition lines: [label]: url
      if (/^\[(?:[^\]]+)\]:\s*\S+/.test(maskedLine))
        continue

      // Strip inline code spans before checking
      const stripped = maskedLine.replace(/`[^`]+`/g, m => ' '.repeat(m.length))
      for (const hit of findBareUrlsInSegment(stripped)) {
        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: hit.start + 1,
          ruleId: 'markdown/no-bare-urls',
          message: 'Bare URL used. Wrap in angle brackets: <url>',
          severity: 'error',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)
    let inHtmlComment = false
    const fixedLines = lines.map((line, i) => {
      if (codeLines.has(i))
        return line

      const hadComment = inHtmlComment || line.includes('<!--')
      const { nextInComment, maskedLine } = advanceHtmlCommentState(line, inHtmlComment)
      inHtmlComment = nextInComment
      if (hadComment && !maskedLine.includes('http'))
        return line

      // Skip reference link definition lines
      if (/^\[(?:[^\]]+)\]:\s*\S+/.test(line))
        return line

      // Only rewrite outside inline code spans (and outside HTML comments)
      if (hadComment)
        return line

      return replaceOutsideInlineCode(line, (segment) => {
        const hits = findBareUrlsInSegment(segment)
        if (hits.length === 0)
          return segment
        let out = segment
        for (let k = hits.length - 1; k >= 0; k--) {
          const { start, end, url } = hits[k]!
          out = `${out.slice(0, start)}<${url}>${out.slice(end)}`
        }
        return out
      })
    })
    return fixedLines.join(eol)
  },
}
