import type { LintIssue, RuleModule } from '../../types'
import { getCodeBlockLines } from './_fence-tracking'

/**
 * MD029 - Ordered list item prefix
 */
export const olPrefixRule: RuleModule = {
  meta: {
    docs: 'Ordered list item prefix should follow specified style',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)

    const options = (ctx.options as { style?: 'one' | 'ordered' | 'one_or_ordered' }) || {}
    const style = options.style || 'one_or_ordered'

    let expectedNumber = 1
    let detectedListStyle: 'one' | 'ordered' | null = null
    let itemCountInList = 0
    let sawBlankLine = false

    for (let i = 0; i < lines.length; i++) {
      if (codeLines.has(i))
        continue
      const line = lines[i]

      const match = line.match(/^(\s*)(\d+)\.\s+/)
      if (match) {
        const number = Number.parseInt(match[2], 10)
        // A blank line followed by `1.` starts a new list; a blank line followed
        // by the next sequential number continues a loose ordered list (CommonMark).
        if (sawBlankLine && number === 1 && (style === 'ordered' || detectedListStyle === 'ordered')) {
          expectedNumber = 1
          detectedListStyle = null
          itemCountInList = 0
        }
        sawBlankLine = false
        itemCountInList++

        if (style === 'one') {
          if (number !== 1) {
            issues.push({
              filePath: ctx.filePath,
              line: i + 1,
              column: match[1].length + 1,
              ruleId: 'markdown/ol-prefix',
              message: `Ordered list item prefix should be '1.', found '${number}.'`,
              severity: 'error',
            })
          }
        }
        else if (style === 'ordered') {
          if (number !== expectedNumber) {
            issues.push({
              filePath: ctx.filePath,
              line: i + 1,
              column: match[1].length + 1,
              ruleId: 'markdown/ol-prefix',
              message: `Ordered list item prefix should be '${expectedNumber}.', found '${number}.'`,
              severity: 'error',
            })
          }
        }
        else {
          // one_or_ordered: 1. 1. 1. OR 1. 2. 3. within each list
          if (itemCountInList === 1) {
            if (number !== 1) {
              issues.push({
                filePath: ctx.filePath,
                line: i + 1,
                column: match[1].length + 1,
                ruleId: 'markdown/ol-prefix',
                message: `Ordered list item prefix should be '1.', found '${number}.'`,
                severity: 'error',
              })
            }
          }
          else if (itemCountInList === 2) {
            if (number === 1) {
              detectedListStyle = 'one'
            }
            else if (number === 2) {
              detectedListStyle = 'ordered'
            }
            else {
              detectedListStyle = 'ordered'
              issues.push({
                filePath: ctx.filePath,
                line: i + 1,
                column: match[1].length + 1,
                ruleId: 'markdown/ol-prefix',
                message: `Ordered list item prefix should be '2.', found '${number}.'`,
                severity: 'error',
              })
            }
          }
          else {
            const expected = detectedListStyle === 'one' ? 1 : expectedNumber
            if (number !== expected) {
              issues.push({
                filePath: ctx.filePath,
                line: i + 1,
                column: match[1].length + 1,
                ruleId: 'markdown/ol-prefix',
                message: `Ordered list item prefix should be '${expected}.', found '${number}.'`,
                severity: 'error',
              })
            }
          }
        }

        expectedNumber++
      }
      else if (line.trim().length === 0) {
        sawBlankLine = true
      }
      else if (!/^[ \t]/.test(line)) {
        // Non-indented non-list line (heading, paragraph, HR, etc.) ends the list
        expectedNumber = 1
        detectedListStyle = null
        itemCountInList = 0
        sawBlankLine = false
      }
    }

    return issues
  },
  fix: (text, ctx) => {
    const options = (ctx.options as { style?: 'one' | 'ordered' | 'one_or_ordered' }) || {}
    const style = options.style || 'one_or_ordered'
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    const codeLines = getCodeBlockLines(lines)
    const fixedLines: string[] = []
    let expectedNumber = 1
    let detectedListStyle: 'one' | 'ordered' | null = null
    let itemCountInList = 0
    let sawBlankLine = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (codeLines.has(i)) {
        fixedLines.push(line)
        continue
      }
      const match = line.match(/^(\s*)(\d+)(\.\s+)/)

      if (match) {
        const indent = match[1]
        const number = Number.parseInt(match[2], 10)
        const suffix = match[3]
        if (sawBlankLine && number === 1 && (style === 'ordered' || detectedListStyle === 'ordered')) {
          expectedNumber = 1
          detectedListStyle = null
          itemCountInList = 0
        }
        sawBlankLine = false
        itemCountInList++

        if (style === 'one') {
          fixedLines.push(line.replace(/^(\s*)\d+(\.\s+)/, `${indent}1${suffix}`))
        }
        else if (style === 'ordered') {
          fixedLines.push(line.replace(/^(\s*)\d+(\.\s+)/, `${indent}${expectedNumber}${suffix}`))
        }
        else {
          if (itemCountInList === 1) {
            fixedLines.push(line.replace(/^(\s*)\d+(\.\s+)/, `${indent}1${suffix}`))
          }
          else if (itemCountInList === 2) {
            detectedListStyle = number === 1 ? 'one' : 'ordered'
            const expected = detectedListStyle === 'one' ? 1 : 2
            fixedLines.push(line.replace(/^(\s*)\d+(\.\s+)/, `${indent}${expected}${suffix}`))
          }
          else {
            const expected = detectedListStyle === 'one' ? 1 : expectedNumber
            fixedLines.push(line.replace(/^(\s*)\d+(\.\s+)/, `${indent}${expected}${suffix}`))
          }
        }
        expectedNumber++
      }
      else {
        fixedLines.push(line)
        if (line.trim().length === 0) {
          sawBlankLine = true
        }
        else if (!/^[ \t]/.test(line)) {
          expectedNumber = 1
          detectedListStyle = null
          itemCountInList = 0
          sawBlankLine = false
        }
      }
    }

    return fixedLines.join(eol)
  },
}
