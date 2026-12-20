import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { noUnusedVarsRule } from '../../src/rules/general/no-unused-vars'
import { preferConstRule } from '../../src/rules/general/prefer-const'
import { firstRule } from '../../src/rules/imports/first'
import { importDedupeRule } from '../../src/rules/imports/import-dedupe'
import { noDuplicateImportsRule } from '../../src/rules/imports/no-duplicate-imports'
import { noSuperLinearBacktrackingRule } from '../../src/rules/regexp/no-super-linear-backtracking'
import { noUnusedCapturingGroupRule } from '../../src/rules/regexp/no-unused-capturing-group'
import { noUselessLazy } from '../../src/rules/regexp/no-useless-lazy'
import { sortExportsRule } from '../../src/rules/sort/exports'
import { sortImportsRule } from '../../src/rules/sort/imports'
import { braceStyle } from '../../src/rules/style/brace-style'
import { noTopLevelAwaitRule } from '../../src/rules/ts/no-top-level-await'

const ctx = { filePath: 'test.ts', config: defaultConfig }

describe('default JS/TS/regexp/import/sort rule regressions', () => {
  it('prefer-const handles $-prefixed names and does not treat === as reassignment', () => {
    const reassignedDollar = 'let $count = 0\n$count = 1\nexport const out = $count\n'
    expect(preferConstRule.check(reassignedDollar, ctx)).toEqual([])
    expect(preferConstRule.fix!(reassignedDollar, ctx)).toBe(reassignedDollar)

    const comparedOnly = 'let x = 1\nif (x === 2) {}\n'
    expect(preferConstRule.check(comparedOnly, ctx)).toHaveLength(1)
    expect(preferConstRule.fix!(comparedOnly, ctx)).toContain('const x = 1')
  })

  it('no-unused-vars recognizes $-prefixed vars and scopes param rename to param list', () => {
    const usedDollar = 'const $foo = 1\nexport const bar = $foo + 1\n'
    expect(noUnusedVarsRule.check(usedDollar, ctx)).toEqual([])

    const sameLineCall = 'use(x); const f = (x: number) => {\n  return 1\n}\nexport const g = f\n'
    const fixed = noUnusedVarsRule.fix!(sameLineCall, ctx)
    expect(fixed).toBe('use(x); const f = (_x: number) => {\n  return 1\n}\nexport const g = f\n')
  })

  it('regexp/no-useless-lazy fixer preserves trailing lazy quantifiers without $', () => {
    expect(noUselessLazy.fix!('const r = /a+?/\n', ctx)).toBe('const r = /a+?/\n')
    expect(noUselessLazy.fix!('const r = /a+?$/\n', ctx)).toBe('const r = /a+$/\n')
  })

  it('regexp/no-super-linear-backtracking preserves char-class and space separators', () => {
    expect(noSuperLinearBacktrackingRule.check('const a = /^.*[,;]\\s*/\nconst b = /.* .*/\n', ctx)).toEqual([])
  })

  it('regexp/no-unused-capturing-group supports d flag, named backrefs, and TS annotations', () => {
    expect(noUnusedCapturingGroupRule.check('if (/(x)/d.test(s)) {}\n', ctx)).toHaveLength(1)
    expect(noUnusedCapturingGroupRule.check('if (/(?<w>\\w+)-\\k<w>/.test(s)) {}\n', ctx)).toEqual([])
    expect(noUnusedCapturingGroupRule.check('const $re: RegExp = /(x)/\n$re.exec(s)\n', ctx)).toEqual([])
  })

  it('import-dedupe preserves value import over type duplicate and distinct aliases', () => {
    expect(importDedupeRule.check('import { a as b, a as c } from \'x\'\n', ctx)).toEqual([])
    expect(importDedupeRule.fix!('import { type Foo, Foo } from \'x\'\n', ctx)).toBe('import { Foo } from \'x\'\n')
  })

  it('style/brace-style does not merge standalone blocks onto semicolon-less statements', () => {
    const src = 'const x = 1\n{\n  const y = 2\n}\n'
    expect(braceStyle.check(src, ctx)).toEqual([])
    expect(braceStyle.fix!(src, ctx)).toBe(src)
  })

  it('ts/no-top-level-await allows expression-body async arrows and obj.await', () => {
    const src = 'export const fn = async () => await work()\nexport const v = obj.await\n'
    expect(noTopLevelAwaitRule.check(src, ctx)).toEqual([])
  })

  it('sort/imports skips header comments instead of bailing out', () => {
    const src = '// header comment\nimport { b } from \'z\'\nimport { a } from \'a\'\nexport const x = a + b\n'
    expect(sortImportsRule.check(src, ctx)).toHaveLength(1)
  })

  it('sort/exports respects ctx.options and partitionByNewLine: false', () => {
    const src = 'export { b } from \'./b\'\n\nexport { a } from \'./a\'\n'
    const optsCtx = { ...ctx, options: { partitionByNewLine: false } }
    expect(sortExportsRule.check(src, optsCtx)).toHaveLength(1)
  })

  it('imports/first allows multi-line imports and imports/no-duplicate-imports allows type+value split', () => {
    const multi = 'import {\n  a,\n  b,\n} from \'./mod\'\nimport c from \'./c\'\nexport const x = a + b + c\n'
    expect(firstRule.check(multi, ctx)).toEqual([])

    const split = 'import type { Foo } from \'./foo\'\nimport { bar } from \'./foo\'\nexport type T = Foo\nexport const v = bar\n'
    expect(noDuplicateImportsRule.check(split, ctx)).toEqual([])
  })
})
