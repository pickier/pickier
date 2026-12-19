import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

export interface GitTargetOptions {
  staged?: boolean
  changed?: boolean
  since?: string
  cwd?: string
}

const GIT_MAX_BUFFER = 64 * 1024 * 1024

function runGit(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function splitNullDelimited(output: string): string[] {
  return output.split('\0').filter(Boolean)
}

/**
 * Resolve existing file paths from git (`--staged`, `--changed`, or `--since <ref>`).
 * Returns deduplicated absolute paths resolved against the git repository root.
 */
export function resolveGitTargetFiles(options: GitTargetOptions): string[] {
  const cwd = options.cwd || process.cwd()
  let repoRoot: string
  try {
    repoRoot = runGit(['rev-parse', '--show-toplevel'], cwd).trim()
  }
  catch {
    throw new Error('Not inside a git repository (required for --staged, --changed, or --since).')
  }

  const relPaths = new Set<string>()
  let fetchedStaged = false

  if (options.staged) {
    const out = runGit(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], repoRoot)
    for (const p of splitNullDelimited(out))
      relPaths.add(p)
    fetchedStaged = true
  }

  if (options.changed) {
    const unstaged = runGit(['diff', '--name-only', '--diff-filter=ACMR', '-z'], repoRoot)
    for (const p of splitNullDelimited(unstaged))
      relPaths.add(p)

    if (!fetchedStaged) {
      const staged = runGit(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], repoRoot)
      for (const p of splitNullDelimited(staged))
        relPaths.add(p)
    }

    const untracked = runGit(['ls-files', '--others', '--exclude-standard', '-z'], repoRoot)
    for (const p of splitNullDelimited(untracked))
      relPaths.add(p)
  }

  if (options.since) {
    const sinceRef = options.since.trim()
    if (!sinceRef || sinceRef.startsWith('-')) {
      throw new Error(`Invalid git ref "${options.since}": ref must not start with "-".`)
    }
    let out: string
    try {
      out = runGit(['diff', '--name-only', '--diff-filter=ACMR', '-z', sinceRef, '--'], repoRoot)
    }
    catch {
      throw new Error(`Failed to diff against git ref "${options.since}". Verify the ref exists.`)
    }
    for (const p of splitNullDelimited(out))
      relPaths.add(p)
  }

  const results: string[] = []
  for (const rel of relPaths) {
    const abs = resolve(repoRoot, rel)
    if (!existsSync(abs))
      continue
    try {
      if (statSync(abs).isFile())
        results.push(abs)
    }
    catch {
      // Skip inaccessible entries
    }
  }
  return results
}
