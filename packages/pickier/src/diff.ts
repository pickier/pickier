interface DiffOp {
  type: 'equal' | 'delete' | 'insert'
  line: string
  oldLine: number
  newLine: number
}

/**
 * Compute a line-level diff using longest common subsequence on the trimmed
 * changed slice (skipping common prefix/suffix for O(N) speed on large files).
 */
function computeLineDiff(beforeLines: string[], afterLines: string[]): DiffOp[] {
  let prefix = 0
  const minLen = Math.min(beforeLines.length, afterLines.length)
  while (prefix < minLen && beforeLines[prefix] === afterLines[prefix])
    prefix++

  let suffix = 0
  while (
    suffix < (minLen - prefix)
    && beforeLines[beforeLines.length - 1 - suffix] === afterLines[afterLines.length - 1 - suffix]
  ) {
    suffix++
  }

  const ops: DiffOp[] = []
  for (let i = 0; i < prefix; i++)
    ops.push({ type: 'equal', line: beforeLines[i]!, oldLine: i + 1, newLine: i + 1 })

  const midA = beforeLines.slice(prefix, beforeLines.length - suffix)
  const midB = afterLines.slice(prefix, afterLines.length - suffix)

  // Guard DP memory on huge completely rewritten files: emit direct delete+insert
  if (midA.length * midB.length > 250_000) {
    for (let i = 0; i < midA.length; i++)
      ops.push({ type: 'delete', line: midA[i]!, oldLine: prefix + i + 1, newLine: prefix + 1 })
    for (let j = 0; j < midB.length; j++)
      ops.push({ type: 'insert', line: midB[j]!, oldLine: prefix + midA.length + 1, newLine: prefix + j + 1 })
  }
  else {
    const m = midA.length
    const n = midB.length
    const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1))
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j])
          dp[i]![j] = dp[i + 1]![j + 1]! + 1
        else
          dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
      }
    }

    let i = 0
    let j = 0
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        ops.push({ type: 'equal', line: midA[i]!, oldLine: prefix + i + 1, newLine: prefix + j + 1 })
        i++
        j++
      }
      else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
        ops.push({ type: 'delete', line: midA[i]!, oldLine: prefix + i + 1, newLine: prefix + j + 1 })
        i++
      }
      else {
        ops.push({ type: 'insert', line: midB[j]!, oldLine: prefix + i + 1, newLine: prefix + j + 1 })
        j++
      }
    }
    while (i < m) {
      ops.push({ type: 'delete', line: midA[i]!, oldLine: prefix + i + 1, newLine: prefix + j + 1 })
      i++
    }
    while (j < n) {
      ops.push({ type: 'insert', line: midB[j]!, oldLine: prefix + i + 1, newLine: prefix + j + 1 })
      j++
    }
  }

  const tailOldStart = beforeLines.length - suffix
  const tailNewStart = afterLines.length - suffix
  for (let k = 0; k < suffix; k++) {
    ops.push({
      type: 'equal',
      line: beforeLines[tailOldStart + k]!,
      oldLine: tailOldStart + k + 1,
      newLine: tailNewStart + k + 1,
    })
  }

  return ops
}

/**
 * Format a standard unified diff (compatible with `git apply` / `patch`)
 * between `before` and `after` for `displayPath`. Returns `''` if identical.
 */
export function formatUnifiedDiff(
  displayPath: string,
  before: string,
  after: string,
  contextLines = 3,
): string {
  if (before === after)
    return ''

  const beforeHasTrailingNewline = before.endsWith('\n')
  const afterHasTrailingNewline = after.endsWith('\n')
  const beforeHasCrLf = before.includes('\r\n')
  const afterHasCrLf = after.includes('\r\n')
  const normBefore = before.replace(/\r\n/g, '\n')
  const normAfter = after.replace(/\r\n/g, '\n')
  const beforeLines = normBefore === '' ? [] : normBefore.split('\n')
  const afterLines = normAfter === '' ? [] : normAfter.split('\n')
  if (beforeLines.length > 0 && beforeLines[beforeLines.length - 1] === '')
    beforeLines.pop()
  if (afterLines.length > 0 && afterLines[afterLines.length - 1] === '')
    afterLines.pop()

  const ops = computeLineDiff(beforeLines, afterLines)
  const changeIndexes: number[] = []
  for (let i = 0; i < ops.length; i++) {
    if (ops[i]!.type !== 'equal')
      changeIndexes.push(i)
  }
  const trailingNewlineChanged = beforeHasTrailingNewline !== afterHasTrailingNewline
  const eolStyleChanged = !trailingNewlineChanged && changeIndexes.length === 0 && beforeHasCrLf !== afterHasCrLf
  if (changeIndexes.length === 0) {
    if (!trailingNewlineChanged && !eolStyleChanged)
      return ''
    const normPath = displayPath.replace(/\\/g, '/')
    if (trailingNewlineChanged && beforeLines.length > 0) {
      const lastLineNum = beforeLines.length
      const lastLine = beforeLines[lastLineNum - 1]!
      const out = [
        `--- a/${normPath}`,
        `+++ b/${normPath}`,
        `@@ -${lastLineNum},1 +${lastLineNum},1 @@`,
        `-${lastLine}`,
        ...(beforeHasTrailingNewline ? [] : ['\\ No newline at end of file']),
        `+${lastLine}`,
        ...(afterHasTrailingNewline ? [] : ['\\ No newline at end of file']),
      ]
      return `${out.join('\n')}\n`
    }
    // Line-ending-only change (CRLF <-> LF)
    const count = beforeLines.length
    const out = [
      `--- a/${normPath}`,
      `+++ b/${normPath}`,
      `@@ -1,${count} +1,${count} @@`,
      ...beforeLines.map(l => `-${l}${beforeHasCrLf ? '\\r' : ''}`),
      ...afterLines.map(l => `+${l}${afterHasCrLf ? '\\r' : ''}`),
    ]
    return `${out.join('\n')}\n`
  }

  // Group changes into hunks separated by more than 2 * contextLines equal lines
  const hunks: Array<{ start: number, end: number }> = []
  let hStart = Math.max(0, changeIndexes[0]! - contextLines)
  let hEnd = Math.min(ops.length - 1, changeIndexes[0]! + contextLines)

  for (let k = 1; k < changeIndexes.length; k++) {
    const idx = changeIndexes[k]!
    const nextStart = Math.max(0, idx - contextLines)
    const nextEnd = Math.min(ops.length - 1, idx + contextLines)
    if (nextStart <= hEnd + 1) {
      hEnd = nextEnd
    }
    else {
      hunks.push({ start: hStart, end: hEnd })
      hStart = nextStart
      hEnd = nextEnd
    }
  }
  hunks.push({ start: hStart, end: hEnd })

  const normPath = displayPath.replace(/\\/g, '/')
  const out: string[] = [
    `--- a/${normPath}`,
    `+++ b/${normPath}`,
  ]

  for (const hunk of hunks) {
    const slice = ops.slice(hunk.start, hunk.end + 1)
    let oldCount = 0
    let newCount = 0
    for (const op of slice) {
      if (op.type !== 'insert') oldCount++
      if (op.type !== 'delete') newCount++
    }
    const firstOp = slice[0]!
    const oldStart = oldCount === 0 ? Math.max(0, firstOp.oldLine - 1) : firstOp.oldLine
    const newStart = newCount === 0 ? Math.max(0, firstOp.newLine - 1) : firstOp.newLine
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`)
    for (const op of slice) {
      if (op.type === 'equal') {
        out.push(` ${op.line}`)
      }
      else if (op.type === 'delete') {
        out.push(`-${op.line}`)
        if (!beforeHasTrailingNewline && op.oldLine === beforeLines.length)
          out.push('\\ No newline at end of file')
      }
      else {
        out.push(`+${op.line}`)
        if (!afterHasTrailingNewline && op.newLine === afterLines.length)
          out.push('\\ No newline at end of file')
      }
    }
  }

  return `${out.join('\n')}\n`
}
