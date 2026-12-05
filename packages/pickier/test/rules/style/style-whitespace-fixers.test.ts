import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText } from '../../../src/linter'
import { noMultiSpaces } from '../../../src/rules/style/no-multi-spaces'
import { noMultipleEmptyLines } from '../../../src/rules/style/no-multiple-empty-lines'
import { noTrailingSpaces } from '../../../src/rules/style/no-trailing-spaces'

const ctx = { filePath: 'sample.ts', config: defaultConfig }

describe('style whitespace auto-fixers', () => {
  it('style/no-trailing-spaces strips trailing spaces and tabs idempotently', () => {
    const src = 'const a = 1   \nconst b = 2\t\nexport { a, b }\n'
    expect(noTrailingSpaces.check(src, ctx).length).toBe(2)
    const fixed = noTrailingSpaces.fix!(src, ctx)
    expect(fixed).toBe('const a = 1\nconst b = 2\nexport { a, b }\n')
    expect(noTrailingSpaces.check(fixed, ctx).length).toBe(0)
    expect(noTrailingSpaces.fix!(fixed, ctx)).toBe(fixed)
  })

  it('style/no-multiple-empty-lines collapses consecutive blank lines to at most 1', () => {
    const src = 'const a = 1\n\n\n\nconst b = 2\n\n\n'
    expect(noMultipleEmptyLines.check(src, ctx).length).toBeGreaterThan(0)
    const fixed = noMultipleEmptyLines.fix!(src, ctx)
    expect(fixed).toBe('const a = 1\n\nconst b = 2\n')
    expect(noMultipleEmptyLines.check(fixed, ctx).length).toBe(0)
    expect(noMultipleEmptyLines.fix!(fixed, ctx)).toBe(fixed)
  })

  it('style/no-multi-spaces collapses extra spaces in code while preserving indent, strings, and comments', () => {
    const src = [
      '  const x  =   1',
      '  const msg = \'hello   world\'',
      '  // comment   with   spaces',
      '  export { x,  msg }',
      '',
    ].join('\n')

    expect(noMultiSpaces.check(src, ctx).length).toBeGreaterThanOrEqual(2)
    const fixed = noMultiSpaces.fix!(src, ctx)
    expect(fixed).toBe([
      '  const x = 1',
      '  const msg = \'hello   world\'',
      '  // comment   with   spaces',
      '  export { x, msg }',
      '',
    ].join('\n'))
    expect(noMultiSpaces.check(fixed, ctx).length).toBe(0)
    expect(noMultiSpaces.fix!(fixed, ctx)).toBe(fixed)
  })

  it('fixText resolves all three whitespace rules end-to-end and protects template literals', async () => {
    const cfg = {
      ...defaultConfig,
      pluginRules: {
        ...defaultConfig.pluginRules,
        'style/no-trailing-spaces': 'error' as const,
        'style/no-multiple-empty-lines': 'error' as const,
        'style/no-multi-spaces': 'warn' as const,
      },
    }
    const src = 'export const x  =  1   \n\n\nexport const tpl = `line1   \n\n\nline2`\n'
    const fixed = fixText(src, cfg, 'demo.ts')
    expect(fixed).toBe('export const x = 1\n\nexport const tpl = `line1   \n\n\nline2`\n')
    const afterIssues = await lintText(fixed, cfg, 'demo.ts')
    expect(afterIssues.filter(i => i.line === 1)).toHaveLength(0)
  })
})
