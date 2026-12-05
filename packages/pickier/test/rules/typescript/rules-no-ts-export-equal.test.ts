import { describe, expect, it } from 'bun:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../../src/config'
import { runLint } from '../../../src/linter'
import { noTsExportEqualRule } from '../../../src/rules/ts/no-ts-export-equal'

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'pickier-no-ts-export-equal-'))
}

function cfg(dir: string) {
  const cfgPath = join(dir, 'pickier.config.json')
  writeFileSync(cfgPath, JSON.stringify({
    verbose: false,
    ignores: [],
    lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
    format: { extensions: ['ts'], trimTrailingWhitespace: true, maxConsecutiveBlankLines: 1, finalNewline: 'one', indent: 2, quotes: 'single', semi: false },
    rules: { noDebugger: 'off', noConsole: 'off' },
    pluginRules: { 'ts/no-ts-export-equal': 'error', 'pickier/no-unused-vars': 'off' },
  }, null, 2), 'utf8')
  return cfgPath
}

describe('ts/no-ts-export-equal', () => {
  it('flags exports = in TypeScript file', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'a.ts'), [
      'exports = module.exports = {}',
      '',
    ].join('\n'), 'utf8')
    const code = await runLint([dir], { config: cfg(dir), reporter: 'json' })
    expect(code).toBe(1)
  })

  it('passes for ESM export default', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'b.ts'), [
      'export default {}',
      '',
    ].join('\n'), 'utf8')
    const code = await runLint([dir], { config: cfg(dir), reporter: 'json' })
    expect(code).toBe(0)
  })

  it('passes for named exports', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'c.ts'), [
      'export const foo = 1',
      '',
    ].join('\n'), 'utf8')
    const code = await runLint([dir], { config: cfg(dir), reporter: 'json' })
    expect(code).toBe(0)
  })

  it('auto-fixes exports = to export default without corrupting strings or comments', () => {
    const input = [
      '// exports = legacy',
      'const note = \'exports = example\'',
      'exports = module.exports = { ok: true }',
      '',
    ].join('\n')
    const fixed = noTsExportEqualRule.fix!(input, { filePath: 'a.ts', config: defaultConfig })
    expect(fixed).toBe([
      '// exports = legacy',
      'const note = \'exports = example\'',
      'export default { ok: true }',
      '',
    ].join('\n'))
    expect(noTsExportEqualRule.check(fixed, { filePath: 'a.ts', config: defaultConfig })).toHaveLength(0)
  })
})
