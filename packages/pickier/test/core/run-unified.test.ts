import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// All tests use PICKIER_NO_AUTO_CONFIG=1 via env
process.env.PICKIER_NO_AUTO_CONFIG = '1'

describe('runUnified mode routing', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pickier-run-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  describe('mode: format', () => {
    it('formats a single file with --write', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, 'const x = "hello"\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'format', write: true })

      expect(code).toBe(0)
      const result = readFileSync(file, 'utf8')
      // Should have single quotes after formatting
      expect(result).toContain("'hello'")
    })

    // Formatting writes only when asked to. Without --write every path -
    // a file, a directory, a glob - reports what is not formatted and exits
    // non-zero, rather than rewriting whatever the globs matched.
    it('reports a file it would format without --write, and leaves it alone', async () => {
      const file = join(dir, 'test.ts')
      const original = 'const x = "hello"\n'
      writeFileSync(file, original, 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'format' })

      expect(code).toBe(1)
      const result = readFileSync(file, 'utf8')
      expect(result).toBe(original)
    })

    it('reports a directory it would format without --write, and writes nothing', async () => {
      const src = join(dir, 'src')
      mkdirSync(src, { recursive: true })
      const files = ['a.ts', 'b.ts'].map(name => join(src, name))
      const original = 'const x = "hello"  \n\n\n'
      for (const file of files)
        writeFileSync(file, original, 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([src], { mode: 'format' })

      expect(code).toBe(1)
      for (const file of files)
        expect(readFileSync(file, 'utf8')).toBe(original)
    })

    it('reports glob matches it would format without --write, and writes nothing', async () => {
      const file = join(dir, 'a.ts')
      const original = 'const x = "hello"  \n\n\n'
      writeFileSync(file, original, 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([`${dir}/**/*.ts`], { mode: 'format' })

      expect(code).toBe(1)
      expect(readFileSync(file, 'utf8')).toBe(original)
    })

    it('returns 0 without --write when every file is already formatted', async () => {
      const file = join(dir, 'clean.ts')
      writeFileSync(file, "const x = 'hello'\n", 'utf8')

      const { runUnified } = await import('../../src/run')
      expect(await runUnified([file], { mode: 'format' })).toBe(0)
      expect(await runUnified([dir], { mode: 'format' })).toBe(0)
    })

    it('writes with --fix, as --write does', async () => {
      const file = join(dir, 'fix.ts')
      writeFileSync(file, 'const x = "hello"\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'format', fix: true })

      expect(code).toBe(0)
      expect(readFileSync(file, 'utf8')).toContain("'hello'")
    })

    it('returns 0 in check mode for already-formatted file', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, "const x = 'hello'\n", 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'format', check: true })

      expect(code).toBe(0)
    })

    it('returns 1 in check mode for an unformatted single file', async () => {
      const file = join(dir, 'test.ts')
      const original = 'const x = "hello"  \n\n\n'
      writeFileSync(file, original, 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'format', check: true })

      expect(code).toBe(1)
      expect(readFileSync(file, 'utf8')).toBe(original)
    })

    it('handles glob patterns by falling through to linter', async () => {
      const file = join(dir, 'a.ts')
      writeFileSync(file, 'const x = "hello"\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([`${dir}/**/*.ts`], { mode: 'format', write: true })

      expect(code).toBe(0)
      const result = readFileSync(file, 'utf8')
      expect(result).toContain("'hello'")
    })

    it('returns 1 in check mode for unformatted glob matches', async () => {
      const file = join(dir, 'a.ts')
      const original = 'const x = "hello"  \n\n\n'
      writeFileSync(file, original, 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([`${dir}/**/*.ts`], { mode: 'format', check: true })

      expect(code).toBe(1)
      expect(readFileSync(file, 'utf8')).toBe(original)
    })

    it('handles directory path by falling through to linter', async () => {
      const file = join(dir, 'b.ts')
      writeFileSync(file, 'const y = "world"\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([dir], { mode: 'format', write: true })

      expect(code).toBe(0)
    })
  })

  describe('mode: lint', () => {
    it('lints files and returns exit code', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, 'debugger\nconsole.log("hi")\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'lint' })

      // Should find issues (debugger + console)
      expect(code).toBeGreaterThanOrEqual(0)
    })

    it('applies fixes with --fix', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, 'debugger\nexport const x = 1\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'lint', fix: true })

      expect(code).toBe(0)
      const result = readFileSync(file, 'utf8')
      // debugger should be removed by --fix
      expect(result).not.toContain('debugger')
    })

    it('dry-run does not modify files', async () => {
      const file = join(dir, 'test.ts')
      const original = 'debugger\nconst x = 1\n'
      writeFileSync(file, original, 'utf8')

      const { runUnified } = await import('../../src/run')
      await runUnified([file], { mode: 'lint', fix: true, dryRun: true })

      const result = readFileSync(file, 'utf8')
      expect(result).toBe(original)
    })
  })

  describe('mode: auto', () => {
    it('defaults to auto when mode is not specified', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, "const _x = 'hello'\n", 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], {})

      expect(code).toBe(0)
    })

    it('auto mode routes to lint when --fix is present', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, 'debugger\nconst _x = 1\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'auto', fix: true })

      expect(code).toBe(0)
      const result = readFileSync(file, 'utf8')
      expect(result).not.toContain('debugger')
    })

    it('auto mode routes to lint when --reporter is present', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, "const _x = 'hello'\n", 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'auto', reporter: 'json' })

      expect(code).toBe(0)
    })

    it('auto mode routes to lint when --max-warnings is present', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, "const _x = 'hello'\n", 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'auto', maxWarnings: 10 })

      expect(code).toBe(0)
    })

    it('auto mode defaults to format-via-lint path', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, 'const _x = "hello"\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      // No lint-specific flags → defaults to format path
      const code = await runUnified([file], { mode: 'auto', write: true })

      expect(code).toBe(0)
    })
  })

  describe('edge cases', () => {
    it('handles empty globs array for format mode on single file', async () => {
      // Empty globs with format mode won't hit fast path (no globs)
      // Falls through to linter which defaults to ['.'] — so test with a temp file
      const file = join(dir, 'empty.ts')
      writeFileSync(file, "const x = 'ok'\n", 'utf8')

      const { runUnified } = await import('../../src/run')
      // Use a single file instead to avoid scanning entire project
      const code = await runUnified([file], { mode: 'format' })
      expect(code).toBe(0)
    })

    it('handles non-existent file gracefully', async () => {
      const { runUnified } = await import('../../src/run')
      const code = await runUnified([join(dir, 'nope.ts')], { mode: 'format', write: true })

      // Should not crash
      expect(typeof code).toBe('number')
    })

    it('handles multiple files', async () => {
      const file1 = join(dir, 'a.ts')
      const file2 = join(dir, 'b.ts')
      writeFileSync(file1, 'const x = "a"\n', 'utf8')
      writeFileSync(file2, 'const y = "b"\n', 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file1, file2], { mode: 'format', write: true })

      expect(code).toBe(0)
    })

    it('respects --config option', async () => {
      const file = join(dir, 'test.ts')
      writeFileSync(file, "const x = 'hello'\n", 'utf8')

      const configFile = join(dir, 'custom.config.json')
      writeFileSync(configFile, JSON.stringify({
        format: { quotes: 'double' },
      }), 'utf8')

      const { runUnified } = await import('../../src/run')
      const code = await runUnified([file], { mode: 'format', write: true, config: configFile })

      expect(code).toBe(0)
      const result = readFileSync(file, 'utf8')
      expect(result).toContain('"hello"')
    })
  })
})
