import { afterEach, describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runLint, runLintProgrammatic, runLintResult } from '../../src'

const CLI = resolve(import.meta.dir, '../../bin/cli.ts')
const dirs: string[] = []

function makeFixture(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pickier-explicit-ignore-')))
  dirs.push(dir)
  mkdirSync(join(dir, 'src'), { recursive: true })
  mkdirSync(join(dir, 'node_modules/pkg'), { recursive: true })
  // Clean source file
  writeFileSync(join(dir, 'src/clean.ts'), 'export const clean = 1\n', 'utf8')
  // Violating test file (ignored by default **/*.test.ts)
  writeFileSync(join(dir, 'src/bad.test.ts'), 'debugger\nexport const bad = 1\n', 'utf8')
  // Clean test file (ignored by default **/*.test.ts)
  writeFileSync(join(dir, 'src/good.test.ts'), 'export const good = 1\n', 'utf8')
  // Non-code file
  writeFileSync(join(dir, 'src/notes.txt'), 'plain text\n', 'utf8')
  // File inside node_modules (protected by ALWAYS_IGNORES)
  writeFileSync(join(dir, 'node_modules/pkg/dep.ts'), 'debugger\n', 'utf8')
  return dir
}

afterEach(() => {
  while (dirs.length > 0) {
    const d = dirs.pop()!
    rmSync(d, { recursive: true, force: true })
  }
})

describe('explicit ignore control and structured scan coverage (#1418)', () => {
  it('reports excluded explicit test targets by default without claiming scanned coverage', async () => {
    const dir = makeFixture()
    const badTest = join(dir, 'src/bad.test.ts')
    const prev = process.cwd()
    process.chdir(dir)
    try {
      const result = await runLintResult([badTest], { reporter: 'json' })
      expect(result.exitCode).toBe(0)
      expect(result.errors).toBe(0)
      expect(result.coverage.discovered).toBe(1)
      expect(result.coverage.scanned).toBe(0)
      expect(result.coverage.ignored).toBe(1)
      expect(result.coverage.ignoredExplicitTargets).toEqual([badTest])
      expect(result.coverage.scannedFiles).toEqual([])
    }
    finally {
      process.chdir(prev)
    }
  })

  it('lints explicit ignored targets and reports violations when noIgnore is enabled', async () => {
    const dir = makeFixture()
    const badTest = join(dir, 'src/bad.test.ts')
    const goodTest = join(dir, 'src/good.test.ts')
    const prev = process.cwd()
    process.chdir(dir)
    try {
      const badRes = await runLintResult([badTest], { noIgnore: true, reporter: 'json' })
      expect(badRes.exitCode).toBe(1)
      expect(badRes.errors).toBeGreaterThan(0)
      expect(badRes.coverage.scanned).toBe(1)
      expect(badRes.coverage.ignored).toBe(0)
      expect(badRes.coverage.ignoredExplicitTargets).toEqual([])
      expect(badRes.coverage.scannedFiles).toEqual([badTest])

      const goodRes = await runLintResult([goodTest], { noIgnore: true, reporter: 'json' })
      expect(goodRes.exitCode).toBe(0)
      expect(goodRes.errors).toBe(0)
      expect(goodRes.coverage.scanned).toBe(1)
      expect(goodRes.coverage.scannedFiles).toEqual([goodTest])
    }
    finally {
      process.chdir(prev)
    }
  })

  it('handles mixed explicit targets accurately with and without noIgnore', async () => {
    const dir = makeFixture()
    const cleanFile = join(dir, 'src/clean.ts')
    const badTest = join(dir, 'src/bad.test.ts')
    const prev = process.cwd()
    process.chdir(dir)
    try {
      const defaultRes = await runLintProgrammatic([cleanFile, badTest], {})
      expect(defaultRes.exitCode).toBe(0)
      expect(defaultRes.coverage.scanned).toBe(1)
      expect(defaultRes.coverage.ignored).toBe(1)
      expect(defaultRes.coverage.ignoredExplicitTargets).toEqual([badTest])
      expect(defaultRes.coverage.scannedFiles).toEqual([cleanFile])

      const optInRes = await runLintProgrammatic([cleanFile, badTest], { noIgnore: true })
      expect(optInRes.exitCode).toBe(1)
      expect(optInRes.errors).toBeGreaterThan(0)
      expect(optInRes.coverage.scanned).toBe(2)
      expect(optInRes.coverage.ignored).toBe(0)
      expect(optInRes.coverage.ignoredExplicitTargets).toEqual([])
    }
    finally {
      process.chdir(prev)
    }
  })

  it('includes test files during recursive directory scan with noIgnore while keeping node_modules excluded', async () => {
    const dir = makeFixture()
    const prev = process.cwd()
    process.chdir(dir)
    try {
      const res = await runLintProgrammatic(['.'], { noIgnore: true })
      expect(res.exitCode).toBe(1)
      expect(res.coverage.scannedFiles).toContain(join(dir, 'src/clean.ts'))
      expect(res.coverage.scannedFiles).toContain(join(dir, 'src/bad.test.ts'))
      expect(res.coverage.scannedFiles).toContain(join(dir, 'src/good.test.ts'))
      expect(res.coverage.scannedFiles.some(f => f.includes('node_modules'))).toBe(false)
      expect(res.coverage.wrongExtension).toBeGreaterThanOrEqual(1)
    }
    finally {
      process.chdir(prev)
    }
  })

  it('preserves runLint exit-code behavior and supports --no-ignore on the real CLI (fast path and full CLI)', async () => {
    const dir = makeFixture()
    const badTest = join(dir, 'src/bad.test.ts')
    const prev = process.cwd()
    process.chdir(dir)
    try {
      expect(await runLint([badTest], { reporter: 'json' })).toBe(0)
      expect(await runLint([badTest], { noIgnore: true, reporter: 'json' })).toBe(1)

      // Fast-path CLI with --no-ignore --reporter json
      const fastCli = Bun.spawnSync([process.execPath, CLI, 'src/bad.test.ts', '--no-ignore', '--reporter', 'json'], {
        cwd: dir,
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(fastCli.exitCode).toBe(1)
      const fastJson = JSON.parse(fastCli.stdout.toString())
      expect(fastJson.errors).toBeGreaterThan(0)
      expect(fastJson.coverage.scanned).toBe(1)

      // Full CLI (--dry-run forces full clapp path) with --no-ignore
      const fullCli = Bun.spawnSync([process.execPath, CLI, 'src/bad.test.ts', '--no-ignore', '--dry-run', '--reporter', 'json'], {
        cwd: dir,
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(fullCli.exitCode).toBe(1)
      const fullJson = JSON.parse(fullCli.stdout.toString())
      expect(fullJson.errors).toBeGreaterThan(0)
      expect(fullJson.coverage.scanned).toBe(1)

      // Default CLI reports ignored explicit target in json coverage
      const defaultCli = Bun.spawnSync([process.execPath, CLI, 'src/bad.test.ts', '--reporter', 'json'], {
        cwd: dir,
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(defaultCli.exitCode).toBe(0)
      const defaultJson = JSON.parse(defaultCli.stdout.toString())
      expect(defaultJson.coverage.scanned).toBe(0)
      expect(defaultJson.coverage.ignoredExplicitTargets).toEqual([badTest])
    }
    finally {
      process.chdir(prev)
    }
  })
})
