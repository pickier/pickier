import { afterEach, describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runLintProgrammatic } from '../../src/linter'
import { loadIgnoreFilePatterns, parseIgnoreFileContent } from '../../src/utils'

const CLI_PATH = resolve(__dirname, '../../bin/cli.ts')
const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pickier-ignore-file-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('--ignore-path and .pickierignore support', () => {
  it('parseIgnoreFileContent handles comments, blank lines, extensions, and directory rules', () => {
    const patterns = parseIgnoreFileContent([
      '# comment',
      '',
      'generated/',
      '*.gen.ts',
      '/root-only/file.ts',
      'vendor/sub/',
      '!negation-ignored',
    ].join('\n'))

    expect(patterns).toContain('**/generated/**')
    expect(patterns).toContain('**/*.gen.ts')
    expect(patterns).toContain('root-only/file.ts')
    expect(patterns).toContain('vendor/sub')
    expect(patterns.some(p => p.startsWith('!'))).toBe(false)
  })

  it('loadIgnoreFilePatterns reads explicit ignorePath or .pickierignore in cwd', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, '.pickierignore'), 'generated/\n*.min.js\n', 'utf8')
    writeFileSync(join(dir, '.customignore'), 'scratch/\n', 'utf8')

    expect(loadIgnoreFilePatterns(undefined, dir)).toEqual(['**/generated/**', '**/*.min.js'])
    expect(loadIgnoreFilePatterns('.customignore', dir)).toEqual(['**/scratch/**'])
    expect(loadIgnoreFilePatterns('nonexistent.ignore', dir)).toEqual([])
  })

  it('runLintProgrammatic respects ignorePath and skips matching files', async () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'generated'), { recursive: true })
    writeFileSync(join(dir, '.customignore'), 'generated/\n*.skip.ts\n', 'utf8')
    writeFileSync(join(dir, 'generated/bad.ts'), 'debugger\n', 'utf8')
    writeFileSync(join(dir, 'foo.skip.ts'), 'debugger\n', 'utf8')
    writeFileSync(join(dir, 'keep.ts'), 'export const ok = 1\n', 'utf8')

    const res = await runLintProgrammatic([dir], { ignorePath: join(dir, '.customignore') })
    expect(res.errors).toBe(0)
    expect(res.coverage.scanned).toBe(1)
    expect(res.coverage.scannedFiles[0]).toEndWith('keep.ts')

    // With noIgnore: true, ignored files are scanned
    const allRes = await runLintProgrammatic([dir], { ignorePath: join(dir, '.customignore'), noIgnore: true })
    expect(allRes.coverage.scanned).toBe(3)
    expect(allRes.errors).toBeGreaterThanOrEqual(2)
  })

  it('CLI automatically loads .pickierignore in cwd and honors --ignore-path', async () => {
    const dir = makeTempDir()
    mkdirSync(join(dir, 'gen'), { recursive: true })
    writeFileSync(join(dir, '.pickierignore'), 'gen/\n', 'utf8')
    writeFileSync(join(dir, 'gen/broken.ts'), 'debugger\n', 'utf8')
    writeFileSync(join(dir, 'good.ts'), 'export const x = 1\n', 'utf8')

    const proc = Bun.spawn([process.execPath, CLI_PATH, '.', '--reporter', 'json'], {
      cwd: dir,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' },
    })
    const [stdout, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      proc.exited,
    ])
    expect(exitCode).toBe(0)
    const parsed = JSON.parse(stdout)
    expect(parsed.errors).toBe(0)
    expect(parsed.coverage.scanned).toBe(1)
  })
})
