import { afterEach, describe, expect, it } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { formatRuleTimings } from '../../src/linter'

const CLI_PATH = resolve(__dirname, '../../bin/cli.ts')
const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pickier-timing-init-'))
  tempDirs.push(dir)
  return dir
}

async function runCli(cwd: string, args: string[], envExtra: Record<string, string> = {}) {
  const proc = Bun.spawn([process.execPath, CLI_PATH, ...args], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1', ...envExtra },
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { stdout, stderr, exitCode }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('--timing profiler and --init scaffolding', () => {
  it('formatRuleTimings sorts rules by cumulative time and computes percentages', () => {
    const map = new Map([
      ['rule/fast', { ms: 2.5, runs: 10 }],
      ['rule/slow', { ms: 7.5, runs: 10 }],
    ])
    const out = formatRuleTimings(map)
    expect(out).toContain('Rule timing breakdown:')
    expect(out.indexOf('rule/slow')).toBeLessThan(out.indexOf('rule/fast'))
    expect(out).toContain('75.0%')
    expect(out).toContain('25.0%')
    expect(out).toContain('100.0%')
  })

  it('CLI --timing prints breakdown to stdout for stylish and stderr for json', async () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'sample.ts'), 'export const value = 1\n', 'utf8')

    const stylishRes = await runCli(dir, ['sample.ts', '--timing'])
    expect(stylishRes.exitCode).toBe(0)
    expect(stylishRes.stdout).toContain('Rule timing breakdown:')
    expect(stylishRes.stdout).toContain('builtin/scan')

    // With --reporter json, stdout stays valid JSON and timing goes to stderr
    const jsonRes = await runCli(dir, ['sample.ts', '--timing', '--reporter', 'json'])
    expect(jsonRes.exitCode).toBe(0)
    expect(() => JSON.parse(jsonRes.stdout)).not.toThrow()
    expect(jsonRes.stderr).toContain('Rule timing breakdown:')
  })

  it('CLI --init scaffolds pickier.config.ts, detects tailwind/crosswind, and guards against overwrite without --force', async () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', dependencies: { crosswind: '^1.0.0' } }), 'utf8')

    const initRes = await runCli(dir, ['--init'])
    expect(initRes.exitCode).toBe(0)
    const cfgPath = join(dir, 'pickier.config.ts')
    expect(existsSync(cfgPath)).toBe(true)
    const content = readFileSync(cfgPath, 'utf8')
    expect(content).toContain("import type { PickierOptions } from 'pickier'")
    expect(content).toContain('tailwind:')
    expect(content).toContain("'stx/max-attributes-per-line': ['warn', { singleline: 1, multiline: 1 }]")

    // Running --init again without --force fails safely
    const secondRes = await runCli(dir, ['--init'])
    expect(secondRes.exitCode).toBe(1)
    expect(secondRes.stderr).toContain('already exists')

    // Running --init --force succeeds
    const forceRes = await runCli(dir, ['--init', '--force'])
    expect(forceRes.exitCode).toBe(0)
  })
})
