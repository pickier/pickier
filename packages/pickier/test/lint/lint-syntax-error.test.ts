import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { defaultConfig } from '../../src/config'
import { lintText, runLint, runLintProgrammatic } from '../../src/linter'

const CLI = resolve(__dirname, '../../bin/cli.ts')
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0)
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function makeTmp(prefix = 'pickier-syntax-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe('JS/TS syntax error reporting (#1421)', () => {
  test('reports syntax error with line/column and exits 1 for unparseable TypeScript', async () => {
    const dir = makeTmp()
    const file = join(dir, 'broken.ts')
    writeFileSync(file, 'export function broken( {\n  return 1\n', 'utf8')

    const res = await runLintProgrammatic([file], { reporter: 'json', maxWarnings: -1 })
    expect(res.errors).toBeGreaterThan(0)
    const syntax = res.issues.filter(i => i.ruleId === 'syntax-error')
    expect(syntax.length).toBeGreaterThan(0)
    expect(syntax[0]!.severity).toBe('error')
    expect(syntax[0]!.line).toBe(2)
    expect(syntax[0]!.column).toBeGreaterThan(0)

    const code = await runLint([file], { reporter: 'json', maxWarnings: -1 })
    expect(code).toBe(1)
  })

  test('lintText reports syntax errors for .ts, .tsx, .js, .jsx, and .d.ts', async () => {
    expect((await lintText('export function broken( {\n  return 1\n', defaultConfig, '/app/a.ts')).some(i => i.ruleId === 'syntax-error')).toBe(true)
    expect((await lintText('const x = ;\n', defaultConfig, '/app/a.js')).some(i => i.ruleId === 'syntax-error')).toBe(true)
    expect((await lintText('export const C = () => <div>\n', defaultConfig, '/app/a.tsx')).some(i => i.ruleId === 'syntax-error')).toBe(true)
    expect((await lintText('export const C = () => <div>\n', defaultConfig, '/app/a.jsx')).some(i => i.ruleId === 'syntax-error')).toBe(true)
    expect((await lintText('export declare function f( {\n', defaultConfig, '/app/a.d.ts')).some(i => i.ruleId === 'syntax-error')).toBe(true)
  })

  test('accepts valid modern TypeScript, TSX, JSX, d.ts, shebangs, and decorators without false positives', async () => {
    const validTs = `#!/usr/bin/env bun
import type { Foo } from './foo'
export const fn = <const T extends string>(x: T) => x satisfies string
export type Box = { value: Foo }
@sealed
export class C {
  accessor x = 1
}
`
    expect((await lintText(validTs, defaultConfig, '/app/ok.ts')).filter(i => i.ruleId === 'syntax-error')).toHaveLength(0)
    expect((await lintText('export const A = () => <div className="x">hi</div>\n', defaultConfig, '/app/ok.tsx')).filter(i => i.ruleId === 'syntax-error')).toHaveLength(0)
    expect((await lintText('export declare function foo(x: string): void\n', defaultConfig, '/app/ok.d.ts')).filter(i => i.ruleId === 'syntax-error')).toHaveLength(0)
  })

  test('CLI reports the same syntax error with native engine on and off', () => {
    const dir = makeTmp()
    writeFileSync(join(dir, 'broken.ts'), 'export function broken( {\n  return 1\n', 'utf8')

    const runCli = (nativeEnv: string | undefined) => {
      const env = { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' } as Record<string, string>
      if (nativeEnv === undefined)
        delete env.PICKIER_NATIVE
      else
        env.PICKIER_NATIVE = nativeEnv
      return Bun.spawnSync(['bun', CLI, 'run', dir, '--mode', 'lint', '--reporter', 'json'], { cwd: dir, env })
    }

    const tsOnly = runCli('0')
    const withNative = runCli(undefined)

    expect(tsOnly.exitCode).toBe(1)
    expect(withNative.exitCode).toBe(1)
    expect(withNative.stdout.toString()).toBe(tsOnly.stdout.toString())

    const parsed = JSON.parse(withNative.stdout.toString())
    expect(parsed.errors).toBeGreaterThan(0)
    expect(parsed.issues.some((i: any) => i.ruleId === 'syntax-error')).toBe(true)
  })

  test('allows opting out via rules["syntax-error"] = "off"', async () => {
    const cfg = {
      ...defaultConfig,
      rules: { ...defaultConfig.rules, 'syntax-error': 'off' as const },
    }
    const issues = await lintText('export function broken( {\n  return 1\n', cfg, '/app/a.ts')
    expect(issues.filter(i => i.ruleId === 'syntax-error')).toHaveLength(0)
  })
})
