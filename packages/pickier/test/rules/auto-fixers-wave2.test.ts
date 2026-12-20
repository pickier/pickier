import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { noRegexSpaces } from '../../src/rules/general/no-regex-spaces'
import { noReversedLinksRule } from '../../src/rules/markdown/no-reversed-links'
import { noSpaceInLinksRule } from '../../src/rules/markdown/no-space-in-links'
import { noUselessLazy } from '../../src/rules/regexp/no-useless-lazy'
import { braceStyle } from '../../src/rules/style/brace-style'
import { noMixedSpacesAndTabsRule } from '../../src/rules/style/no-mixed-spaces-and-tabs'
import { topLevelFunctionRule } from '../../src/rules/style/top-level-function'

const ctx = { filePath: 'test.ts', config: defaultConfig }

describe('style/no-mixed-spaces-and-tabs fixer', () => {
  it('converts mixed leading indentation to spaces by default and is idempotent', () => {
    const src = 'function f() {\n\t  const a = 1\n  \tconst b = 2\n}\n'
    const fixed = noMixedSpacesAndTabsRule.fix!(src, ctx)
    expect(fixed).toBe('function f() {\n    const a = 1\n    const b = 2\n}\n')
    expect(noMixedSpacesAndTabsRule.check(fixed, ctx)).toEqual([])
    expect(noMixedSpacesAndTabsRule.fix!(fixed, ctx)).toBe(fixed)
  })

  it('converts mixed leading indentation to tabs when indentStyle is tabs', () => {
    const tabCtx = {
      filePath: 'test.ts',
      config: { ...defaultConfig, format: { ...defaultConfig.format, indentStyle: 'tabs' as const, indent: 2 } },
    }
    const src = '\t  const a = 1\n'
    const fixed = noMixedSpacesAndTabsRule.fix!(src, tabCtx)
    expect(fixed).toBe('\t\tconst a = 1\n')
    expect(noMixedSpacesAndTabsRule.check(fixed, tabCtx)).toEqual([])
  })
})

describe('style/brace-style fixer', () => {
  it('moves closing brace followed by else/catch/finally onto separate lines', () => {
    const src = 'if (a) {\n  run()\n} else {\n  other()\n}\n'
    const fixed = braceStyle.fix!(src, ctx)
    expect(fixed).toBe('if (a) {\n  run()\n}\nelse {\n  other()\n}\n')
    expect(braceStyle.check(fixed, ctx)).toEqual([])
    expect(braceStyle.fix!(fixed, ctx)).toBe(fixed)
  })

  it('moves standalone opening brace onto previous statement line', () => {
    const src = 'function demo()\n{\n  return 1\n}\n'
    const fixed = braceStyle.fix!(src, ctx)
    expect(fixed).toBe('function demo() {\n  return 1\n}\n')
    expect(braceStyle.check(fixed, ctx)).toEqual([])
  })

  it('does not touch braces inside strings or standalone comment-preceded blocks', () => {
    const src = 'const s = \'} else {\'\n// standalone\n{\n  const x = 1\n}\n'
    expect(braceStyle.fix!(src, ctx)).toBe(src)
  })
})

describe('general/no-regex-spaces fixer', () => {
  it('replaces multiple consecutive spaces with equivalent quantifiers', () => {
    const src = 'const a = /foo   bar/g\nconst b = /x  +y/\nconst c = /z   *w/\nconst d = new RegExp(\'hello    world\')\n'
    const fixed = noRegexSpaces.fix!(src, ctx)
    expect(fixed).toBe('const a = /foo {3}bar/g\nconst b = /x {2,}y/\nconst c = /z {2,}w/\nconst d = new RegExp(\'hello {4}world\')\n')
    expect(noRegexSpaces.check(fixed, ctx)).toEqual([])
    expect(noRegexSpaces.fix!(fixed, ctx)).toBe(fixed)
  })

  it('preserves spaces inside character classes and ordinary strings', () => {
    const src = 'const s = \'/not   a   regex/\'\nconst r = /[   ]/\n'
    expect(noRegexSpaces.fix!(src, ctx)).toBe(src)
  })
})

const mdCtx = { filePath: 'README.md', config: defaultConfig }

describe('markdown/no-reversed-links fixer', () => {
  it('swaps reversed links while leaving fenced and inline code untouched', () => {
    const src = 'See (Docs)[https://example.com] and `(code)[keep]`.\n```ts\nconst x = fn(a)[b]\n```\n'
    const fixed = noReversedLinksRule.fix!(src, mdCtx)
    expect(fixed).toBe('See [Docs](https://example.com) and `(code)[keep]`.\n```ts\nconst x = fn(a)[b]\n```\n')
    expect(noReversedLinksRule.check(fixed, mdCtx)).toEqual([])
    expect(noReversedLinksRule.fix!(fixed, mdCtx)).toBe(fixed)
  })
})

describe('markdown/no-space-in-links fixer', () => {
  it('trims leading and trailing spaces in link text while preserving code spans', () => {
    const src = 'Check [ docs ](https://example.com), [ `code` ](url), [`ok`](url), and `[ keep ](url)`.\n'
    const fixed = noSpaceInLinksRule.fix!(src, mdCtx)
    expect(fixed).toBe('Check [docs](https://example.com), [`code`](url), [`ok`](url), and `[ keep ](url)`.\n')
    expect(noSpaceInLinksRule.check(fixed, mdCtx)).toEqual([])
    expect(noSpaceInLinksRule.fix!(fixed, mdCtx)).toBe(fixed)
  })
})

describe('regexp/no-useless-lazy fixer', () => {
  it('removes useless lazy quantifiers before $ while preserving trailing lazy quantifiers without $', () => {
    const src = 'const a = /foo+?$/\nconst b = /bar*?/\n'
    const fixed = noUselessLazy.fix!(src, ctx)
    expect(fixed).toBe('const a = /foo+$/\nconst b = /bar*?/\n')
    expect(noUselessLazy.check('const a = /foo+$/\n', ctx)).toEqual([])
    expect(noUselessLazy.fix!(fixed, ctx)).toBe(fixed)
    expect(noUselessLazy.fix!('const s = \'/not+?$/\'\n', ctx)).toBe('const s = \'/not+?$/\'\n')
  })
})

describe('style/top-level-function fixer', () => {
  it('converts safe top-level block arrow and function expressions to function declarations', () => {
    const src = 'const add = (a, b) => {\n  return a + b\n}\nconst mul = function(x, y) {\n  return x * y\n}\n'
    const fixed = topLevelFunctionRule.fix!(src, ctx)
    expect(fixed).toBe('function add(a, b) {\n  return a + b\n}\nfunction mul(x, y) {\n  return x * y\n}\n')
    expect(topLevelFunctionRule.check(fixed, ctx)).toEqual([])
    expect(topLevelFunctionRule.fix!(fixed, ctx)).toBe(fixed)
  })

  it('skips arrows that capture lexical this', () => {
    const src = 'const bound = () => {\n  return this.value\n}\n'
    expect(topLevelFunctionRule.fix!(src, ctx)).toBe(src)
  })
})
