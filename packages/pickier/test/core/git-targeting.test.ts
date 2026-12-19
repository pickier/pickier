import { afterEach, describe, expect, it } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { resolveGitTargetFiles } from '../../src/git'

const CLI_PATH = resolve(__dirname, '../../bin/cli.ts')
const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pickier-git-target-'))
  tempDirs.push(dir)
  return dir
}

function git(dir: string, ...args: string[]) {
  execFileSync('git', args, {
    cwd: dir,
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  })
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

describe('git-aware targeting (--staged, --changed, --since)', () => {
  it('resolves staged, changed (modified + untracked), and since-ref files accurately', () => {
    const dir = makeTempDir()
    git(dir, 'init', '-b', 'main')
    writeFileSync(join(dir, 'base.ts'), 'export const a = 1\n', 'utf8')
    git(dir, 'add', 'base.ts')
    git(dir, 'commit', '-m', 'init')

    writeFileSync(join(dir, 'second.ts'), 'export const b = 2\n', 'utf8')
    git(dir, 'add', 'second.ts')
    git(dir, 'commit', '-m', 'second')

    // Stage one file, modify another, leave one untracked
    writeFileSync(join(dir, 'staged.ts'), 'export const s = 3\n', 'utf8')
    git(dir, 'add', 'staged.ts')
    writeFileSync(join(dir, 'base.ts'), 'export const a = 10\n', 'utf8')
    writeFileSync(join(dir, 'untracked.ts'), 'export const u = 4\n', 'utf8')

    const stagedFiles = resolveGitTargetFiles({ staged: true, cwd: dir })
    expect(stagedFiles.length).toBe(1)
    expect(stagedFiles[0]).toEndWith('staged.ts')

    const changedFiles = resolveGitTargetFiles({ changed: true, cwd: dir })
    expect(changedFiles.length).toBe(3)
    expect(changedFiles.some(f => f.endsWith('staged.ts'))).toBe(true)
    expect(changedFiles.some(f => f.endsWith('base.ts'))).toBe(true)
    expect(changedFiles.some(f => f.endsWith('untracked.ts'))).toBe(true)

    const sinceFiles = resolveGitTargetFiles({ since: 'HEAD~1', cwd: dir })
    expect(sinceFiles.some(f => f.endsWith('second.ts'))).toBe(true)
    expect(sinceFiles.some(f => f.endsWith('staged.ts'))).toBe(true)
    expect(sinceFiles.some(f => f.endsWith('base.ts'))).toBe(true)
  })

  it('CLI --staged lints only staged files and supports --staged --fix', async () => {
    const dir = makeTempDir()
    git(dir, 'init', '-b', 'main')
    writeFileSync(join(dir, 'clean.ts'), 'export const clean = 1\n', 'utf8')
    git(dir, 'add', 'clean.ts')
    git(dir, 'commit', '-m', 'init')

    // Nothing staged yet -> clean JSON exit 0
    const emptyRes = await runCli(dir, ['--staged', '--reporter', 'json'])
    expect(emptyRes.exitCode).toBe(0)
    expect(JSON.parse(emptyRes.stdout).errors).toBe(0)

    // Unstaged broken file should NOT be checked by --staged
    writeFileSync(join(dir, 'unstaged-bad.ts'), 'debugger\n', 'utf8')
    const stillClean = await runCli(dir, ['--staged', '--reporter', 'json'])
    expect(stillClean.exitCode).toBe(0)

    // Stage a file with debugger -> --staged catches it, --staged --fix removes it
    writeFileSync(join(dir, 'staged-bad.ts'), 'debugger\nexport const ok = 1\n', 'utf8')
    git(dir, 'add', 'staged-bad.ts')

    const failRes = await runCli(dir, ['--staged', '--reporter', 'json'])
    expect(failRes.exitCode).toBe(1)
    expect(JSON.parse(failRes.stdout).issues.some((i: any) => i.ruleId === 'no-debugger')).toBe(true)

    const fixRes = await runCli(dir, ['--staged', '--fix'])
    expect(fixRes.exitCode).toBe(0)
    expect(readFileSync(join(dir, 'staged-bad.ts'), 'utf8')).not.toContain('debugger')
    // Unstaged file remained untouched
    expect(readFileSync(join(dir, 'unstaged-bad.ts'), 'utf8')).toContain('debugger')
  })

  it('throws a clear error when run outside a git repository', () => {
    const dir = makeTempDir()
    expect(() => resolveGitTargetFiles({ staged: true, cwd: dir })).toThrow(/Not inside a git repository/)
  })

  it('rejects flag injection in --since refs', () => {
    const dir = makeTempDir()
    git(dir, 'init', '-b', 'main')
    writeFileSync(join(dir, 'a.ts'), 'export const a = 1\n', 'utf8')
    git(dir, 'add', 'a.ts')
    git(dir, 'commit', '-m', 'init')

    expect(() => resolveGitTargetFiles({ since: '--output=/tmp/evil', cwd: dir })).toThrow(/must not start with "-"/)
    expect(() => resolveGitTargetFiles({ since: '-n', cwd: dir })).toThrow(/must not start with "-"/)
  })
})
