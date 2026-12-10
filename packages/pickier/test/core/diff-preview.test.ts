import { afterEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { formatUnifiedDiff } from '../../src/diff'

const CLI_PATH = resolve(__dirname, '../../bin/cli.ts')
const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pickier-diff-'))
  tempDirs.push(dir)
  return dir
}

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

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('--diff unified diff preview mode', () => {
  it('formatUnifiedDiff produces standard unified diff hunks and empty string when identical', () => {
    expect(formatUnifiedDiff('a.ts', 'const a = 1\n', 'const a = 1\n')).toBe('')

    const diff = formatUnifiedDiff('src/app.ts', 'const a = "hello";\nconst b = 2\n', 'const a = \'hello\'\nconst b = 2\n')
    expect(diff).toContain('--- a/src/app.ts')
    expect(diff).toContain('+++ b/src/app.ts')
    expect(diff).toContain('@@ -1,2 +1,2 @@')
    expect(diff).toContain('-const a = "hello";')
    expect(diff).toContain('+const a = \'hello\'')
    expect(diff).toContain(' const b = 2')
  })

  it('CLI --format --diff prints unified diff without modifying files on disk', async () => {
    const dir = makeTempDir()
    const file = join(dir, 'Card.stx')
    // Four attributes on one line: over the default limit of three.
    const original = '<Card title="Hi" subtitle="World" id="c" role="note" />\n'
    writeFileSync(file, original, 'utf8')

    const res = await runCli(dir, ['Card.stx', '--format', '--diff'])
    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('--- a/Card.stx')
    expect(res.stdout).toContain('+++ b/Card.stx')
    expect(res.stdout).toContain('-<Card title="Hi" subtitle="World" id="c" role="note" />')
    expect(res.stdout).toContain('+  title="Hi" subtitle="World" id="c"')
    // File on disk must remain completely untouched
    expect(readFileSync(file, 'utf8')).toBe(original)
  })

  it('CLI --fix --diff previews lint fixes without writing to disk', async () => {
    const dir = makeTempDir()
    const file = join(dir, 'sample.ts')
    const original = 'debugger\nexport const x = 1\n'
    writeFileSync(file, original, 'utf8')

    const res = await runCli(dir, ['sample.ts', '--fix', '--diff'])
    expect(res.stdout).toContain('--- a/sample.ts')
    expect(res.stdout).toContain('-debugger')
    expect(readFileSync(file, 'utf8')).toBe(original)
  })
})
