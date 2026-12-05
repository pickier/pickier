import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText } from '../../../src/linter'

describe('yaml plugin rules', () => {
  test('yaml/no-duplicate-keys catches duplicate keys in same mapping while allowing distinct list items and documents', async () => {
    const dup = 'name: app\nport: 3000\nname: other\n'
    const issues = await lintText(dup, defaultConfig, '/test/config.yml')
    const dupes = issues.filter(i => i.ruleId === 'yaml/no-duplicate-keys')
    expect(dupes).toHaveLength(1)
    expect(dupes[0]!.line).toBe(3)

    const listItems = 'items:\n  - name: one\n    port: 1\n  - name: two\n    port: 2\n'
    expect((await lintText(listItems, defaultConfig, '/test/list.yml')).filter(i => i.ruleId === 'yaml/no-duplicate-keys')).toHaveLength(0)

    const multiDoc = 'name: first\n---\nname: second\n'
    expect((await lintText(multiDoc, defaultConfig, '/test/multi.yaml')).filter(i => i.ruleId === 'yaml/no-duplicate-keys')).toHaveLength(0)
  })

  test('yaml/no-tabs flags and fixes leading tabs', async () => {
    const tabbed = 'root:\n\tchild: 1\n'
    const issues = await lintText(tabbed, defaultConfig, '/test/bad.yml')
    expect(issues.some(i => i.ruleId === 'yaml/no-tabs')).toBe(true)

    const fixed = fixText(tabbed, defaultConfig, '/test/bad.yml')
    expect(fixed).toBe('root:\n  child: 1\n')
    expect(await lintText(fixed, defaultConfig, '/test/bad.yml')).toHaveLength(0)
  })

  test('yaml/no-trailing-spaces flags and trims trailing spaces while preserving block scalars', async () => {
    const src = 'name: app   \nscript: |\n  keep trailing  \nport: 3000  \n'
    const issues = (await lintText(src, defaultConfig, '/test/ci.yml')).filter(i => i.ruleId === 'yaml/no-trailing-spaces')
    expect(issues.map(i => i.line)).toEqual([1, 4])

    const fixed = fixText(src, defaultConfig, '/test/ci.yml')
    expect(fixed).toBe('name: app\nscript: |\n  keep trailing  \nport: 3000\n')
  })

  test('yaml/valid-yaml catches syntax errors', async () => {
    const broken = 'a: [1, 2\n'
    const issues = await lintText(broken, defaultConfig, '/test/broken.yml')
    expect(issues.some(i => i.ruleId === 'yaml/valid-yaml')).toBe(true)
  })
})
