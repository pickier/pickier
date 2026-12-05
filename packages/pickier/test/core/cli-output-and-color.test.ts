import { afterAll, describe, expect, it } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { colorize, isColorEnabled, setColorEnabled, stripAnsi } from '../../src/utils'

const CLI = resolve(__dirname, '../../bin/cli.ts')
const dir = mkdtempSync(join(tmpdir(), 'pickier-cli-output-color-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

mkdirSync(join(dir, 'src'))
writeFileSync(join(dir, 'src', 'bad.ts'), 'debugger\nconst s = "double"\nconsole.log(s)\n')

describe('NO_COLOR, --no-color, and --output-file (-o)', () => {
  it('respects NO_COLOR env var and setColorEnabled override', () => {
    const prevNoColor = process.env.NO_COLOR
    const prevForce = process.env.FORCE_COLOR
    try {
      delete process.env.NO_COLOR
      delete process.env.FORCE_COLOR
      setColorEnabled(undefined)
      expect(isColorEnabled()).toBe(true)
      expect(colorize('31', 'err')).toBe('\x1B[31merr\x1B[0m')

      process.env.NO_COLOR = '1'
      expect(isColorEnabled()).toBe(false)
      expect(colorize('31', 'err')).toBe('err')

      setColorEnabled(true)
      expect(isColorEnabled()).toBe(true)
      setColorEnabled(false)
      expect(isColorEnabled()).toBe(false)

      expect(stripAnsi('\x1B[31mhello\x1B[0m \x1B[1mworld\x1B[0m')).toBe('hello world')
    }
    finally {
      setColorEnabled(undefined)
      if (prevNoColor === undefined) delete process.env.NO_COLOR
      else process.env.NO_COLOR = prevNoColor
      if (prevForce === undefined) delete process.env.FORCE_COLOR
      else process.env.FORCE_COLOR = prevForce
    }
  })

  it('disables ANSI escape codes in CLI output when --no-color or NO_COLOR=1 is set', () => {
    const rFlag = Bun.spawnSync(['bun', CLI, 'src/bad.ts', '--no-color'], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' },
    })
    expect(rFlag.exitCode).toBe(1)
    expect(rFlag.stdout.toString()).not.toContain('\x1B[')
    expect(rFlag.stdout.toString()).toContain('no-debugger')

    const rEnv = Bun.spawnSync(['bun', CLI, 'src/bad.ts'], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1', NO_COLOR: '1' },
    })
    expect(rEnv.exitCode).toBe(1)
    expect(rEnv.stdout.toString()).not.toContain('\x1B[')
    expect(rEnv.stdout.toString()).toContain('no-debugger')
  })

  it('writes JSON and SARIF reports cleanly to --output-file (-o) creating parent dirs', () => {
    const jsonOut = join(dir, 'reports', 'lint.json')
    const rJson = Bun.spawnSync(['bun', CLI, 'src/bad.ts', '--reporter', 'json', '--output-file', jsonOut], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' },
    })
    expect(rJson.exitCode).toBe(1)
    expect(rJson.stdout.toString().trim()).toBe('')
    expect(existsSync(jsonOut)).toBe(true)
    const parsed = JSON.parse(readFileSync(jsonOut, 'utf8'))
    expect(parsed.errors).toBeGreaterThanOrEqual(1)
    expect(parsed.issues.some((i: any) => i.ruleId === 'no-debugger')).toBe(true)

    const sarifOut = join(dir, 'reports', 'nested', 'results.sarif')
    const rSarif = Bun.spawnSync(['bun', CLI, 'src/bad.ts', '--reporter', 'sarif', '-o', sarifOut], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' },
    })
    expect(rSarif.exitCode).toBe(1)
    expect(rSarif.stdout.toString().trim()).toBe('')
    expect(existsSync(sarifOut)).toBe(true)
    const sarif = JSON.parse(readFileSync(sarifOut, 'utf8'))
    expect(sarif.version).toBe('2.1.0')
    expect(sarif.runs[0].results.length).toBeGreaterThanOrEqual(1)
  })
})
