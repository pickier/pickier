import type { LintIssue, RuleModule } from '../../types'

interface FenceBlock {
  openIdx: number
  closeIdx: number // -1 if unclosed
  char: '`' | '~'
  len: number
}

function findFenceBlocks(lines: string[]): FenceBlock[] {
  const blocks: FenceBlock[] = []
  let active: FenceBlock | null = null
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (active === null) {
      const open = trimmed.match(/^(`{3,}|~{3,})(.*)$/)
      if (open) {
        const ch = open[1][0] as '`' | '~'
        if (ch === '`' && open[2].includes('`'))
          continue
        active = { openIdx: i, closeIdx: -1, char: ch, len: open[1].length }
      }
    }
    else {
      const close = trimmed.match(/^(`{3,}|~{3,})\s*$/)
      if (close && close[1][0] === active.char && close[1].length >= active.len) {
        active.closeIdx = i
        blocks.push(active)
        active = null
      }
    }
  }
  if (active !== null)
    blocks.push(active)
  return blocks
}

function blockContainsCharRun(lines: string[], block: FenceBlock, ch: '`' | '~'): boolean {
  const needle = ch.repeat(3)
  const end = block.closeIdx === -1 ? lines.length : block.closeIdx
  for (let i = block.openIdx + 1; i < end; i++) {
    if (lines[i].includes(needle))
      return true
  }
  return false
}

/**
 * MD048 - Code fence style
 */
export const codeFenceStyleRule: RuleModule = {
  meta: {
    docs: 'Code fence style should be consistent (backtick or tilde)',
  },
  check: (text, ctx) => {
    const issues: LintIssue[] = []
    const lines = text.split(/\r?\n/)
    const blocks = findFenceBlocks(lines)

    const options = (ctx.options as { style?: 'backtick' | 'tilde' | 'consistent' }) || {}
    const style = options.style || 'consistent'

    let detectedStyle: 'backtick' | 'tilde' | null = null

    for (const block of blocks) {
      const fenceStyle: 'backtick' | 'tilde' = block.char === '`' ? 'backtick' : 'tilde'
      const targetChar: '`' | '~' | null = style === 'backtick'
        ? '`'
        : style === 'tilde'
          ? '~'
          : (detectedStyle === 'backtick' ? '`' : detectedStyle === 'tilde' ? '~' : null)

      // Skip alternate-character wrapper blocks that intentionally wrap inner fences of targetChar
      if (targetChar && block.char !== targetChar && blockContainsCharRun(lines, block, targetChar))
        continue

      const lineIndices = block.closeIdx !== -1 ? [block.openIdx, block.closeIdx] : [block.openIdx]
      if (style === 'backtick' || style === 'tilde') {
        if (fenceStyle !== style) {
          for (const idx of lineIndices) {
            issues.push({
              filePath: ctx.filePath,
              line: idx + 1,
              column: 1,
              ruleId: 'markdown/code-fence-style',
              message: style === 'tilde' ? 'Expected tilde (~~~) code fence' : 'Expected backtick (```) code fence',
              severity: 'error',
            })
          }
        }
      }
      else if (style === 'consistent') {
        if (detectedStyle === null) {
          detectedStyle = fenceStyle
        }
        else if (detectedStyle !== fenceStyle) {
          for (const idx of lineIndices) {
            issues.push({
              filePath: ctx.filePath,
              line: idx + 1,
              column: 1,
              ruleId: 'markdown/code-fence-style',
              message: 'Code fence style should be consistent throughout document',
              severity: 'error',
            })
          }
        }
      }
    }

    return issues
  },
  fix: (text, ctx) => {
    const options = (ctx.options as { style?: 'backtick' | 'tilde' | 'consistent' }) || {}
    const style = options.style || 'consistent'
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(/\r?\n/)
    const blocks = findFenceBlocks(lines)
    if (blocks.length === 0)
      return text

    let targetStyle: 'backtick' | 'tilde' = 'backtick'
    if (style === 'backtick' || style === 'tilde') {
      targetStyle = style
    }
    else {
      targetStyle = blocks[0]!.char === '`' ? 'backtick' : 'tilde'
    }

    const targetChar: '`' | '~' = targetStyle === 'backtick' ? '`' : '~'
    const sourceRun = targetStyle === 'backtick' ? /^(\s*)(~{3,})(.*)$/ : /^(\s*)(`{3,})(.*)$/
    const out = [...lines]
    let changed = false

    for (const block of blocks) {
      if (block.char === targetChar)
        continue
      // Never convert an outer fence that wraps inner fences of `targetChar` (would break nesting)
      if (blockContainsCharRun(lines, block, targetChar))
        continue
      out[block.openIdx] = out[block.openIdx].replace(sourceRun, (_m, ws, run, rest) => `${ws}${targetChar.repeat(run.length)}${rest}`)
      if (block.closeIdx !== -1)
        out[block.closeIdx] = out[block.closeIdx].replace(sourceRun, (_m, ws, run, rest) => `${ws}${targetChar.repeat(run.length)}${rest}`)
      changed = true
    }

    return changed ? out.join(eol) : text
  },
}
