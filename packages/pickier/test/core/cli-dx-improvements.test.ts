import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { defaultConfig } from '../../src/config'
import { lintText, runLintProgrammatic } from '../../src/linter'
import { applyRuleOverrides, parseRuleOverrideSpec } from '../../src/utils'

const CLI_PATH = resolve(__dirname, '../../bin/cli.ts')
const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pickier-cli-dx-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

async function runCli(args: string[], stdinText?: string) {
  const proc = Bun.spawn([process.execPath, CLI_PATH, ...args], {
    stdin: stdinText !== undefined ? new Response(stdinText) : undefined,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' },
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { stdout, stderr, exitCode }
}

describe('CLI DX improvements', () => {
  it('parseRuleOverrideSpec parses colon and equals syntax with numeric or named severities', () => {
    expect(parseRuleOverrideSpec('no-console:off')).toEqual(['no-console', 'off'])
    expect(parseRuleOverrideSpec('ts/no-non-null-assertion=error')).toEqual(['ts/no-non-null-assertion', 'error'])
    expect(parseRuleOverrideSpec('stx/no-static-inline-styles:warning')).toEqual(['stx/no-static-inline-styles', 'warn'])
    expect(parseRuleOverrideSpec('no-debugger:0')).toEqual(['no-debugger', 'off'])
    expect(parseRuleOverrideSpec('no-debugger:1')).toEqual(['no-debugger', 'warn'])
    expect(parseRuleOverrideSpec('no-debugger:2')).toEqual(['no-debugger', 'error'])
    expect(parseRuleOverrideSpec('invalid')).toBeNull()
    expect(parseRuleOverrideSpec('no-console:bogus')).toBeNull()
  })

  it('applyRuleOverrides updates both core rules and pluginRules without mutating original config', () => {
    const overridden = applyRuleOverrides(defaultConfig, {
      'no-console': 'off',
      'ts/no-non-null-assertion': 'error',
    })
    expect(overridden.rules.noConsole).toBe('off')
    expect(overridden.pluginRules?.['ts/no-non-null-assertion']).toBe('error')
    // Original config untouched
    expect(defaultConfig.rules.noConsole).toBe('warn')
    expect(defaultConfig.pluginRules?.['ts/no-non-null-assertion']).toBe('off')
  })

  it('--list-rules prints grouped rules and supports --reporter json and --rule overrides', async () => {
    const textRun = await runCli(['--list-rules'])
    expect(textRun.exitCode).toBe(0)
    expect(textRun.stdout).toContain('[builtin]')
    expect(textRun.stdout).toContain('[stx]')
    expect(textRun.stdout).toContain('[json]')
    expect(textRun.stdout).toContain('[yaml]')
    expect(textRun.stdout).toContain('[fixable]')
    expect(textRun.stdout).toContain('Total:')

    const jsonRun = await runCli(['--list-rules', '--reporter', 'json', '--rule', 'ts/no-non-null-assertion:error'])
    expect(jsonRun.exitCode).toBe(0)
    const rules = JSON.parse(jsonRun.stdout) as Array<{ id: string, severity: string, fixable: boolean }>
    const nonNull = rules.find(r => r.id === 'ts/no-non-null-assertion')
    expect(nonNull).toBeDefined()
    expect(nonNull?.severity).toBe('error')
    const maxAttr = rules.find(r => r.id === 'stx/max-attributes-per-line')
    expect(maxAttr?.fixable).toBe(true)

    const filteredRun = await runCli(['--list-rules', '--plugin', 'css', '--fixable', '--reporter', 'json'])
    expect(filteredRun.exitCode).toBe(0)
    const filteredRules = JSON.parse(filteredRun.stdout) as Array<{ id: string, plugin: string, fixable: boolean }>
    expect(filteredRules.length).toBeGreaterThan(0)
    expect(filteredRules.every(r => r.plugin === 'css' && r.fixable)).toBe(true)
  })

  it('--print-config outputs valid JSON reflecting --rule overrides', async () => {
    const res = await runCli(['--print-config', '--rule', 'no-console:off', '--rule=stx/no-static-inline-styles:error'])
    expect(res.exitCode).toBe(0)
    const cfg = JSON.parse(res.stdout)
    expect(cfg.rules.noConsole).toBe('off')
    expect(cfg.pluginRules['stx/no-static-inline-styles']).toBe('error')
    expect(cfg.format.quotes).toBe('single')
  })

  it('--rule overrides rule severity during linting and rejects invalid specs with exit 2', async () => {
    const dir = makeTempDir()
    const file = join(dir, 'sample.ts')
    writeFileSync(file, 'const value: string | undefined = \'hi\'\nexport const out = value!\n', 'utf8')

    // By default ts/no-non-null-assertion is off
    const defaultRun = await runCli([file, '--reporter', 'json'])
    expect(defaultRun.exitCode).toBe(0)
    expect(JSON.parse(defaultRun.stdout).errors).toBe(0)

    // With --rule ts/no-non-null-assertion:error, it flags the file
    const strictRun = await runCli([file, '--reporter', 'json', '--rule', 'ts/no-non-null-assertion:error'])
    expect(strictRun.exitCode).toBe(1)
    const strictJson = JSON.parse(strictRun.stdout)
    expect(strictJson.issues.some((i: any) => i.ruleId === 'ts/no-non-null-assertion')).toBe(true)

    // Invalid spec exits 2
    const badRun = await runCli([file, '--rule', 'not-valid'])
    expect(badRun.exitCode).toBe(2)
    expect(badRun.stderr).toContain('invalid --rule value')
  })

  it('reportUnusedDisableDirectives flags unused directives and ignores active ones in TS and STX', async () => {
    const tsCode = [
      '// eslint-disable-next-line no-console',
      'export const clean = 1',
      '// eslint-disable-next-line no-console, prefer-const',
      'console.log(clean)',
      '',
    ].join('\n')

    const issues = await lintText(tsCode, defaultConfig, 'unused.ts', undefined, {
      reportUnusedDisableDirectives: true,
    })
    const unused = issues.filter(i => i.ruleId === 'unused-disable-directive')
    expect(unused.length).toBe(2)
    expect(unused[0].line).toBe(1)
    expect(unused[0].message).toContain('no-console')
    expect(unused[1].line).toBe(3)
    expect(unused[1].message).toContain('prefer-const')

    // HTML comment disable directive in .stx
    const stxCode = [
      '<!-- pickier-disable-next-line stx/require-img-alt -->',
      '<img src="/a.png" alt="ok" />',
      '<!-- pickier-disable-next-line stx/require-img-alt -->',
      '<img src="/b.png" />',
      '',
    ].join('\n')
    const stxIssues = await lintText(stxCode, defaultConfig, 'Component.stx', undefined, {
      reportUnusedDisableDirectives: true,
    })
    const stxUnused = stxIssues.filter(i => i.ruleId === 'unused-disable-directive')
    expect(stxUnused.length).toBe(1)
    expect(stxUnused[0].line).toBe(1)
  })

  it('--report-unused-disable-directives works via runLintProgrammatic and CLI (--stdin and file)', async () => {
    const dir = makeTempDir()
    const file = join(dir, 'check.ts')
    writeFileSync(file, '// eslint-disable-next-line no-debugger\nexport const x = 42\n', 'utf8')

    const prog = await runLintProgrammatic([file], { reportUnusedDisableDirectives: true })
    expect(prog.issues.some(i => i.ruleId === 'unused-disable-directive' && i.line === 1)).toBe(true)

    const cliRes = await runCli([file, '--report-unused-disable-directives', '--reporter', 'json'])
    expect(cliRes.exitCode).toBe(0) // warnings only
    const cliJson = JSON.parse(cliRes.stdout)
    expect(cliJson.warnings).toBeGreaterThanOrEqual(1)
    expect(cliJson.issues.some((i: any) => i.ruleId === 'unused-disable-directive')).toBe(true)

    const stdinRes = await runCli(
      ['--stdin', '--stdin-filename', 'test.ts', '--report-unused-disable-directives', '--reporter', 'json'],
      '// eslint-disable-next-line no-debugger\nexport const y = 1\n',
    )
    expect(stdinRes.exitCode).toBe(0)
    const stdinJson = JSON.parse(stdinRes.stdout)
    expect(stdinJson.issues.some((i: any) => i.ruleId === 'unused-disable-directive')).toBe(true)
  })
})
