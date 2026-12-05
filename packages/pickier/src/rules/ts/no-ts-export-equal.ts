import type { RuleModule } from '../../types'
import { maskNonCode, transformCodeRegions } from '../../lexer'

export const noTsExportEqualRule: RuleModule = {
  meta: { docs: 'Disallow `exports =` in TypeScript; prefer ESM export default' },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const ext = ctx.filePath.split('.').pop() || ''
    if (!['ts', 'tsx', 'mts', 'cts', 'd.ts'].includes(ext))
      return issues
    if (!text.includes('exports'))
      return issues

    const lines = maskNonCode(text).split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/\bexports\s*=\s*/)
      if (m) {
        issues.push({ filePath: ctx.filePath, line: i + 1, column: (m.index || 0) + 1, ruleId: 'ts/no-ts-export-equal', message: 'Use ESM `export default` instead of `exports =`', severity: 'error' })
      }
    }

    return issues
  },
  fix: (text, ctx) => {
    const ext = ctx.filePath.split('.').pop() || ''
    if (!['ts', 'tsx', 'mts', 'cts', 'd.ts'].includes(ext) || !text.includes('exports'))
      return text
    return transformCodeRegions(text, (slice, offset) => {
      if (!slice.includes('exports'))
        return slice
      const atLineStart = offset === 0 || text.charCodeAt(offset - 1) === 10
      const re = atLineStart
        ? /(^|\r?\n)([ \t]*)exports\s*=\s*(?:module\.exports\s*=\s*)?/g
        : /(\r?\n)([ \t]*)exports\s*=\s*(?:module\.exports\s*=\s*)?/g
      return slice.replace(re, '$1$2export default ')
    })
  },
}
