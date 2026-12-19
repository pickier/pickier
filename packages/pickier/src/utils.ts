import type { PickierConfig, PickierOptions, RuleSeverity, RulesConfigMap } from './types'
import { existsSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, extname, isAbsolute, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { defaultConfig } from './config'

/**
 * Atomically write a UTF-8 file by writing to a sibling temp file and renaming.
 * Preserves existing file permissions when overwriting and cleans up on error.
 */
export function writeFileAtomic(filePath: string, content: string): void {
  let mode: number | undefined
  try {
    mode = statSync(filePath).mode & 0o777
  }
  catch {
    // New file — use default umask permissions
  }
  const tmpPath = join(dirname(filePath), `.pickier-tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  try {
    writeFileSync(tmpPath, content, mode !== undefined ? { encoding: 'utf8', mode } : 'utf8')
    renameSync(tmpPath, filePath)
  }
  catch (err) {
    try {
      unlinkSync(tmpPath)
    }
    catch {
      // Ignore cleanup errors
    }
    throw err
  }
}

/**
 * Maximum number of fixer passes to run.
 * This prevents infinite loops when fixers keep modifying content.
 */
export const MAX_FIXER_PASSES = 5

// ---------------------------------------------------------------------------
// Homegrown glob — uses Bun.Glob when available, falls back to Node fs walk.
// Matches the tinyglobby API subset used in this project:
//   glob(patterns, { dot?, ignore?, onlyFiles?, absolute? })
// ---------------------------------------------------------------------------

interface GlobOptions {
  dot?: boolean
  ignore?: string[]
  onlyFiles?: boolean
  absolute?: boolean
  cwd?: string
}

/**
 * Convert a glob pattern to a RegExp.
 * Supports: * ** ? [...] and negation is handled at call-site.
 */
function globToRegex(pattern: string): RegExp {
  let src = ''
  let i = 0
  while (i < pattern.length) {
    const ch = pattern[i]
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        // **/ matches zero or more complete path segments (preserving slash boundaries)
        if (pattern[i + 2] === '/') {
          src += '(?:.*/)?'
          i += 3
        }
        else {
          src += '.*'
          i += 2
        }
      }
      else {
        // * matches anything except /
        src += '[^/]*'
        i++
      }
    }
    else if (ch === '?') {
      src += '[^/]'
      i++
    }
    else if (ch === '{') {
      const end = pattern.indexOf('}', i + 1)
      if (end === -1) {
        src += '\\{'
        i++
      }
      else {
        const inner = pattern.slice(i + 1, end)
        const parts = inner.split(',').map(p => p.replace(/[.+^${}()|\\[\]*?]/g, '\\$&'))
        src += `(?:${parts.join('|')})`
        i = end + 1
      }
    }
    else if (ch === '[') {
      let end = i + 1
      if (end < pattern.length && (pattern[end] === '!' || pattern[end] === '^'))
        end++
      if (end < pattern.length && pattern[end] === ']')
        end++
      while (end < pattern.length && pattern[end] !== ']') {
        if (pattern[end] === '\\' && end + 1 < pattern.length)
          end += 2
        else
          end++
      }
      if (end >= pattern.length) {
        src += '\\['
        i++
      }
      else {
        const body = pattern.slice(i + 1, end)
        src += body.startsWith('!') ? `[^${body.slice(1)}]` : `[${body}]`
        i = end + 1
      }
    }
    else if (('.+^$' + '{}()|\\').includes(ch)) {
      src += `\\${ch}`
      i++
    }
    else {
      src += ch
      i++
    }
  }
  try {
    return new RegExp(`^${src}$`)
  }
  catch {
    return new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
  }
}

/**
 * A matcher for *positive* path globs — the mirror of `createIgnoreMatcher`,
 * for config that opts files in rather than out.
 *
 * Patterns are relative to `cwd`, the way a project's config writes them, and
 * are tested against each file's project-relative POSIX path as well as its
 * absolute path, so an absolute pattern works too. An empty list matches
 * nothing.
 */
export function createPathGlobMatcher(
  globs: readonly string[],
  cwd: string = process.cwd(),
): (filePath: string) => boolean {
  const patterns = globs
    .map(g => toPosixPath(String(g ?? '').trim()))
    .filter(g => g.length > 0 && !g.startsWith('!'))
  if (patterns.length === 0)
    return () => false

  const regexes = patterns.map(globToRegex)
  const absoluteCwd = toPosixPath(resolve(cwd)).replace(/\/$/, '')
  const cwdPrefixes = [`${absoluteCwd}/`]
  try {
    const realCwd = toPosixPath(realpathSync(absoluteCwd)).replace(/\/$/, '')
    if (realCwd && realCwd !== absoluteCwd)
      cwdPrefixes.push(`${realCwd}/`)
  }
  catch {
    // Non-existent cwd; fall back to lexical path only.
  }

  const stripPrefix = (p: string): string | null => {
    for (const prefix of cwdPrefixes) {
      if (p.startsWith(prefix))
        return p.slice(prefix.length)
    }
    return null
  }

  return (filePath: string): boolean => {
    const abs = toPosixPath(resolve(absoluteCwd, toPosixPath(filePath)))
    let rel = stripPrefix(abs)
    if (rel === null) {
      try {
        rel = stripPrefix(toPosixPath(realpathSync(abs)))
      }
      catch {
        // In-memory or non-existent path; use lexical path.
      }
    }
    const candidate = rel ?? abs
    for (let i = 0; i < regexes.length; i++) {
      if (regexes[i]!.test(candidate) || regexes[i]!.test(abs))
        return true
    }
    return false
  }
}

type IgnoreMatcher = (absPath: string) => boolean

/**
 * Walk a directory recursively, yielding file paths.
 * Skips directories matching ignore patterns and guards against symlink cycles.
 */
function* walkDirWithMatcher(dir: string, ignoreMatcher: IgnoreMatcher, dot: boolean, visited: Set<string> = new Set()): Generator<string> {
  try {
    const real = realpathSync(dir)
    if (visited.has(real))
      return
    visited.add(real)
  }
  catch {
    return
  }
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  }
  catch {
    return
  }
  for (const ent of entries) {
    const name = ent.name
    if (!dot && name.charCodeAt(0) === 46) continue
    const full = join(dir, name)
    if (ignoreMatcher(full)) continue
    if (ent.isDirectory()) {
      yield* walkDirWithMatcher(full, ignoreMatcher, dot, visited)
    }
    else if (ent.isFile()) {
      yield full
    }
    else if (ent.isSymbolicLink()) {
      try {
        const st = statSync(full)
        if (st.isDirectory())
          yield* walkDirWithMatcher(full, ignoreMatcher, dot, visited)
        else if (st.isFile())
          yield full
      }
      catch {
        // skip broken symlinks
      }
    }
  }
}

function* walkDir(dir: string, ignore: string[], dot: boolean, cwd: string): Generator<string> {
  yield* walkDirWithMatcher(dir, createIgnoreMatcher(ignore, cwd), dot)
}

function toRelativeFromCwd(full: string, cwd: string): string {
  const prefix = cwd.endsWith(sep) ? cwd : `${cwd}${sep}`
  if (full.startsWith(prefix))
    return full.slice(prefix.length)
  if (full.startsWith(`${cwd}/`))
    return full.slice(cwd.length + 1)
  return full
}

/**
 * Glob files matching the given patterns.
 * Prunes ignored directories during traversal so large dependency trees
 * (`node_modules`, `.git`, etc.) are never enumerated, and deduplicates matches.
 */
export async function glob(patterns: string[], opts: GlobOptions = {}): Promise<string[]> {
  const cwd = resolve(opts.cwd ?? process.cwd())
  const ignore = opts.ignore ?? []
  const dot = opts.dot ?? false
  const absolute = opts.absolute ?? true
  const ignoreMatcher = createIgnoreMatcher(ignore, cwd)

  const results: string[] = []
  const seen = new Set<string>()
  const pushResult = (full: string): void => {
    const out = absolute ? full : toRelativeFromCwd(full, cwd)
    if (!seen.has(out)) {
      seen.add(out)
      results.push(out)
    }
  }

  for (const pattern of patterns) {
    // An existing literal path takes precedence over glob syntax (e.g. [slug].stx)
    const literal = isAbsolute(pattern) ? pattern : join(cwd, pattern)
    const target = statSync(literal, { throwIfNoEntry: false })
    if (target?.isFile()) {
      if (!ignoreMatcher(literal))
        pushResult(literal)
      continue
    }
    if (target?.isDirectory()) {
      for (const f of walkDirWithMatcher(literal, ignoreMatcher, dot))
        pushResult(f)
      continue
    }
    if (!/[*?[{]/.test(pattern))
      continue

    // Extract the longest static directory prefix before any glob metacharacter so
    // absolute globs outside `cwd` (e.g. `/tmp/dir/*.ts`) and scoped globs (`src/**/*.ts`)
    // walk only the target subtree while still pruning ignored directories.
    const posixPattern = toPosixPath(pattern)
    const magicIdx = posixPattern.search(/[*?[{]/)
    let walkRoot = cwd
    let matchPattern = posixPattern
    if (magicIdx > 0) {
      const slashBeforeMagic = posixPattern.lastIndexOf('/', magicIdx)
      if (slashBeforeMagic >= 0) {
        const prefixDir = slashBeforeMagic === 0 ? '/' : posixPattern.slice(0, slashBeforeMagic)
        const resolvedPrefix = isAbsolute(prefixDir) ? prefixDir : join(cwd, prefixDir)
        if (statSync(resolvedPrefix, { throwIfNoEntry: false })?.isDirectory()) {
          walkRoot = resolvedPrefix
          matchPattern = posixPattern.slice(slashBeforeMagic + 1)
        }
      }
    }

    const re = globToRegex(matchPattern)
    const walkRootPrefix = walkRoot.endsWith(sep) ? walkRoot : `${walkRoot}${sep}`
    for (const f of walkDirWithMatcher(walkRoot, ignoreMatcher, dot)) {
      const relToRoot = f.startsWith(walkRootPrefix) ? f.slice(walkRootPrefix.length) : toRelativeFromCwd(f, cwd)
      const relToCwd = toRelativeFromCwd(f, cwd)
      if (re.test(relToRoot) || re.test(toPosixPath(relToRoot)) || re.test(toPosixPath(relToCwd)) || re.test(toPosixPath(f)))
        pushResult(f)
    }
  }
  return results
}

/**
 * Concurrency limiter — runs at most `concurrency` async tasks simultaneously.
 * Returns a scheduler function identical in signature to p-limit:
 *   const limit = createLimiter(8)
 *   await Promise.all(items.map(x => limit(() => process(x))))
 */
export function createLimiter(concurrency: number): <T>(fn: () => Promise<T>) => Promise<T> {
  const maxConcurrent = Number.isFinite(concurrency) && concurrency >= 1 ? Math.floor(concurrency) : 1
  let active = 0
  const queue: Array<() => void> = []
  let head = 0

  const next = () => {
    if (head < queue.length && active < maxConcurrent) {
      active++
      const task = queue[head++]!
      if (head > 64 && head * 2 >= queue.length) {
        queue.splice(0, head)
        head = 0
      }
      task()
    }
  }

  return <T>(fn: () => Promise<T>): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        let p: Promise<T>
        try {
          p = fn()
        }
        catch (err) {
          active--
          reject(err)
          next()
          return
        }
        Promise.resolve(p).then(
          (val) => {
            active--
            resolve(val)
            next()
          },
          (err) => {
            active--
            reject(err)
            next()
          },
        )
      }
      if (active < maxConcurrent) {
        active++
        run()
      }
      else {
        queue.push(run)
      }
    })
  }
}

/**
 * Environment variable configuration with defaults.
 * Centralized to avoid scattered parsing and provide documentation.
 */
export interface EnvConfig {
  readonly TRACE: boolean
  readonly TIMEOUT_MS: number
  readonly RULE_TIMEOUT_MS: number
  readonly CONCURRENCY: number
  readonly DIAGNOSTICS: boolean
  readonly FAIL_ON_WARNINGS: boolean
  readonly NO_AUTO_CONFIG: boolean
  readonly WORKERS: number | null
}

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '')
    return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

export const ENV: EnvConfig = {
  /** Enable verbose trace logging. Set PICKIER_TRACE=1 to enable. */
  get TRACE(): boolean {
    return process.env.PICKIER_TRACE === '1'
  },
  /** Glob timeout in milliseconds. Default: 8000ms */
  get TIMEOUT_MS(): number {
    return parsePositiveIntEnv(process.env.PICKIER_TIMEOUT_MS, 8000)
  },
  /** Per-rule timeout in milliseconds. Default: 5000ms */
  get RULE_TIMEOUT_MS(): number {
    return parsePositiveIntEnv(process.env.PICKIER_RULE_TIMEOUT_MS, 5000)
  },
  /** Parallel file processing concurrency. Default: 8 */
  get CONCURRENCY(): number {
    return parsePositiveIntEnv(process.env.PICKIER_CONCURRENCY, 8)
  },
  /** Enable diagnostics mode. Set PICKIER_DIAGNOSTICS=1 to enable. */
  get DIAGNOSTICS(): boolean {
    return process.env.PICKIER_DIAGNOSTICS === '1'
  },
  /** Treat warnings as errors. Set PICKIER_FAIL_ON_WARNINGS=1 to enable. */
  get FAIL_ON_WARNINGS(): boolean {
    return process.env.PICKIER_FAIL_ON_WARNINGS === '1'
  },
  /** Disable auto-loading of config. Set PICKIER_NO_AUTO_CONFIG=1 to disable. */
  get NO_AUTO_CONFIG(): boolean {
    return process.env.PICKIER_NO_AUTO_CONFIG === '1'
  },
  /**
   * Worker threads for a CLI run over many files. Unset picks one per core
   * (leaving one for the main thread); 0 or 1 lints on the main thread only.
   */
  get WORKERS(): number | null {
    const raw = process.env.PICKIER_WORKERS
    if (raw === undefined || raw === '')
      return null
    const n = Number(raw)
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null
  },
}

/**
 * Paths that are never anybody's source, and are therefore ignored no matter
 * what a project's config says.
 *
 * A project that sets `ignores` REPLACES the defaults — which is what you want
 * for a list of the project's own directories, and a trap for the essential entries
 * nobody meant to opt out of. Every stacks app ships a `config/code-style.ts`
 * with an `ignores` array, so every stacks app was linting its dependencies:
 * `node_modules` was in the defaults, the project list did not repeat it, and
 * the defaults were gone. Nothing in the output says "these 40,000 findings are
 * in code you did not write" — it just gets slower and noisier, and a rule that
 * fires inside a published package is one nobody can act on.
 *
 * Deliberately just these. `dist`, `coverage`, `.github` and the rest stay
 * overridable, because linting your own build output or your workflows is a
 * reasonable thing to want. Dependency package caches in `node_modules` and `zig-pkg`, and the
 * object database in `.git`, are not project source.
 */
export const ALWAYS_IGNORES: readonly string[] = [
  '**/node_modules/**',
  '**/zig-pkg/**',
  '**/.git/**',
]

/**
 * Universal ignore patterns that should apply everywhere.
 * These are always excluded regardless of project-specific config.
 */
export const UNIVERSAL_IGNORES: readonly string[] = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/.git/**',
  '**/.next/**',
  '**/.nuxt/**',
  '**/.output/**',
  '**/.vercel/**',
  '**/.netlify/**',
  '**/.cache/**',
  '**/.turbo/**',
  '**/.vscode/**',
  '**/.idea/**',
  '**/.zed/**',
  '**/.cursor/**',
  '**/.claude/**',
  '**/.github/**',
  '**/coverage/**',
  '**/.nyc_output/**',
  '**/.tmp/**',
  '**/.temp/**',
  '**/vendor/**',
  '**/pantry/**',
  '**/target/**', // Rust
  '**/zig-pkg/**', // Zig compiler-managed source dependencies
  '**/zig-cache/**', // Zig
  '**/zig-out/**', // Zig
  '**/.zig-cache/**', // Zig
  '**/__pycache__/**', // Python
  '**/.pytest_cache/**', // Python
  '**/venv/**', // Python
  '**/.venv/**', // Python
  '**/out/**',
  '**/.DS_Store',
  '**/Thumbs.db',
] as const

/**
 * Parse a rule configuration value and return its settings.
 * Handles both string format ('error', 'warn', 'off') and array format (['error', options]).
 */
export function getRuleSetting(rulesConfig: RulesConfigMap, ruleId: string): { enabled: boolean, severity?: 'error' | 'warning', options?: any } {
  let raw = rulesConfig[ruleId as keyof RulesConfigMap] as any
  // Fallback: try alternative prefix (general/ <-> pickier/) for backward compatibility
  if (raw === undefined) {
    const slash = ruleId.indexOf('/')
    if (slash > 0) {
      const prefix = ruleId.slice(0, slash)
      const name = ruleId.slice(slash + 1)
      const altPrefix = prefix === 'general' ? 'pickier' : prefix === 'pickier' ? 'general' : null
      if (altPrefix)
        raw = rulesConfig[`${altPrefix}/${name}` as keyof RulesConfigMap] as any
      // Also try bare rule name
      if (raw === undefined)
        raw = rulesConfig[name as keyof RulesConfigMap] as any
    }
  }
  let sev: 'error' | 'warning' | undefined
  let opts: any
  if (typeof raw === 'string') {
    if (raw === 'error')
      sev = 'error'
    else if (raw === 'warn' || raw === 'warning')
      sev = 'warning'
  }
  else if (Array.isArray(raw) && typeof raw[0] === 'string') {
    const s = raw[0]
    if (s === 'error')
      sev = 'error'
    else if (s === 'warn' || s === 'warning')
      sev = 'warning'
    opts = raw[1]
  }
  return { enabled: !!sev, severity: sev, options: opts }
}

/**
 * Normalize a raw rule config value into a severity.
 *
 * Accepts both the string form (`'error'`) and the array form
 * (`['warn', options]`). Returns `'off'` for an explicit opt-out and
 * `undefined` when the rule is not configured at all — the two are different
 * answers, and only the caller knows what an unconfigured rule should default
 * to (plugin rules default to disabled, built-in rules do not).
 */
export function normalizeRuleSeverity(raw: unknown): 'off' | 'warning' | 'error' | undefined {
  const s = Array.isArray(raw) ? raw[0] : raw
  if (typeof s !== 'string')
    return undefined
  if (s === 'off')
    return 'off'
  if (s === 'error')
    return 'error'
  if (s === 'warn' || s === 'warning')
    return 'warning'
  return undefined
}

/**
 * The single severity gate every rule passes through before it runs.
 *
 * A rule is configurable from either config map — `rules` and `pluginRules`
 * are both user-facing and people reasonably reach for whichever they saw
 * first — and under any of its aliases: the id it reports as (`no-console`),
 * the plugin-qualified id (`style/quotes`), or the legacy camelCase key the
 * built-in scan was originally written against (`noConsole`). Pass the
 * reported id first and aliases in descending priority; the first configured
 * one wins, so an explicit `'no-console': 'off'` beats an inherited
 * `noConsole: 'warn'`.
 *
 * Returns the severity issues should be reported at, or `undefined` when the
 * rule is off — callers must not run a rule that resolves to `undefined`.
 */
export function resolveRuleSeverity(
  cfg: Pick<PickierConfig, 'rules' | 'pluginRules'>,
  ruleId: string,
  aliases: string[] = [],
  fallback?: RuleSeverity,
): 'warning' | 'error' | undefined {
  for (const id of [ruleId, ...aliases]) {
    const configured
      = normalizeRuleSeverity((cfg.rules as any)?.[id])
        ?? normalizeRuleSeverity((cfg.pluginRules as any)?.[id])
    if (configured)
      return configured === 'off' ? undefined : configured
  }
  const def = normalizeRuleSeverity(fallback)
  return def === 'off' ? undefined : def
}

/**
 * True when a rule is explicitly switched off in either config map.
 *
 * Distinct from `resolveRuleSeverity`: this answers "did the user opt out?"
 * for call sites whose default is enabled, where an unconfigured rule must
 * keep running.
 */
export function isRuleOff(cfg: Pick<PickierConfig, 'rules' | 'pluginRules'>, ruleId: string): boolean {
  return normalizeRuleSeverity((cfg.rules as any)?.[ruleId]) === 'off'
    || normalizeRuleSeverity((cfg.pluginRules as any)?.[ruleId]) === 'off'
}

let _colorOverride: boolean | undefined

/**
 * Override color output programmatically (used by CLI `--no-color` / `--color`).
 * Pass `undefined` to restore automatic `NO_COLOR` / `FORCE_COLOR` detection.
 */
export function setColorEnabled(enabled: boolean | undefined): void {
  _colorOverride = enabled
}

/**
 * Whether ANSI color codes should be emitted.
 * Respects explicit override (`--no-color`), `NO_COLOR` (https://no-color.org/),
 * and `FORCE_COLOR=0`.
 */
export function isColorEnabled(): boolean {
  if (_colorOverride !== undefined)
    return _colorOverride
  if (process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== '')
    return false
  if (process.env.FORCE_COLOR === '0')
    return false
  return true
}

/** Strip ANSI CSI escape sequences (used when writing plain-text reports to `--output-file`). */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1B\[[0-9;]*m/g, '')
}

/**
 * Colorize console output (simple ANSI colors)
 */
export function colorize(code: string, text: string): string {
  if (!isColorEnabled())
    return text
  return `\x1B[${code}m${text}\x1B[0m`
}

export function green(text: string): string {
  return colorize('32', text)
}

export function red(text: string): string {
  return colorize('31', text)
}

export function yellow(text: string): string {
  return colorize('33', text)
}

export function blue(text: string): string {
  return colorize('34', text)
}

export function gray(text: string): string {
  return colorize('90', text)
}

export function bold(text: string): string {
  return colorize('1', text)
}

export function underline(text: string): string {
  if (!isColorEnabled())
    return text
  return `\x1B[4m${text}\x1B[24m`
}

export const colors: {
  green: (text: string) => string
  red: (text: string) => string
  yellow: (text: string) => string
  blue: (text: string) => string
  gray: (text: string) => string
  bold: (text: string) => string
  underline: (text: string) => string
} = {
  green,
  red,
  yellow,
  blue,
  gray,
  bold,
  underline,
}

// Shared CLI utilities (moved from cli/utils.ts)
export function mergeConfig(base: PickierConfig, override: PickierOptions): PickierConfig {
  // Merge ignores arrays: combine base + override, deduplicate
  const mergedIgnores = override.ignores
    ? [...new Set([...(base.ignores || []), ...override.ignores])]
    : base.ignores

  const mergedPluginRules: Record<string, any> = {
    ...((base as any).pluginRules || {}),
    ...((override as any).pluginRules || {}),
  }

  // Auto-enable sort-tailwind-classes when tailwind.enabled is true
  // (unless the user has already explicitly configured the rule)
  const tailwindCfg = override.tailwind ?? (base as any).tailwind
  if (tailwindCfg?.enabled && !Object.prototype.hasOwnProperty.call(mergedPluginRules, 'pickier/sort-tailwind-classes')) {
    mergedPluginRules['pickier/sort-tailwind-classes'] = 'warn'
  }

  return {
    ...base,
    ...override,
    verbose: override.verbose ?? base.verbose,
    ignores: mergedIgnores,
    lint: { ...base.lint, ...(override.lint || {}) },
    format: { ...base.format, ...(override.format || {}) },
    rules: { ...base.rules, ...(override.rules || {}) },
    pluginRules: mergedPluginRules as any,
  } as PickierConfig
}

function stripJsonc(raw: string): string {
  // Strip // and /* */ comments outside strings, plus trailing commas before } or ]
  let out = ''
  let i = 0
  let inStr = false
  while (i < raw.length) {
    const ch = raw[i]!
    if (inStr) {
      out += ch
      if (ch === '\\' && i + 1 < raw.length) {
        out += raw[++i]!
      }
      else if (ch === '"') {
        inStr = false
      }
      i++
      continue
    }
    if (ch === '"') {
      inStr = true
      out += ch
      i++
      continue
    }
    if (ch === '/' && raw[i + 1] === '/') {
      while (i < raw.length && raw[i] !== '\n') i++
      continue
    }
    if (ch === '/' && raw[i + 1] === '*') {
      i += 2
      while (i + 1 < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++
      i = Math.min(raw.length, i + 2)
      continue
    }
    out += ch
    i++
  }
  return out.replace(/,(\s*[}\]])/g, '$1')
}

// Cached copy of defaultConfig for NO_AUTO_CONFIG fast path
let _cachedDefaultConfig: PickierConfig | null = null

export async function loadConfigFromPath(pathLike: string | undefined): Promise<PickierConfig> {
  if (!pathLike) {
    // Skip auto-loading in test environment
    if (ENV.NO_AUTO_CONFIG) {
      if (!_cachedDefaultConfig)
        _cachedDefaultConfig = mergeConfig(defaultConfig, {})
      return _cachedDefaultConfig
    }

    // Auto-load config via bunfig (searches pickier.config.ts, .config/pickier.ts, etc.)
    try {
      const { getConfig } = await import('./config')
      const cfg = await getConfig()
      return mergeConfig(defaultConfig, cfg)
    }
    catch {
      // If bunfig loading fails, fall back to defaultConfig
    }
    // Return a copy to avoid mutation of shared defaultConfig
    return mergeConfig(defaultConfig, {})
  }

  const abs = isAbsolute(pathLike) ? pathLike : resolve(process.cwd(), pathLike)
  if (!existsSync(abs)) {
    console.error(`[pickier:warn] Config file not found: ${abs}. Using default config values.`)
    return mergeConfig(defaultConfig, {})
  }
  const ext = extname(abs).toLowerCase()

  if (ext === '.json' || ext === '.jsonc') {
    try {
      const raw = readFileSync(abs, 'utf8')
      const parsed = JSON.parse(ext === '.jsonc' ? stripJsonc(raw) : raw) as PickierOptions
      return mergeConfig(defaultConfig, parsed)
    }
    catch (err: any) {
      console.error(`[pickier:warn] Failed to parse config file ${abs}: ${err?.message || err}. Using default config values.`)
      return mergeConfig(defaultConfig, {})
    }
  }

  try {
    const mod = await import(pathToFileURL(abs).href)
    return mergeConfig(defaultConfig, (mod.default || mod) as PickierOptions)
  }
  catch (err: any) {
    console.error(`[pickier:warn] Failed to load config file ${abs}: ${err?.message || err}. Using default config values.`)
    return mergeConfig(defaultConfig, {})
  }
}

export function expandPatterns(patterns: string[]): string[] {
  return patterns.map((p) => {
    const hasMagic = /[*?[\]{}()!]/.test(p)
    if (hasMagic)
      return p
    // Check filesystem first so directories containing dots (e.g. `packages/v1.0`) are treated as directories
    const abs = isAbsolute(p) ? p : resolve(process.cwd(), p)
    const st = statSync(abs, { throwIfNoEntry: false })
    if (st?.isDirectory())
      return `${p.replace(/\/$/, '')}/**/*`
    if (st?.isFile())
      return p
    // If it's a file-like input with extension, keep as-is
    if (/\.[A-Z0-9]+$/i.test(p))
      return p
    return `${p.replace(/\/$/, '')}/**/*`
  })
}

export function isCodeFile(file: string, allowedExts: Set<string>): boolean {
  const idx = file.lastIndexOf('.')
  if (idx < 0)
    return false
  const ext = file.slice(idx).toLowerCase()
  return allowedExts.has(ext)
}

// Basic POSIX-like normalization for matching
function toPosixPath(p: string): string {
  // Called for every path a run looks at; most need no change
  if (!p.includes('\\') && !p.includes('//'))
    return p
  return p.replace(/\\/g, '/').replace(/\/+/g, '/')
}

interface CompiledIgnorePattern {
  raw: string
  negated: boolean
  kind: 'extension' | 'segment' | 'suffix' | 'path' | 'regex'
  value: string
  regex?: RegExp
}

function compileIgnoreGlobs(ignoreGlobs: readonly string[]): CompiledIgnorePattern[] {
  const compiled: CompiledIgnorePattern[] = []
  for (const g of ignoreGlobs) {
    let gg = toPosixPath(g.trim())
    if (!gg)
      continue
    let negated = false
    if (gg.startsWith('!') && !gg.startsWith('!(')) {
      negated = true
      gg = gg.slice(1).trim()
      if (!gg)
        continue
    }

    // Literal files and directories are relative to the project root unless absolute.
    if (!/[*?[\]{}]|[+@!]\(/.test(gg)) {
      compiled.push({ raw: g.trim(), negated, kind: 'path', value: gg.replace(/\/$/, '') })
      continue
    }

    // handle file extension patterns like **/*.test.ts or **/*.spec.ts
    const filePattern = gg.match(/^\*\*\/\*\.([^/*?[\]{}]+)$/)
    if (filePattern) {
      compiled.push({ raw: g.trim(), negated, kind: 'extension', value: filePattern[1] })
      continue
    }

    // handle patterns like any-depth/name/any-depth (including dot-prefixed names)
    const m = gg.match(/^\*\*\/([^/*?[\]{}]+)\/\*\*$/)
    if (m) {
      compiled.push({ raw: g.trim(), negated, kind: 'segment', value: m[1] })
      continue
    }

    // handle any-depth/name (no trailing any-depth)
    const m2 = gg.match(/^\*\*\/([^/*?[\]{}]+)\/?$/)
    if (m2) {
      compiled.push({ raw: g.trim(), negated, kind: 'suffix', value: m2[1].replace(/\/$/, '') })
      continue
    }

    // Skip unsupported extglob patterns (`@(a|b)`, `+(a)`, `!(a)`) so they do not match literally
    if (/[+@!]\(/.test(gg))
      continue

    // General wildcard fallback (e.g. `src/*.gen.ts`, `**/foo-*.ts`, `**/*.{ts,js}`)
    compiled.push({ raw: g.trim(), negated, kind: 'regex', value: gg, regex: globToRegex(gg) })
  }
  return compiled
}

/**
 * Parse lines from a `.pickierignore` or `.gitignore`-style file into ignore patterns.
 */
export function parseIgnoreFileContent(content: string): string[] {
  const patterns: string[] = []
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#'))
      continue
    const isNegated = line.startsWith('!')
    const body = isNegated ? line.slice(1).trim() : line
    if (!body)
      continue
    const prefix = isNegated ? '!' : ''
    const normalized = toPosixPath(body)
    // Root-anchored pattern like `/dist/` or `/src/generated.ts`
    if (normalized.startsWith('/')) {
      patterns.push(`${prefix}${normalized.slice(1).replace(/\/$/, '')}`)
      continue
    }
    // Directory-only pattern like `generated/` or `foo/bar/`
    if (normalized.endsWith('/')) {
      const stripped = normalized.slice(0, -1)
      patterns.push(`${prefix}${stripped.includes('/') ? stripped : `**/${stripped}/**`}`)
      continue
    }
    // Wildcard without path separator like `*.min.js` or `*.gen.ts`
    if (!normalized.includes('/') && /[*?[\]{}]/.test(normalized)) {
      patterns.push(`${prefix}**/${normalized}`)
      continue
    }
    // Bare directory/file name without path separator
    if (!normalized.includes('/')) {
      patterns.push(`${prefix}**/${normalized}`)
      patterns.push(`${prefix}**/${normalized}/**`)
      continue
    }
    patterns.push(`${prefix}${normalized}`)
  }
  return patterns
}

/**
 * Load ignore patterns from `--ignore-path` (if provided) or a `.pickierignore`
 * file in `cwd` (if present).
 */
export function loadIgnoreFilePatterns(ignorePath?: string, cwd: string = process.cwd()): string[] {
  const target = ignorePath
    ? (isAbsolute(ignorePath) ? ignorePath : resolve(cwd, ignorePath))
    : resolve(cwd, '.pickierignore')
  try {
    const st = statSync(target, { throwIfNoEntry: false })
    if (!st?.isFile()) {
      if (ignorePath)
        console.error(`[pickier:warn] Ignore file not found: ${target}`)
      return []
    }
    return parseIgnoreFileContent(readFileSync(target, 'utf8'))
  }
  catch {
    return []
  }
}

/**
 * A project's ignore list, with the never-lintable paths guaranteed to be in
 * it. See {@link ALWAYS_IGNORES}: a project that sets `ignores` replaces the
 * defaults, and the dependency caches nobody meant to opt out of went with them.
 */
export function withAlwaysIgnores(ignores: readonly string[]): string[] {
  return [...new Set([...ALWAYS_IGNORES, ...ignores])]
}

/**
 * Build a reusable matcher for ignore checks.
 *
 * File discovery may check the same ignore list tens of thousands of times, so
 * callers should create one matcher per run and reuse it instead of reparsing
 * glob strings for every path.
 */
export function createIgnoreMatcher(
  ignoreGlobs: readonly string[],
  cwd: string = process.cwd(),
  alwaysApplyGlobs: readonly string[] = [],
): IgnoreMatcher {
  // ALWAYS_IGNORES first, and not conditional on the caller passing anything:
  // an empty list used to mean "ignore nothing", which walked straight into
  // node_modules.
  const compiled = compileIgnoreGlobs([...ALWAYS_IGNORES, ...ignoreGlobs, ...alwaysApplyGlobs])
  if (compiled.length === 0)
    return () => false

  // Patterns that survive an outside-the-project scan, where a project's own
  // `docs/**` or test globs must not be applied to arbitrary external paths.
  const alwaysRaw = new Set<string>(ALWAYS_IGNORES)
  const universalRaw = new Set<string>([...UNIVERSAL_IGNORES, ...ALWAYS_IGNORES, ...alwaysApplyGlobs])
  const absoluteCwd = resolve(cwd)
  const normalizedCwd = toPosixPath(absoluteCwd).replace(/\/$/, '')
  const cwdPrefix = `${normalizedCwd}/`
  // The strings each pattern tests for, built once rather than per path
  const tests = compiled.map(pattern => ({
    pattern,
    always: alwaysRaw.has(pattern.raw) && !pattern.negated,
    universal: universalRaw.has(pattern.raw),
    suffix: pattern.kind === 'extension' ? `.${pattern.value}` : `/${pattern.value}`,
    inner: `/${pattern.value}/`,
    path: pattern.kind === 'path' ? toPosixPath(resolve(absoluteCwd, pattern.value)).replace(/\/$/, '') : '',
  }))
  const outsideTests = tests.filter(t => t.universal)

  return (absPath: string): boolean => {
    // Fast path for already-normalized absolute POSIX paths produced by directory walks
    const normalizedAbs = (absPath.charCodeAt(0) === 47 && !absPath.includes('\\') && !absPath.includes('//') && !absPath.includes('/.'))
      ? (absPath.length > 1 && absPath.charCodeAt(absPath.length - 1) === 47 ? absPath.slice(0, -1) : absPath)
      : toPosixPath(resolve(absoluteCwd, toPosixPath(absPath)))
    // Require a separator after the root so siblings sharing a name prefix
    // (/project vs /project-data) don't count as inside the project.
    const isOutsideProject = normalizedAbs !== normalizedCwd
      && !normalizedAbs.startsWith(cwdPrefix)
    const rel = isOutsideProject
      ? normalizedAbs
      : normalizedAbs.slice(normalizedCwd.length)
    const activeTests = isOutsideProject ? outsideTests : tests

    let ignored = false
    for (let i = 0; i < activeTests.length; i++) {
      const { pattern, always, suffix, inner, path } = activeTests[i]!
      let matched = false

      if (pattern.kind === 'path') {
        matched = normalizedAbs === path || normalizedAbs.startsWith(`${path}/`)
      }
      else if (pattern.kind === 'extension') {
        matched = rel.endsWith(suffix)
      }
      else if (pattern.kind === 'segment' || pattern.kind === 'suffix') {
        matched = rel.includes(inner) || rel.endsWith(suffix)
      }
      else if (pattern.kind === 'regex' && pattern.regex) {
        const relWithoutLeadingSlash = rel.startsWith('/') ? rel.slice(1) : rel
        matched = pattern.regex.test(relWithoutLeadingSlash) || pattern.regex.test(normalizedAbs)
      }

      if (matched) {
        if (always)
          return true
        ignored = !pattern.negated
      }
    }

    return ignored
  }
}

/**
 * Lightweight ignore matcher supporting common patterns like double-star slash
 * dir slash double-star. Kept for public utility callers; the linter hot path
 * should use `createIgnoreMatcher()` and reuse the returned function.
 */
export function shouldIgnorePath(absPath: string, ignoreGlobs: string[]): boolean {
  return createIgnoreMatcher(ignoreGlobs)(absPath)
}

const CORE_RULE_OVERRIDE_MAP: Record<string, keyof PickierConfig['rules']> = {
  'no-debugger': 'noDebugger',
  'noDebugger': 'noDebugger',
  'no-console': 'noConsole',
  'noConsole': 'noConsole',
  'indent': 'indent',
  'style/indent': 'indent',
  'quotes': 'quotes',
  'style/quotes': 'quotes',
  'curly': 'curly',
  'no-unused-capturing-group': 'noUnusedCapturingGroup',
  'noUnusedCapturingGroup': 'noUnusedCapturingGroup',
  'no-cond-assign': 'noCondAssign',
  'noCondAssign': 'noCondAssign',
  'no-template-curly-in-string': 'noTemplateCurlyInString',
  'noTemplateCurlyInString': 'noTemplateCurlyInString',
}

/**
 * Parse a CLI severity string (`off`/`warn`/`warning`/`error`/`0`/`1`/`2`)
 * into a canonical `RuleSeverity`.
 */
export function parseSeverityInput(raw: string): RuleSeverity | null {
  const s = raw.trim().toLowerCase()
  if (s === 'off' || s === '0' || s === 'false')
    return 'off'
  if (s === 'warn' || s === 'warning' || s === '1')
    return 'warn'
  if (s === 'error' || s === '2' || s === 'true')
    return 'error'
  return null
}

/**
 * Parse a `--rule` CLI flag value like `no-console:off` or `stx/no-static-inline-styles=error`.
 */
export function parseRuleOverrideSpec(spec: string): [string, RuleSeverity] | null {
  const sepIdx = spec.lastIndexOf(':') !== -1 ? spec.lastIndexOf(':') : spec.lastIndexOf('=')
  if (sepIdx <= 0)
    return null
  const ruleId = spec.slice(0, sepIdx).trim()
  const sev = parseSeverityInput(spec.slice(sepIdx + 1))
  if (!ruleId || !sev)
    return null
  return [ruleId, sev]
}

/**
 * Return a shallow-cloned config with CLI/API rule overrides merged in.
 */
export function applyRuleOverrides(cfg: PickierConfig, overrides?: Record<string, RuleSeverity>): PickierConfig {
  if (!overrides || Object.keys(overrides).length === 0)
    return cfg
  const rules = { ...cfg.rules }
  const pluginRules: RulesConfigMap = { ...(cfg.pluginRules || {}) }
  for (const [ruleId, rawSev] of Object.entries(overrides)) {
    const sev = parseSeverityInput(rawSev)
    if (!sev)
      continue
    pluginRules[ruleId] = sev
    const coreKey = CORE_RULE_OVERRIDE_MAP[ruleId]
    if (coreKey)
      rules[coreKey] = sev
  }
  return {
    ...cfg,
    rules,
    pluginRules,
  }
}
