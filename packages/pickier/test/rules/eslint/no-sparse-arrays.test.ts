import { describe, expect, it } from 'bun:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../../src/config'
import { runLint } from '../../../src/linter'
import { noSparseArraysRule } from '../../../src/rules/general/no-sparse-arrays'

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'pickier-eslint-no-sparse-'))
}

describe('eslint/no-sparse-arrays', () => {
  it('flags sparse array with empty slots', async () => {
    const dir = tmp()
    const file = 'a.ts'
    const src = [
      'const arr = [1, , 3]',
      'console.log(arr)',
      '',
    ].join('\n')
    writeFileSync(join(dir, file), src, 'utf8')

    const cfgPath = join(dir, 'pickier.config.json')
    writeFileSync(cfgPath, JSON.stringify({
      verbose: false,
      ignores: [],
      lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
      format: { extensions: ['ts'], trimTrailingWhitespace: true, maxConsecutiveBlankLines: 1, finalNewline: 'one', indent: 2, quotes: 'single', semi: false },
      rules: { noDebugger: 'off', noConsole: 'off' },
      pluginRules: { 'eslint/no-sparse-arrays': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(1)
  })

  it('flags multiple empty slots', async () => {
    const dir = tmp()
    const file = 'b.ts'
    const src = [
      'const arr = [1, , , 4]',
      'console.log(arr)',
      '',
    ].join('\n')
    writeFileSync(join(dir, file), src, 'utf8')

    const cfgPath = join(dir, 'pickier.config.json')
    writeFileSync(cfgPath, JSON.stringify({
      verbose: false,
      ignores: [],
      lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
      format: { extensions: ['ts'], trimTrailingWhitespace: true, maxConsecutiveBlankLines: 1, finalNewline: 'one', indent: 2, quotes: 'single', semi: false },
      rules: { noDebugger: 'off', noConsole: 'off' },
      pluginRules: { 'eslint/no-sparse-arrays': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(1)
  })

  it('passes with dense arrays', async () => {
    const dir = tmp()
    const file = 'c.ts'
    const src = [
      'const arr1 = [1, 2, 3]',
      'const arr2 = []',
      'const arr3 = [null, undefined, 0]',
      '',
    ].join('\n')
    writeFileSync(join(dir, file), src, 'utf8')

    const cfgPath = join(dir, 'pickier.config.json')
    writeFileSync(cfgPath, JSON.stringify({
      verbose: false,
      ignores: [],
      lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
      format: { extensions: ['ts'], trimTrailingWhitespace: true, maxConsecutiveBlankLines: 1, finalNewline: 'one', indent: 2, quotes: 'single', semi: false },
      rules: { noDebugger: 'off', noConsole: 'off' },
      pluginRules: { 'eslint/no-sparse-arrays': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(0)
  })

  it('allows trailing comma (not sparse)', async () => {
    const dir = tmp()
    const file = 'd.ts'
    const src = [
      'const arr = [1, 2, 3,]',
      '',
    ].join('\n')
    writeFileSync(join(dir, file), src, 'utf8')

    const cfgPath = join(dir, 'pickier.config.json')
    writeFileSync(cfgPath, JSON.stringify({
      verbose: false,
      ignores: [],
      lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
      format: { extensions: ['ts'], trimTrailingWhitespace: true, maxConsecutiveBlankLines: 1, finalNewline: 'one', indent: 2, quotes: 'single', semi: false },
      rules: { noDebugger: 'off', noConsole: 'off' },
      pluginRules: { 'eslint/no-sparse-arrays': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(0)
  })

  it('ignores strings, comments, and regexes and fixes consecutive sparse slots in one pass', () => {
    const src = [
      '// [1,,3]',
      'const str = \'[1,,3]\'',
      'const re = /[a,,b]/',
      'const arr = [1,,,4]',
      '',
    ].join('\n')
    const issues = noSparseArraysRule.check(src, { filePath: 'a.ts', config: defaultConfig })
    expect(issues).toHaveLength(1)
    expect(issues[0].line).toBe(4)

    const fixed = noSparseArraysRule.fix!(src, { filePath: 'a.ts', config: defaultConfig })
    expect(fixed).toBe([
      '// [1,,3]',
      'const str = \'[1,,3]\'',
      'const re = /[a,,b]/',
      'const arr = [1, undefined, undefined,4]',
      '',
    ].join('\n'))
    expect(noSparseArraysRule.check(fixed, { filePath: 'a.ts', config: defaultConfig })).toHaveLength(0)
  })
})
