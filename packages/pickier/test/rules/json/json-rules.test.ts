import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText } from '../../../src/linter'

describe('json plugin rules', () => {
  test('json/no-duplicate-keys catches duplicate object keys in .json and .jsonc without false positives across nested scopes', async () => {
    const src = '{\n  "a": 1,\n  "nested": { "a": 2 },\n  "a": 3\n}\n'
    const issues = await lintText(src, defaultConfig, '/test/config.json')
    const dupes = issues.filter(i => i.ruleId === 'json/no-duplicate-keys')
    expect(dupes).toHaveLength(1)
    expect(dupes[0]!.line).toBe(4)

    const jsonc = '{\n  // comment\n  "x": 1,\n  "x": 2\n}\n'
    const jsoncIssues = await lintText(jsonc, defaultConfig, '/test/settings.jsonc')
    expect(jsoncIssues.filter(i => i.ruleId === 'json/no-duplicate-keys')).toHaveLength(1)
  })

  test('json/no-trailing-comma flags and auto-fixes strict .json while allowing .jsonc and tsconfig.json', async () => {
    const bad = '{\n  "a": 1,\n}\n'
    const issues = await lintText(bad, defaultConfig, '/test/data.json')
    expect(issues.some(i => i.ruleId === 'json/no-trailing-comma')).toBe(true)

    const fixed = fixText(bad, defaultConfig, '/test/data.json')
    expect(fixed).toBe('{\n  "a": 1\n}\n')
    expect(await lintText(fixed, defaultConfig, '/test/data.json')).toHaveLength(0)

    expect(await lintText(bad, defaultConfig, '/test/tsconfig.json')).toHaveLength(0)
    expect(await lintText(bad, defaultConfig, '/test/settings.jsonc')).toHaveLength(0)
  })

  test('json/no-comments flags comments in strict .json while allowing .jsonc and tsconfig.json', async () => {
    const commented = '{\n  // nope\n  "a": 1\n}\n'
    expect((await lintText(commented, defaultConfig, '/test/data.json')).some(i => i.ruleId === 'json/no-comments')).toBe(true)
    expect((await lintText(commented, defaultConfig, '/test/tsconfig.json')).filter(i => i.ruleId === 'json/no-comments')).toHaveLength(0)
    expect((await lintText(commented, defaultConfig, '/test/settings.jsonc')).filter(i => i.ruleId === 'json/no-comments')).toHaveLength(0)
    expect((await lintText(commented, defaultConfig, '/test/.devcontainer/devcontainer.json')).filter(i => i.ruleId === 'json/no-comments' || i.ruleId === 'json/valid-json')).toHaveLength(0)
  })

  test('json/valid-json catches invalid JSON syntax', async () => {
    const broken = '{ "a": undefined }\n'
    const issues = await lintText(broken, defaultConfig, '/test/broken.json')
    expect(issues.some(i => i.ruleId === 'json/valid-json')).toBe(true)
  })
})
