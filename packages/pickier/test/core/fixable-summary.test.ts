import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'bun:test'

const CLI_PATH = resolve(__dirname, '../../bin/cli.ts')
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0)
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

async function runCli(cwd: string, args: string[]) {
  const proc = Bun.spawn([process.execPath, CLI_PATH, ...args], {
    cwd,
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

const HINT = 'potentially fixable with the `--fix` option'

describe('the fixable-issue hint in the lint summary', () => {
  /**
   * A plain lint run should advertise `--fix`. A run that already applied it
   * should not: what is still reported is, by definition, what `--fix` could
   * not fix, and pointing at `--fix` again sends the reader in a circle.
   */
  it('appears on a plain lint run and is gone after --fix', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-fixable-hint-'))
    tempDirs.push(dir)
    // A fixable warning (four attributes on one line, over the default limit
    // of three) plus an error no fixer can resolve (require-for-key).
    writeFileSync(
      join(dir, 'List.stx'),
      '<li :for="x in items" class="row" id="r" title="Row"></li>\n',
      'utf8',
    )

    const plain = await runCli(dir, ['List.stx'])
    expect(plain.stdout).toContain('stx/max-attributes-per-line')
    expect(plain.stdout).toContain(HINT)

    const fixed = await runCli(dir, ['List.stx', '--fix'])
    expect(fixed.stdout).not.toContain(HINT)
    // The unfixable error is still reported, so the hint is not being hidden
    // along with the problems it described.
    expect(fixed.stdout).toContain('stx/require-for-key')
    expect(fixed.exitCode).toBe(1)
  })
})
