import type { PickierConfig, PickierPlugin, RuleContext, RuleModule } from '../../src/types'
import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { lintText } from '../../src/linter'
import { SHELL_SHEBANG_RE } from '../../src/plugins/utils'

describe('linter directives, scanners, and plugin regressions', () => {
  it('supports /* eslint-disable-next-line */ block comments', async () => {
    const src = [
      '/* eslint-disable-next-line no-console */',
      'console.log(1)',
      'console.log(2)',
      '',
    ].join('\n')
    const cfg: PickierConfig = {
      ...defaultConfig,
      rules: { ...defaultConfig.rules, noConsole: 'warn' },
    }
    const issues = await lintText(src, cfg, 'test.ts')
    const consoleIssues = issues.filter(i => i.ruleId === 'no-console')
    expect(consoleIssues.length).toBe(1)
    expect(consoleIssues[0].line).toBe(3)
  })

  it('strips -- explanation comments from eslint-enable directives', async () => {
    const src = [
      '/* eslint-disable no-console -- temp */',
      'console.log(1)',
      '/* eslint-enable no-console -- resume checks */',
      'console.log(2)',
      '',
    ].join('\n')
    const cfg: PickierConfig = {
      ...defaultConfig,
      rules: { ...defaultConfig.rules, noConsole: 'warn' },
    }
    const issues = await lintText(src, cfg, 'test.ts')
    const consoleIssues = issues.filter(i => i.ruleId === 'no-console')
    expect(consoleIssues.length).toBe(1)
    expect(consoleIssues[0].line).toBe(4)
  })

  it('matches general/ and pickier/ rule aliases in disable directives', async () => {
    const src = [
      '// eslint-disable-next-line general/prefer-const',
      'let a = 1',
      'let b = 2',
      'export const sum = a + b',
      '',
    ].join('\n')
    const cfg: PickierConfig = {
      ...defaultConfig,
      pluginRules: { ...defaultConfig.pluginRules, 'pickier/prefer-const': 'warn' },
    }
    const issues = await lintText(src, cfg, 'test.ts')
    const preferConst = issues.filter(i => i.ruleId.endsWith('prefer-const'))
    expect(preferConst.length).toBe(1)
    expect(preferConst[0].line).toBe(3)
  })

  it('still reports later quote mismatches when an earlier quote mismatch is suppressed', async () => {
    const src = [
      '// eslint-disable-next-line quotes',
      'export const a = "suppressed"',
      'export const b = "reported"',
      '',
    ].join('\n')
    const cfg: PickierConfig = {
      ...defaultConfig,
      format: { ...defaultConfig.format, quotes: 'single' },
    }
    const issues = await lintText(src, cfg, 'test.ts')
    const quoteIssues = issues.filter(i => i.ruleId === 'quotes')
    expect(quoteIssues.length).toBe(1)
    expect(quoteIssues[0].line).toBe(3)
  })

  it('preserves built-in plugins when a custom plugin is configured', async () => {
    const customPlugin: PickierPlugin = {
      name: 'custom',
      rules: {
        'no-marker': {
          check(content: string, ctx: RuleContext) {
            if (!content.includes('MARKER'))
              return []
            return [{
              filePath: ctx.filePath,
              line: 1,
              column: 1,
              ruleId: 'custom/no-marker',
              message: 'No MARKER',
              severity: 'warning',
            }]
          },
        } as RuleModule,
      },
    }
    const cfg: PickierConfig = {
      ...defaultConfig,
      plugins: [customPlugin],
      pluginRules: {
        ...defaultConfig.pluginRules,
        'custom/no-marker': 'warn',
        'pickier/no-unused-vars': 'error',
      },
    }
    const issues = await lintText('export const tag = \'MARKER\'\nconst unused = 1\n', cfg, 'test.ts')
    expect(issues.some(i => i.ruleId === 'custom/no-marker')).toBe(true)
    expect(issues.some(i => i.ruleId === 'pickier/no-unused-vars')).toBe(true)
  })

  it('defaults cfg when lintText is called without config', async () => {
    const issues = await lintText('debugger\n', undefined, 'test.ts')
    expect(issues.some(i => i.ruleId === 'no-debugger')).toBe(true)
  })

  it('matches direct and env -S shell shebangs', () => {
    expect(SHELL_SHEBANG_RE.test('#!/bin/bash\necho hi')).toBe(true)
    expect(SHELL_SHEBANG_RE.test('#!/bin/sh\necho hi')).toBe(true)
    expect(SHELL_SHEBANG_RE.test('#!/usr/bin/env -S bash -euo pipefail\necho hi')).toBe(true)
    expect(SHELL_SHEBANG_RE.test('#!/usr/bin/env node\nconsole.log(1)')).toBe(false)
  })
})
