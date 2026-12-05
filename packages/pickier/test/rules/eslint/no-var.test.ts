import { describe, expect, it } from 'bun:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../../src/config'
import { runLint } from '../../../src/linter'
import { noVarRule } from '../../../src/rules/quality/no-var'

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'pickier-eslint-no-var-'))
}

describe('eslint/no-var', () => {
  it('flags var declarations', async () => {
    const dir = tmp()
    const file = 'a.ts'
    const src = [
      'var x = 1',
      'var y = 2',
      'console.log(x + y)',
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
      pluginRules: { 'eslint/no-var': 'error', 'prefer-const': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(1) // Should fail due to var usage
  })

  it('passes with let and const', async () => {
    const dir = tmp()
    const file = 'b.ts'
    const src = [
      'let x = 1',
      'const y = 2',
      'console.log(x + y)',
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
      pluginRules: { 'eslint/no-var': 'error', 'prefer-const': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(0)
  })

  it('flags var in function scope', async () => {
    const dir = tmp()
    const file = 'c.ts'
    const src = [
      'function test() {',
      '  var local = 1',
      '  return local',
      '}',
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
      pluginRules: { 'eslint/no-var': 'error', 'prefer-const': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(1)
  })

  it('ignores and preserves var inside strings, block comments, and regexes', () => {
    const src = [
      '/*\n * var ignored = 1\n */',
      'const msg = \'var x = 1\' // var y = 2',
      'var real = 3',
      '',
    ].join('\n')
    const issues = noVarRule.check(src, { filePath: 'a.ts', config: defaultConfig })
    expect(issues).toHaveLength(1)
    expect(issues[0].line).toBe(5)

    const fixed = noVarRule.fix!(src, { filePath: 'a.ts', config: defaultConfig })
    expect(fixed).toBe([
      '/*\n * var ignored = 1\n */',
      'const msg = \'var x = 1\' // var y = 2',
      'let real = 3',
      '',
    ].join('\n'))
    expect(noVarRule.check(fixed, { filePath: 'a.ts', config: defaultConfig })).toHaveLength(0)
  })
})
