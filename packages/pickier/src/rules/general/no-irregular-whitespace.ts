import type { RuleModule } from '../../types'
import { transformCodeRegions } from '../../lexer'

const IRREGULAR_WHITESPACE_RE = /[\u00A0\u1680\u180E\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]/g
const IRREGULAR_NON_BOM_RE = /[\u00A0\u1680\u180E\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g

const CHAR_NAMES: Record<number, string> = {
  0x00A0: 'NO-BREAK SPACE',
  0x1680: 'OGHAM SPACE MARK',
  0x180E: 'MONGOLIAN VOWEL SEPARATOR',
  0x2000: 'EN QUAD',
  0x2001: 'EM QUAD',
  0x2002: 'EN SPACE',
  0x2003: 'EM SPACE',
  0x2004: 'THREE-PER-EM SPACE',
  0x2005: 'FOUR-PER-EM SPACE',
  0x2006: 'SIX-PER-EM SPACE',
  0x2007: 'FIGURE SPACE',
  0x2008: 'PUNCTUATION SPACE',
  0x2009: 'THIN SPACE',
  0x200A: 'HAIR SPACE',
  0x2028: 'LINE SEPARATOR',
  0x2029: 'PARAGRAPH SEPARATOR',
  0x202F: 'NARROW NO-BREAK SPACE',
  0x205F: 'MEDIUM MATHEMATICAL SPACE',
  0x3000: 'IDEOGRAPHIC SPACE',
  0xFEFF: 'ZERO WIDTH NO-BREAK SPACE',
}

export const noIrregularWhitespaceRule: RuleModule = {
  meta: {
    docs: 'Disallow irregular whitespace characters that may cause issues in code',
  },
  check: (text, ctx) => {
    const issues: ReturnType<RuleModule['check']> = []
    const lines = text.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      let match: RegExpExecArray | null

      // Reset regex for each line
      IRREGULAR_WHITESPACE_RE.lastIndex = 0

      // Find all irregular whitespace in this line
      // eslint-disable-next-line no-cond-assign
      while ((match = IRREGULAR_WHITESPACE_RE.exec(line)) !== null) {
        const char = match[0]
        const charCode = char.charCodeAt(0)
        const charName = CHAR_NAMES[charCode] || 'irregular whitespace'

        issues.push({
          filePath: ctx.filePath,
          line: i + 1,
          column: match.index + 1,
          ruleId: 'no-irregular-whitespace',
          message: `Irregular whitespace detected: ${charName} (U+${charCode.toString(16).toUpperCase().padStart(4, '0')})`,
          severity: 'error',
          help: 'Replace irregular whitespace with regular spaces or tabs',
        })
      }
    }

    return issues
  },
  fix: (text) => {
    // Strip UTF-8 BOM at start of file and replace irregular whitespace in code regions only
    const withoutLeadingBom = text.startsWith('\uFEFF') ? text.slice(1) : text
    return transformCodeRegions(withoutLeadingBom, slice =>
      slice.replace(/\uFEFF/g, '').replace(IRREGULAR_NON_BOM_RE, ' '),
    )
  },
}
