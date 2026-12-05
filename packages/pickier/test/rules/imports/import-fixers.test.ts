import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { importDedupeRule } from '../../../src/rules/imports/import-dedupe'
import { sortNamedImportsRule } from '../../../src/rules/sort/named-imports'

const ctx = { filePath: '/test/app.ts', config: defaultConfig }

describe('import-dedupe and sort-named-imports fixers', () => {
  test('import-dedupe auto-fixes duplicate named imports', () => {
    const src = `import { foo, bar, foo, baz as b } from './mod'\nexport const x = [foo, bar, b]\n`
    expect(importDedupeRule.check(src, ctx)).toHaveLength(1)
    const fixed = importDedupeRule.fix!(src, ctx)
    expect(fixed).toBe(`import { foo, bar, baz as b } from './mod'\nexport const x = [foo, bar, b]\n`)
    expect(importDedupeRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('sort-named-imports auto-fixes unsorted named imports', () => {
    const src = `import { zeta, alpha, Beta as B } from './mod'\nexport const x = [zeta, alpha, B]\n`
    expect(sortNamedImportsRule.check(src, ctx)).toHaveLength(1)
    const fixed = sortNamedImportsRule.fix!(src, ctx)
    expect(fixed).toBe(`import { alpha, Beta as B, zeta } from './mod'\nexport const x = [zeta, alpha, B]\n`)
    expect(sortNamedImportsRule.check(fixed, ctx)).toHaveLength(0)
  })
})
