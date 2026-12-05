import { describe, expect, it } from 'bun:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../../src/config'
import { runLint } from '../../../src/linter'
import { eqeqeqRule } from '../../../src/rules/quality/eqeqeq'

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'pickier-eslint-eqeqeq-'))
}

describe('eslint/eqeqeq', () => {
  it('flags == operator', async () => {
    const dir = tmp()
    const file = 'a.ts'
    const src = [
      'if (x == 5) {',
      '  console.log("equal")',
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
      pluginRules: { 'eslint/eqeqeq': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(1)
  })

  it('flags != operator', async () => {
    const dir = tmp()
    const file = 'b.ts'
    const src = [
      'if (x != null) {',
      '  console.log("not null")',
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
      pluginRules: { 'eslint/eqeqeq': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(1)
  })

  it('passes with === and !==', async () => {
    const dir = tmp()
    const file = 'c.ts'
    const src = [
      'if (x === 5) {',
      '  console.log("equal")',
      '}',
      'if (y !== null) {',
      '  console.log("not null")',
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
      pluginRules: { 'eslint/eqeqeq': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(0)
  })

  it('flags multiple == operators on same line', async () => {
    const dir = tmp()
    const file = 'd.ts'
    const src = [
      'if (x == 5 && y == 10) {',
      '  console.log("both")',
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
      pluginRules: { 'eslint/eqeqeq': 'error', 'no-unused-vars': 'off', 'quotes': 'off' },
    }, null, 2), 'utf8')

    const code = await runLint([dir], { config: cfgPath, reporter: 'json' })
    expect(code).toBe(1)
  })

  it('ignores and preserves == and != inside strings, comments, templates, and regexes', () => {
    const src = [
      '// a == b && c != d',
      'const msg = \'x == 1 && y != 2\'',
      'const re = /a==b!=c/',
      'const tpl = `value == ${a == 1 ? b != 2 : c === 3}`',
      '',
    ].join('\n')
    const issues = eqeqeqRule.check(src, { filePath: 'a.ts', config: defaultConfig })
    expect(issues).toHaveLength(2)
    expect(issues[0].line).toBe(4)
    expect(issues[1].line).toBe(4)

    const fixed = eqeqeqRule.fix!(src, { filePath: 'a.ts', config: defaultConfig })
    expect(fixed).toBe([
      '// a == b && c != d',
      'const msg = \'x == 1 && y != 2\'',
      'const re = /a==b!=c/',
      'const tpl = `value == ${a === 1 ? b !== 2 : c === 3}`',
      '',
    ].join('\n'))
    expect(eqeqeqRule.check(fixed, { filePath: 'a.ts', config: defaultConfig })).toHaveLength(0)
  })
})
