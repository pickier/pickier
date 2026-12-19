import type { LintIssue, LintOptions, PickierConfig } from './types'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, relative, resolve, sep } from 'node:path'
import { version } from '../package.json'
import { writeFileAtomic } from './utils'

/**
 * Lint results kept between runs (`--cache`, or `lint.cache` in the config).
 *
 * An entry is a file's issues together with a hash of the content they were
 * computed from (plus optional `mtimeMs` and `size` for fast stat-based hits
 * without reading unchanged files from disk). When `mtimeMs`/`size` differ
 * (e.g. a fresh CI checkout reusing a shared cache), it falls back to reading
 * and verifying the content hash. The cache as a whole is only reused by a run
 * with the same Pickier version, the same resolved config - rule functions
 * included, so a changed plugin invalidates it - and the same run options;
 * anything else starts from empty. Runs that write files (`--fix`, `--write`)
 * neither read nor write it.
 * Internal execution failures are retried: they describe a failed check,
 * not a completed result for that content.
 *
 * Entries are keyed by the path relative to the working directory, and an
 * issue's own path is stored as a reference to its file, so the same project
 * checked out somewhere else - every CI job gets a fresh directory - reuses the
 * cache when it is kept outside the checkout (`--cache-location`).
 */
export const DEFAULT_CACHE_LOCATION = '.pickiercache'

/** Stands in for the linted file's own path inside a cached issue. */
const SAME_FILE = ''

export interface FileStatStamp {
  mtimeMs: number
  size: number
  ctimeMs?: number
  ino?: number
}

interface CacheEntry {
  hash: string
  mtimeMs?: number
  size?: number
  ctimeMs?: number
  ino?: number
  issues: LintIssue[]
}

interface CacheFile {
  key: string
  files: Record<string, CacheEntry>
}

export interface LintCache {
  /** Fast-path hit when file mtimeMs and size match the stored stamp without reading file contents. */
  getByStat: (file: string, mtimeMs: number, size: number, ctimeMs?: number, ino?: number) => LintIssue[] | undefined
  /** The cached issues for `file`, if its content is what they were computed from. */
  get: (file: string, content: string, stat?: FileStatStamp) => LintIssue[] | undefined
  set: (file: string, content: string, issues: LintIssue[], stat?: FileStatStamp) => void
  /** Store issues using a precomputed content hash (avoids retaining full file contents in RAM). */
  setWithHash: (file: string, contentHash: string, issues: LintIssue[], stat?: FileStatStamp) => void
  /** Write the cache if anything changed, preserving unvisited entries for incremental runs. */
  save: () => void
}

export function hashContent(content: string): string {
  const bunHash = (globalThis as any).Bun?.hash
  if (typeof bunHash === 'function')
    return bunHash(content).toString(36)
  return createHash('sha256').update(content).digest('base64url').slice(0, 16)
}

/** Rules whose findings depend on sibling files on disk (e.g. dist/ or bin/ mode) rather than only the linted file. */
const CROSS_FILE_RULES = new Set([
  'publint/file-does-not-exist',
  'publint/file-invalid-format',
  'publint/bin-file-not-executable',
  'publint/module-should-be-esm',
  'publint/exports-module-should-be-esm',
  'pickier/import-no-unresolved',
  'pickier/import-no-cycle',
  'pickier/import-named',
  'import/no-unresolved',
  'import/no-cycle',
  'import/named',
])

function isCacheableFile(file: string): boolean {
  // package.json publint rules inspect sibling dist/ and bin/ files on disk
  return basename(file) !== 'package.json'
}

function completedChecks(issues: LintIssue[]): boolean {
  return !issues.some(issue => issue.ruleId.endsWith('-internal') || CROSS_FILE_RULES.has(issue.ruleId))
}

/** The parts of a run that decide its results, as one string. */
function runKey(cfg: PickierConfig, options: LintOptions): string {
  // Exclude presentation-only config fields so changing reporter/verbose/maxWarnings doesn't bust the cache
  const effectiveCfg = {
    ignores: cfg.ignores,
    lint: { extensions: cfg.lint?.extensions },
    format: cfg.format,
    rules: cfg.rules,
    tailwind: cfg.tailwind,
    plugins: cfg.plugins,
    pluginRules: cfg.pluginRules,
  }
  const fingerprint = JSON.stringify({ cfg: effectiveCfg, options: { formatOnly: !!options._formatOnly, fix: !!options.fix, dryRun: !!options.dryRun, ext: options.ext, reportUnusedDisableDirectives: !!options.reportUnusedDisableDirectives } }, (_key, value) =>
    typeof value === 'function' ? `fn:${value.toString()}` : value instanceof RegExp ? `re:${value}` : value)
  return `${version}:${hashContent(fingerprint)}`
}

/** Whether this run may use the cache: asked for, and writing nothing. */
export function cacheApplies(cfg: PickierConfig, options: LintOptions): boolean {
  const asked = options.cache ?? cfg.lint?.cache ?? false
  const writes = (options.fix || options._formatOnly) && !options.dryRun
  return !!asked && !writes
}

export function openLintCache(cfg: PickierConfig, options: LintOptions, location: string = options.cacheLocation ?? cfg.lint?.cacheLocation ?? DEFAULT_CACHE_LOCATION): LintCache {
  const cwd = process.cwd()
  const cwdPrefix = cwd.endsWith(sep) ? cwd : cwd + sep
  const entryKey = (file: string): string => {
    if (file.startsWith(cwdPrefix))
      return file.slice(cwdPrefix.length)
    return relative(cwd, resolve(cwd, file))
  }

  const path = resolve(cwd, location)
  const key = runKey(cfg, options)
  let previous: CacheFile['files'] = {}
  let hadValidCache = false
  try {
    const stored = JSON.parse(readFileSync(path, 'utf8')) as CacheFile
    if (stored.key === key && stored.files && typeof stored.files === 'object') {
      previous = stored.files
      hadValidCache = true
    }
  }
  catch {
    // No cache yet, or unreadable: start empty
  }
  // Preserve unvisited entries from previous cache so targeted/staged runs do not wipe the cache
  const next: CacheFile['files'] = { ...previous }
  let dirty = !hadValidCache

  const hydrate = (entry: CacheEntry, file: string): LintIssue[] => {
    if (entry.issues.length === 0)
      return []
    return entry.issues.map(issue => issue.filePath === SAME_FILE ? { ...issue, filePath: file } : issue)
  }

  return {
    getByStat(file, mtimeMs, size, ctimeMs, ino) {
      if (!isCacheableFile(file))
        return undefined
      const k = entryKey(file)
      const entry = previous[k]
      const ctimeOk = ctimeMs === undefined || entry?.ctimeMs === undefined || entry.ctimeMs === ctimeMs
      const inoOk = ino === undefined || entry?.ino === undefined || entry.ino === ino
      if (entry && entry.mtimeMs === mtimeMs && entry.size === size && ctimeOk && inoOk && completedChecks(entry.issues)) {
        next[k] = entry
        return hydrate(entry, file)
      }
      return undefined
    },
    get(file, content, stat) {
      if (!isCacheableFile(file))
        return undefined
      const k = entryKey(file)
      const entry = previous[k]
      if (entry && entry.hash === hashContent(content) && completedChecks(entry.issues)) {
        if (stat && (entry.mtimeMs !== stat.mtimeMs || entry.size !== stat.size || entry.ctimeMs !== stat.ctimeMs || entry.ino !== stat.ino)) {
          next[k] = { ...entry, mtimeMs: stat.mtimeMs, size: stat.size, ...(stat.ctimeMs !== undefined ? { ctimeMs: stat.ctimeMs } : {}), ...(stat.ino !== undefined ? { ino: stat.ino } : {}) }
          dirty = true
        }
        else {
          next[k] = entry
        }
        return hydrate(entry, file)
      }
      return undefined
    },
    set(file, content, issues, stat) {
      this.setWithHash(file, hashContent(content), issues, stat)
    },
    setWithHash(file, contentHash, issues, stat) {
      const k = entryKey(file)
      if (!isCacheableFile(file) || !completedChecks(issues)) {
        if (Object.prototype.hasOwnProperty.call(next, k)) {
          delete next[k]
          dirty = true
        }
        return
      }
      next[k] = {
        hash: contentHash,
        ...(stat
          ? {
              mtimeMs: stat.mtimeMs,
              size: stat.size,
              ...(stat.ctimeMs !== undefined ? { ctimeMs: stat.ctimeMs } : {}),
              ...(stat.ino !== undefined ? { ino: stat.ino } : {}),
            }
          : {}),
        issues: issues.map(issue => issue.filePath === file ? { ...issue, filePath: SAME_FILE } : issue),
      }
      dirty = true
    },
    save() {
      if (!dirty && hadValidCache)
        return
      try {
        mkdirSync(dirname(path), { recursive: true })
        writeFileAtomic(path, JSON.stringify({ key, files: next } satisfies CacheFile))
      }
      catch {
        // A cache that cannot be written only costs the next run time
      }
    },
  }
}
