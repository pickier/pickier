import type { LazyLogger } from './logger'
import type { LintIssue, LintOptions, LintRunResult, LintScanCoverage, PickierConfig, PickierPlugin, RuleContext, RulesConfigMap } from './types'
import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { cacheApplies, hashContent, openLintCache } from './cache'
import { defaultConfig } from './config'
import { formatUnifiedDiff } from './diff'
import { detectQuoteIssues, formatCode, hasIndentIssue } from './format'
import { formatGitHub, formatSarif, formatStylish, formatSummary, formatVerbose } from './formatter'
import { resetLexCache } from './lexer'
import { createLazyLogger, flushLogs } from './logger'
import { isNativeFile, lintNativeAsync, mergeIssues, nativePlan } from './native'
import { lintInWorkers, workerThreadsFor } from './parallel'
import { SHELL_EXTS, SHELL_SHEBANG_RE } from './plugins/utils'
import { computeLineStartsInTemplate } from './rules/general/_template-tracking'
import { isMigrationFilePath } from './rules/general/no-handrolled-migrations'
import { isRouteFilePath } from './rules/general/no-inline-route-handlers'
import { isStacksRouteOrActionFile } from './rules/general/stacks-route-hygiene'
import { isBrowserSideModule } from './rules/stx/reactivity'
import { ALWAYS_IGNORES, applyRuleOverrides, colors, createIgnoreMatcher, ENV, expandPatterns, getRuleSetting, glob, isCodeFile, loadConfigFromPath, loadIgnoreFilePatterns, MAX_FIXER_PASSES, resolveRuleSeverity, stripAnsi, UNIVERSAL_IGNORES, withAlwaysIgnores, writeFileAtomic } from './utils'

// Loads @stacksjs/clarity on first use; see logger.ts
const _logger = createLazyLogger('pickier:lint')
function getLogger(): LazyLogger {
  return _logger
}

function trace(...args: any[]) {
  if (ENV.TRACE)
    getLogger().debug('[pickier:trace]', args)
}

const CODE_COMMENT_FILE_RE = /\.(?:ts|js|tsx|jsx|mts|mjs|cts|cjs|stx|html|htm|vue|svelte)$/i

// Programmatic single-text lint with optional cancellation
export async function lintText(
  text: string,
  cfg: PickierConfig = defaultConfig,
  filePath = 'untitled',
  signal?: AbortSignal,
  options?: { reportUnusedDisableDirectives?: boolean },
): Promise<LintIssue[]> {
  if (signal?.aborted)
    throw new Error('AbortError')

  beginFile()
  const suppress = parseDisableDirectives(text)
  const commentLines = (filePath === 'untitled' || CODE_COMMENT_FILE_RE.test(filePath))
    ? getCommentLines(text, filePath)
    : new Set<number>()
  let issues = scanContentOptimized(filePath, text, cfg, suppress, commentLines)
  if (signal?.aborted)
    throw new Error('AbortError')
  try {
    const pluginIssues = await applyPlugins(filePath, text, cfg)
    for (const i of pluginIssues) {
      if (signal?.aborted)
        throw new Error('AbortError')
      if (isSuppressed(i.ruleId as string, i.line, suppress))
        continue
      if (commentLines.has(i.line) && shouldSkipCommentOnlyPluginIssue(i.ruleId as string))
        continue
      issues.push({
        filePath: i.filePath,
        line: i.line,
        column: i.column,
        ruleId: i.ruleId,
        message: i.message,
        severity: i.severity,
        ...(i.help && { help: i.help }),
      })
    }
  }
  catch {
    // Ignore plugin errors; scanContent already surfaced baseline issues
  }
  // Deduplicate issues by (line, column, ruleId) consistently with lintFileForRun
  const seen = new Set<string>()
  issues = issues.filter((i) => {
    const key = `${i.line}:${i.column}:${i.ruleId}`
    if (seen.has(key))
      return false
    seen.add(key)
    return true
  })
  if (options?.reportUnusedDisableDirectives)
    issues.push(...collectUnusedDisableDirectives(filePath, suppress))
  return issues
}

/**
 * The text `pickier --fix` would write for a file with this content.
 *
 * `runLint` reads and writes files; an editor needs the same fixes applied to
 * an unsaved buffer and handed back as text. This is that, and it is the only
 * implementation: `lintFileForRun` for the CLI and `runLintProgrammatic` for
 * the API both call it, so a fix-all in an editor, `pickier --fix` on disk,
 * and the programmatic run cannot drift apart.
 *
 * They did drift. `runLintProgrammatic` inlined the first two steps and
 * stopped there, so the API applied every plugin fixer but never the indent
 * one, and a file the CLI reindented came back from the API still
 * misindented.
 */
export function fixText(text: string, cfg: PickierConfig, filePath = 'untitled', fixOpts?: { dryRun?: boolean }): string {
  beginFile()
  // Built-in fixer: remove debugger statement lines (same gates as the scan)
  let fixed = removeDebuggerLines(filePath, text, cfg, parseDisableDirectives(text), getCommentLines(text, filePath))
  // Apply plugin rule fixers
  fixed = applyPluginFixes(filePath, fixed, cfg, fixOpts)
  // Normalize leading whitespace on lines `hasIndentIssue` would flag.
  // This is a line-local rewrite that mirrors the lint check exactly —
  // we don't try to re-derive indent levels from bracket counting (the
  // formatCode path does that and miscompiles JSDoc comments and
  // multi-line signatures), we just round each flagged line's leading
  // whitespace to a value the linter would accept. Gated by the same
  // predicate as the check, so --fix only rewrites what a plain lint
  // run reports (#1372). Directives and comment lines are recomputed on
  // the current content because plugin fixers may have shifted lines.
  if (indentRuleSeverity(filePath, fixed, cfg))
    fixed = fixIndentLineLocal(fixed, cfg, parseDisableDirectives(fixed), getCommentLines(fixed, filePath))
  return fixed
}

function computeLintExitCode(errors: number, warnings: number, options: LintOptions, cfg: PickierConfig): number {
  const maxWarnings = options.maxWarnings ?? cfg.lint.maxWarnings
  const failOnWarnings = ENV.FAIL_ON_WARNINGS
  if (errors > 0)
    return 1
  if (failOnWarnings && warnings > 0)
    return 1
  if (maxWarnings >= 0 && warnings > maxWarnings)
    return 1
  return 0
}

function emptyCoverage(): LintScanCoverage {
  return {
    discovered: 0,
    scanned: 0,
    ignored: 0,
    ignoredNodeModules: 0,
    wrongExtension: 0,
    ignoredExplicitTargets: [],
    scannedFiles: [],
  }
}

async function discoverAndFilterLintTargets(
  globs: string[],
  cfg: PickierConfig,
  options: LintOptions,
  signal?: AbortSignal,
  enableDiagnostics = false,
): Promise<{ files: string[], coverage: LintScanCoverage, entriesCount: number }> {
  const raw = globs.length ? globs : ['.']
  const extCsv = options.ext || cfg.lint.extensions.join(',')
  const extSet = new Set<string>(extCsv.split(',').map((s: string) => {
    const t = s.trim()
    return t.startsWith('.') ? t : `.${t}`
  }))
  if (enableDiagnostics)
    getLogger().info(`[pickier:diagnostics] File extensions: ${Array.from(extSet).join(', ')}`)

  const timeoutMs = ENV.TIMEOUT_MS
  if (enableDiagnostics)
    getLogger().info(`[pickier:diagnostics] Glob timeout: ${timeoutMs}ms`)

  const explicitFiles: string[] = []
  const explicitSet = new Set<string>()
  const remainingRaw: string[] = []

  for (const item of raw) {
    if (!/[*?[\]{}()!]/.test(item)) {
      try {
        const abs = isAbsolute(item) ? item : resolve(process.cwd(), item)
        const st = statSync(abs)
        if (st.isFile()) {
          if (!explicitSet.has(abs)) {
            explicitSet.add(abs)
            explicitFiles.push(abs)
          }
          continue
        }
      }
      catch {
        // Not an existing concrete file; fall through to pattern expansion.
      }
    }
    remainingRaw.push(item)
  }

  const patterns = expandPatterns(remainingRaw)
  trace('patterns', patterns)
  if (enableDiagnostics && patterns.length > 0)
    getLogger().info(`[pickier:diagnostics] Patterns to search: ${patterns.join(', ')}`)

  const allExpandedForOutsideCheck = [...explicitFiles, ...patterns]
  const isGlobbingOutsideProject = allExpandedForOutsideCheck.some((p) => {
    const base = p.replace(/\/?\*\*\/\*$/, '') || '.'
    const absBase = isAbsolute(base) ? base : resolve(process.cwd(), base)
    const cwd = process.cwd()
    return absBase !== cwd && !absBase.startsWith(cwd + sep)
  })

  const noIgnore = options.noIgnore === true
  const ignoreFilePatterns = noIgnore ? [] : loadIgnoreFilePatterns(options.ignorePath)
  const globIgnores = noIgnore
    ? [...ALWAYS_IGNORES]
    : isGlobbingOutsideProject
      ? withAlwaysIgnores([...UNIVERSAL_IGNORES, ...ignoreFilePatterns])
      : withAlwaysIgnores([...cfg.ignores, ...ignoreFilePatterns])
  const ignoreMatcher = noIgnore
    ? createIgnoreMatcher([])
    : createIgnoreMatcher(globIgnores, process.cwd(), ignoreFilePatterns)

  if (enableDiagnostics) {
    getLogger().info(`[pickier:diagnostics] Globbing outside project: ${isGlobbingOutsideProject}, noIgnore: ${noIgnore}, ignore patterns: ${globIgnores.length}`)
    if (!noIgnore && isGlobbingOutsideProject)
      getLogger().info(`[pickier:diagnostics] Using universal ignores: ${UNIVERSAL_IGNORES.slice(0, 5).join(', ')}... (${UNIVERSAL_IGNORES.length} total)`)
  }

  const entries: string[] = [...explicitFiles]
  const seenEntries = new Set<string>(explicitFiles)

  let usedFastScan = false
  if (patterns.length > 0) {
    let discovered: string[] = []
    const simpleDirPattern = patterns.length === 1 && /(?:^|\/)\*\*\/\*$/.test(patterns[0])
    if (simpleDirPattern) {
      const base = patterns[0].replace(/\/?\*\*\/\*$/, '') || '.'
      if (enableDiagnostics)
        getLogger().info(`[pickier:diagnostics] Using fast directory scan for: ${base}`)
      try {
        const rootBase = isAbsolute(base) ? base : resolve(process.cwd(), base)
        const stack: string[] = [rootBase]
        let dirCount = 0
        const visitedDirs = new Set<string>()
        while (stack.length) {
          if (signal?.aborted)
            throw new Error('AbortError')
          const dir = stack.pop()!
          try {
            const real = realpathSync(dir)
            if (visitedDirs.has(real))
              continue
            visitedDirs.add(real)
          }
          catch {
            continue
          }
          dirCount++
          if (enableDiagnostics && dirCount % 100 === 0)
            getLogger().info(`[pickier:diagnostics] Scanned ${dirCount} directories, ${discovered.length} files found so far...`)
          let items
          try {
            items = readdirSync(dir, { withFileTypes: true })
          }
          catch {
            continue
          }
          for (const it of items) {
            const name = it.name
            if (!noIgnore && name.charCodeAt(0) === 46)
              continue
            if (name === 'node_modules' || name === '.git' || name === 'zig-pkg')
              continue
            const full = join(dir, name)
            if (!noIgnore && ignoreMatcher(full))
              continue
            if (it.isDirectory()) {
              stack.push(full)
            }
            else if (it.isFile()) {
              discovered.push(full)
            }
            else if (it.isSymbolicLink()) {
              try {
                const st = statSync(full)
                if (st.isDirectory())
                  stack.push(full)
                else if (st.isFile())
                  discovered.push(full)
              }
              catch {
                // Skip broken symlinks
              }
            }
          }
        }
        usedFastScan = true
        if (enableDiagnostics)
          getLogger().info(`[pickier:diagnostics] Fast scan complete: ${dirCount} directories, ${discovered.length} total files`)
      }
      catch (e) {
        if (e instanceof Error && e.message === 'AbortError')
          throw e
        if (enableDiagnostics)
          getLogger().info(`[pickier:diagnostics] Fast scan failed: ${(e as any)?.message}, falling back to glob`)
        discovered = await withTimeout(glob(patterns, {
          dot: noIgnore,
          ignore: globIgnores,
          onlyFiles: true,
          absolute: true,
        }), timeoutMs, 'glob')
      }
    }
    else {
      if (enableDiagnostics)
        getLogger().info(`[pickier:diagnostics] Using glob with timeout ${timeoutMs}ms...`)
      discovered = await withTimeout(glob(patterns, {
        dot: noIgnore,
        ignore: globIgnores,
        onlyFiles: true,
        absolute: true,
      }), timeoutMs, 'glob')
      if (enableDiagnostics)
        getLogger().info(`[pickier:diagnostics] glob found ${discovered.length} files`)
    }

    for (const entry of discovered) {
      if (!seenEntries.has(entry)) {
        seenEntries.add(entry)
        entries.push(entry)
      }
    }
  }

  if (signal?.aborted)
    throw new Error('AbortError')

  let cntTotal = 0
  let cntIncluded = 0
  let cntNodeModules = 0
  let cntIgnored = 0
  let cntWrongExt = 0
  const files: string[] = []
  const ignoredExplicitTargets: string[] = []

  for (const f of entries) {
    cntTotal++
    if (enableDiagnostics && cntTotal % 1000 === 0)
      getLogger().info(`[pickier:diagnostics] Filtering progress: ${cntTotal}/${entries.length} files checked, ${cntIncluded} included...`)
    const isExplicit = explicitSet.size > 0 && explicitSet.has(f)
    if (!usedFastScan || isExplicit) {
      const p = f.includes('\\') ? f.replace(/\\/g, '/') : f
      if (p.includes('/node_modules/')) {
        cntNodeModules++
        if (isExplicit)
          ignoredExplicitTargets.push(f)
        continue
      }
      if (!(noIgnore && isExplicit) && ignoreMatcher(f)) {
        cntIgnored++
        if (isExplicit)
          ignoredExplicitTargets.push(f)
        continue
      }
    }
    if (!isCodeFile(f, extSet)) {
      cntWrongExt++
      continue
    }
    files.push(f)
    cntIncluded++
  }

  return {
    files,
    entriesCount: entries.length,
    coverage: {
      discovered: cntTotal,
      scanned: cntIncluded,
      ignored: cntIgnored,
      ignoredNodeModules: cntNodeModules,
      wrongExtension: cntWrongExt,
      ignoredExplicitTargets,
      scannedFiles: [...files],
    },
  }
}

// Programmatic batch lint returning structured result, with optional cancellation
export async function runLintProgrammatic(
  globs: string[],
  options: LintOptions,
  signal?: AbortSignal,
): Promise<LintRunResult> {
  trace('runLintProgrammatic:start', { globs, options })
  const cfg = applyRuleOverrides(await loadConfigFromPath(options.config), options.ruleOverrides)
  if (signal?.aborted)
    throw new Error('AbortError')

  const { files, coverage } = await discoverAndFilterLintTargets(globs, cfg, options, signal, false)
  trace('filter:programmatic', {
    total: coverage.discovered,
    included: coverage.scanned,
    node_modules: coverage.ignoredNodeModules,
    ignored: coverage.ignored,
    wrongExt: coverage.wrongExtension,
  })

  // OPTIMIZATION: Parallel file processing with a bounded worker queue. This
  // avoids allocating one pending Promise per file on very large projects.
  const concurrency = ENV.CONCURRENCY

  const processFile = async (file: string): Promise<LintIssue[]> => {
    if (signal?.aborted)
      throw new Error('AbortError')
    beginFile()
    const src = readFileSync(file, 'utf8')

    // OPTIMIZATION: Parse directives and comment lines ONCE upfront
    const suppress = parseDisableDirectives(src)
    const commentLines = CODE_COMMENT_FILE_RE.test(file) ? getCommentLines(src, file) : new Set<number>()

    // Pass pre-computed data to avoid re-parsing
    const scanStart = activeRuleTimings ? performance.now() : 0
  let issues = scanContentOptimized(file, src, cfg, suppress, commentLines)
  if (activeRuleTimings)
    recordRuleTiming('builtin/scan', performance.now() - scanStart)

    try {
      const pluginIssues = await applyPlugins(file, src, cfg)
      for (const i of pluginIssues) {
        if (signal?.aborted)
          throw new Error('AbortError')
        if (isSuppressed(i.ruleId as string, i.line, suppress))
          continue
        if (commentLines.has(i.line) && shouldSkipCommentOnlyPluginIssue(i.ruleId as string))
          continue
        issues.push({
          filePath: i.filePath,
          line: i.line,
          column: i.column,
          ruleId: i.ruleId,
          message: i.message,
          severity: i.severity,
          ...(i.help && { help: i.help }),
        })
      }
    }
    catch {}

    // Dedup issues by (line, column, ruleId) to handle aliased rules pointing to the same implementation
    {
      const seen = new Set<string>()
      issues = issues.filter((i) => {
        const key = `${i.line}:${i.column}:${i.ruleId}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    }

    if (options.fix) {
      const fixed = fixText(src, cfg, file, { dryRun: Boolean(options.dryRun || options.diff) })

      // If content changed, re-scan the fixed version (both built-ins and plugins)
      if (fixed !== src) {
        const newSuppress = parseDisableDirectives(fixed)
        const newCommentLines = getCommentLines(fixed, file)
        issues = scanContentOptimized(file, fixed, cfg, newSuppress, newCommentLines)
        try {
          const pluginIssues = await applyPlugins(file, fixed, cfg)
          for (const i of pluginIssues) {
            if (signal?.aborted)
              throw new Error('AbortError')
            if (isSuppressed(i.ruleId as string, i.line, newSuppress))
              continue
            if (newCommentLines.has(i.line) && shouldSkipCommentOnlyPluginIssue(i.ruleId as string))
              continue
            issues.push({
              filePath: i.filePath,
              line: i.line,
              column: i.column,
              ruleId: i.ruleId,
              message: i.message,
              severity: i.severity,
              ...(i.help && { help: i.help }),
            })
          }
        }
        catch {}
        const seen = new Set<string>()
        issues = issues.filter((i) => {
          const key = `${i.line}:${i.column}:${i.ruleId}`
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })

        if (options.reportUnusedDisableDirectives)
          issues.push(...collectUnusedDisableDirectives(file, newSuppress))

        // Write file only if not dry-run
        if (!options.dryRun) {
          writeFileAtomic(file, fixed)
        }
        return issues
      }
    }

    if (options.reportUnusedDisableDirectives)
      issues.push(...collectUnusedDisableDirectives(file, suppress))

    return issues
  }

  const issueArrays = await processWithConcurrency(files, concurrency, processFile)
  const rawIssues = issueArrays.flat()
  const allIssues = options.quiet ? rawIssues.filter(i => i.severity === 'error') : rawIssues

  const errors = allIssues.filter(i => i.severity === 'error').length
  const warnings = allIssues.filter(i => i.severity === 'warning').length
  const exitCode = computeLintExitCode(errors, warnings, options, cfg)
  return { exitCode, errors, warnings, issues: allIssues, coverage }
}

// --- disable-next-line directives ---
function camelToKebab(s: string): string {
  return s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()
}
function kebabToCamel(s: string): string {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
}
type SuppressMap = Map<number, Set<string>>
interface NextLineDirectiveEntry {
  directiveLine: number
  targetLine: number
  rules: string[]
}

interface DisableDirectives {
  nextLine: SuppressMap // Map of line number -> disabled rules
  nextLineEntries: NextLineDirectiveEntry[] // Original directive locations for unused-directive reporting
  usedNextLineRules: Map<number, Set<string>> // targetLine -> set of rule patterns that suppressed at least one issue
  fileLevel: Set<string> // Rules disabled for entire file
  rangeDisable: Map<number, Set<string>> // Line where rules are disabled
  rangeEnable: Map<number, Set<string>> // Line where rules are re-enabled
  // OPTIMIZATION: Pre-sorted arrays for binary search
  sortedDisableLines: number[]
  sortedEnableLines: number[]
}

function parseDisableDirectives(content: string): DisableDirectives {
  const nextLine: SuppressMap = new Map()
  const nextLineEntries: NextLineDirectiveEntry[] = []
  const usedNextLineRules = new Map<number, Set<string>>()
  const fileLevel = new Set<string>()
  const rangeDisable = new Map<number, Set<string>>()
  const rangeEnable = new Map<number, Set<string>>()

  // Fast path: 99% of files contain no disable/enable directives.
  if (!content.includes('-disable') && !content.includes('-enable')) {
    return { nextLine, nextLineEntries, usedNextLineRules, fileLevel, rangeDisable, rangeEnable, sortedDisableLines: [], sortedEnableLines: [] }
  }

  const lines = content.split(/\r?\n/)

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    const lineNo = i + 1

    // Match disable-next-line comments (line comments or block comments)
    const nextLineMatch = t.match(/^(?:\/\/|#)\s*(?:eslint|pickier)-disable-next-line(?:\s+(\S.*))?$/)
    if (nextLineMatch) {
      // Strip trailing -- comments (e.g., "rule-name -- explanation")
      const ruleText = nextLineMatch[1]?.replace(/\s+--\s.*$/, '')
      const list = ruleText ? ruleText.split(',').map(s => s.trim()).filter(Boolean) : ['*']
      if (list.length > 0) {
        const target = lineNo + 1 // next line (1-indexed)
        const set = nextLine.get(target) || new Set<string>()
        for (const item of list) set.add(item)
        nextLine.set(target, set)
        nextLineEntries.push({ directiveLine: lineNo, targetLine: target, rules: list })
      }
      continue
    }

    // Match block comment disable-next-line directives (/* eslint-disable-next-line ... */)
    // eslint-disable-next-line regexp/no-super-linear-backtracking
    const blockNextLineMatch = t.match(/^\/\*\s*(?:eslint|pickier)-disable-next-line(?:\s+([^*]+))?\s*\*\//)
    if (blockNextLineMatch) {
      const ruleText = blockNextLineMatch[1]?.trim().replace(/\s+--\s.*$/, '')
      const list = ruleText ? ruleText.split(',').map(s => s.trim()).filter(Boolean) : ['*']
      if (list.length > 0) {
        const target = lineNo + 1
        const set = nextLine.get(target) || new Set<string>()
        for (const item of list) set.add(item)
        nextLine.set(target, set)
        nextLineEntries.push({ directiveLine: lineNo, targetLine: target, rules: list })
      }
      continue
    }

    // Match block comment disable directives (/* eslint-disable */ or /* pickier-disable */)
    // eslint-disable-next-line regexp/no-super-linear-backtracking
    const blockDisableMatch = t.match(/^\/\*\s*(?:eslint|pickier)-disable(?:\s+([^*]+))?\s*\*\//)
    if (blockDisableMatch) {
      const ruleList = blockDisableMatch[1]?.trim().replace(/\s+--\s.*$/, '')
      if (!ruleList || ruleList === '') {
        rangeDisable.set(lineNo, new Set(['*']))
      }
      else {
        const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
        const set = rangeDisable.get(lineNo) || new Set<string>()
        for (const item of list) set.add(item)
        rangeDisable.set(lineNo, set)
      }
      // If this is on line 1, also treat it as file-level (subject to later enable directives)
      if (i === 0) {
        if (!ruleList || ruleList === '') {
          fileLevel.add('*')
        }
        else {
          const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
          for (const item of list) fileLevel.add(item)
        }
      }
      continue
    }

    // Match block comment enable directives (/* eslint-enable */ or /* pickier-enable */)
    // eslint-disable-next-line regexp/no-super-linear-backtracking
    const blockEnableMatch = t.match(/^\/\*\s*(?:eslint|pickier)-enable(?:\s+([^*]+))?\s*\*\//)
    if (blockEnableMatch) {
      const ruleList = blockEnableMatch[1]?.trim().replace(/\s+--\s.*$/, '')
      if (!ruleList || ruleList === '') {
        rangeEnable.set(lineNo, new Set(['*']))
      }
      else {
        const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
        const set = rangeEnable.get(lineNo) || new Set<string>()
        for (const item of list) set.add(item)
        rangeEnable.set(lineNo, set)
      }
      continue
    }

    // Match inline comment disable directives (// eslint-disable or // pickier-disable)
    const inlineDisableMatch = t.match(/^(?:\/\/|#)\s*(?:eslint|pickier)-disable(?:\s+(\S.*))?$/)
    if (inlineDisableMatch) {
      const ruleList = inlineDisableMatch[1]?.trim().replace(/\s+--\s.*$/, '')
      if (!ruleList || ruleList === '') {
        rangeDisable.set(lineNo, new Set(['*']))
      }
      else {
        const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
        const set = rangeDisable.get(lineNo) || new Set<string>()
        for (const item of list) set.add(item)
        rangeDisable.set(lineNo, set)
      }
      continue
    }

    // Match HTML comment disable-next-line directives (<!-- eslint-disable-next-line --> or <!-- pickier-disable-next-line -->)
    const htmlNextLineMatch = t.match(/^<!--\s*(?:eslint|pickier)-disable-next-line(?:\s+([^\s-][^\n]*?))?\s*-->$/)
    if (htmlNextLineMatch) {
      const ruleText = htmlNextLineMatch[1]?.replace(/\s+--\s.*$/, '')
      const list = ruleText ? ruleText.split(',').map(s => s.trim()).filter(Boolean) : ['*']
      if (list.length > 0) {
        const target = lineNo + 1
        const set = nextLine.get(target) || new Set<string>()
        for (const item of list) set.add(item)
        nextLine.set(target, set)
        nextLineEntries.push({ directiveLine: lineNo, targetLine: target, rules: list })
      }
      continue
    }

    // Match HTML comment range disable directives (<!-- eslint-disable --> or <!-- pickier-disable -->)
    const htmlDisableMatch = t.match(/^<!--\s*(?:eslint|pickier)-disable(?:\s+([^\s-][^\n]*?))?\s*-->$/)
    if (htmlDisableMatch) {
      const ruleList = htmlDisableMatch[1]?.trim().replace(/\s+--\s.*$/, '')
      if (!ruleList || ruleList === '') {
        rangeDisable.set(lineNo, new Set(['*']))
      }
      else {
        const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
        const set = rangeDisable.get(lineNo) || new Set<string>()
        for (const item of list) set.add(item)
        rangeDisable.set(lineNo, set)
      }
      if (i === 0) {
        if (!ruleList || ruleList === '') {
          fileLevel.add('*')
        }
        else {
          const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
          for (const item of list) fileLevel.add(item)
        }
      }
      continue
    }

    // Match HTML comment range enable directives (<!-- eslint-enable --> or <!-- pickier-enable -->)
    const htmlEnableMatch = t.match(/^<!--\s*(?:eslint|pickier)-enable(?:\s+([^\s-][^\n]*?))?\s*-->$/)
    if (htmlEnableMatch) {
      const ruleList = htmlEnableMatch[1]?.trim().replace(/\s+--\s.*$/, '')
      if (!ruleList || ruleList === '') {
        rangeEnable.set(lineNo, new Set(['*']))
      }
      else {
        const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
        const set = rangeEnable.get(lineNo) || new Set<string>()
        for (const item of list) set.add(item)
        rangeEnable.set(lineNo, set)
      }
      continue
    }

    // Match inline comment enable directives (// eslint-enable or // pickier-enable)
    const inlineEnableMatch = t.match(/^(?:\/\/|#)\s*(?:eslint|pickier)-enable(?:\s+(\S.*))?$/)
    if (inlineEnableMatch) {
      const ruleList = inlineEnableMatch[1]?.trim().replace(/\s+--\s.*$/, '')
      if (!ruleList || ruleList === '') {
        rangeEnable.set(lineNo, new Set(['*']))
      }
      else {
        const list = ruleList.split(',').map(s => s.trim()).filter(Boolean)
        const set = rangeEnable.get(lineNo) || new Set<string>()
        for (const item of list) set.add(item)
        rangeEnable.set(lineNo, set)
      }
    }
  }

  // OPTIMIZATION: Pre-sort directive line numbers for binary search
  const sortedDisableLines = Array.from(rangeDisable.keys()).sort((a, b) => a - b)
  const sortedEnableLines = Array.from(rangeEnable.keys()).sort((a, b) => a - b)

  return { nextLine, nextLineEntries, usedNextLineRules, fileLevel, rangeDisable, rangeEnable, sortedDisableLines, sortedEnableLines }
}

function collectUnusedDisableDirectives(filePath: string, directives: DisableDirectives): LintIssue[] {
  if (directives.nextLineEntries.length === 0)
    return []
  const unused: LintIssue[] = []
  for (const entry of directives.nextLineEntries) {
    const used = directives.usedNextLineRules.get(entry.targetLine)
    for (const pat of entry.rules) {
      if (used?.has(pat))
        continue
      unused.push({
        filePath,
        line: entry.directiveLine,
        column: 1,
        ruleId: 'unused-disable-directive',
        message: pat === '*'
          ? 'Unused disable-next-line directive (no problems were reported on the following line)'
          : `Unused disable-next-line directive for '${pat}' (no matching problems were reported on the following line)`,
        severity: 'warning',
        help: 'Remove this unused disable-next-line comment.',
      })
    }
  }
  return unused
}

// Legacy function for backwards compatibility - now calls parseDisableDirectives
function _parseDisableNextLine(content: string): SuppressMap {
  return parseDisableDirectives(content).nextLine
}

function isSuppressed(ruleId: string, line: number, directives: SuppressMap | DisableDirectives): boolean {
  // Handle legacy SuppressMap format
  if (directives instanceof Map) {
    const set = directives.get(line)
    if (!set || set.size === 0)
      return false
    return matchesRule(ruleId, set)
  }

  // Check disable-next-line
  const nextLineSet = directives.nextLine.get(line)
  if (nextLineSet) {
    const matched = findMatchedRulePatterns(ruleId, nextLineSet)
    if (matched.length > 0) {
      let used = directives.usedNextLineRules.get(line)
      if (!used) {
        used = new Set<string>()
        directives.usedNextLineRules.set(line, used)
      }
      for (const pat of matched)
        used.add(pat)
      return true
    }
  }

  // Range directives must be evaluated per rule. A file-level disable on line 1
  // starts `disabled = true` and can be re-enabled by a subsequent enable directive.
  let disabled = directives.fileLevel.size > 0 && matchesRule(ruleId, directives.fileLevel)
  let disableIndex = 0
  let enableIndex = 0
  while (true) {
    const nextDisable = disableIndex < directives.sortedDisableLines.length
      ? directives.sortedDisableLines[disableIndex]
      : Number.POSITIVE_INFINITY
    const nextEnable = enableIndex < directives.sortedEnableLines.length
      ? directives.sortedEnableLines[enableIndex]
      : Number.POSITIVE_INFINITY
    const nextDirectiveLine = Math.min(nextDisable, nextEnable)
    if (nextDirectiveLine >= line)
      break

    if (nextDisable === nextDirectiveLine) {
      const disabledRules = directives.rangeDisable.get(nextDisable)!
      if (matchesRule(ruleId, disabledRules))
        disabled = true
      disableIndex++
      continue
    }

    const enabledRules = directives.rangeEnable.get(nextEnable)!
    if (enabledRules.has('*') || matchesRule(ruleId, enabledRules))
      disabled = false
    enableIndex++
  }

  return disabled
}

function getAliasedRuleId(ruleId: string): string | null {
  const slash = ruleId.indexOf('/')
  if (slash <= 0)
    return null
  const prefix = ruleId.slice(0, slash)
  const name = ruleId.slice(slash + 1)
  if (prefix === 'pickier') return `general/${name}`
  if (prefix === 'general') return `pickier/${name}`
  if (prefix === 'eslint') return `quality/${name}`
  if (prefix === 'quality') return `eslint/${name}`
  return null
}

function findMatchedRulePatterns(ruleId: string, ruleSet: Set<string>): string[] {
  if (ruleSet.size === 0)
    return []
  const matched: string[] = []
  const keb = camelToKebab(ruleId)
  const cam = kebabToCamel(ruleId)
  const alt = getAliasedRuleId(ruleId)
  for (const pat of ruleSet) {
    if (pat === '*' || pat === ruleId || pat === keb || pat === cam || (alt !== null && pat === alt)) {
      matched.push(pat)
      continue
    }
    if (!pat.includes('/') && ruleId.endsWith(`/${pat}`)) {
      matched.push(pat)
      continue
    }
    if (!ruleId.includes('/') && pat.endsWith(`/${ruleId}`)) {
      matched.push(pat)
    }
  }
  return matched
}

function matchesRule(ruleId: string, ruleSet: Set<string>): boolean {
  if (ruleSet.size === 0)
    return false
  if (ruleSet.has('*'))
    return true
  // exact match
  if (ruleSet.has(ruleId))
    return true
  // plugin alias equivalence (pickier/ <-> general/, eslint/ <-> quality/)
  const alt = getAliasedRuleId(ruleId)
  if (alt !== null && ruleSet.has(alt))
    return true
  // core kebab/camel equivalence
  const keb = camelToKebab(ruleId)
  if (ruleSet.has(keb) || ruleSet.has(kebabToCamel(ruleId)))
    return true
  // bare plugin id: allow matching suffix after '/'
  for (const pat of ruleSet) {
    if (!pat.includes('/')) {
      if (ruleId.endsWith(`/${pat}`))
        return true
    }
  }
  // and the other way round: some rules report a bare id, while the help
  // text and the docs name them with their plugin
  if (!ruleId.includes('/')) {
    for (const pat of ruleSet) {
      if (pat.endsWith(`/${ruleId}`))
        return true
    }
  }
  return false
}

function shouldSkipCommentOnlyPluginIssue(ruleId: string): boolean {
  // Most code-oriented plugin rules should ignore comment-only lines to avoid
  // false positives from examples in comments. Comment, spell-check, and
  // trailing-whitespace rules are the exception: they inspect comments too.
  return ruleId !== 'spaced-comment'
    && !ruleId.endsWith('/spaced-comment')
    && !ruleId.startsWith('spell/')
    && ruleId !== 'stx/html-comment-content-spacing'
    && ruleId !== 'html-comment-content-spacing'
    && ruleId !== 'stx/no-trailing-spaces'
    && ruleId !== 'css/no-trailing-spaces'
    && ruleId !== 'yaml/no-trailing-spaces'
    && ruleId !== 'markdown/no-trailing-spaces'
    && ruleId !== 'shell/no-trailing-whitespace'
    && ruleId !== 'json/no-comments'
    && ruleId !== 'json/valid-json'
    && ruleId !== 'no-comments'
}

/**
 * Generate default help text for a lint issue if it doesn't already have help.
 * Creates actionable guidance based on the rule ID and message.
 */
function ensureHelpText(issue: LintIssue, ruleId: string): LintIssue {
  if (issue.help) {
    return issue
  }

  // Extract rule name from full rule ID (e.g., "pickier/no-unused-vars" -> "no-unused-vars")
  const ruleName = ruleId.includes('/') ? ruleId.split('/')[1] : ruleId

  // Generate context-aware help based on common rule patterns
  let help: string

  // Pattern matching for common rule types
  if (ruleName.startsWith('no-')) {
    // "no-X" rules - suggest removing the problematic pattern
    const what = ruleName.replace('no-', '').replace(/-/g, ' ')
    help = `Remove or refactor this ${what}. Check the rule documentation for more details or disable with: // eslint-disable-next-line ${ruleId}`
  }
  else if (ruleName.startsWith('prefer-')) {
    // "prefer-X" rules - suggest using the preferred pattern
    const what = ruleName.replace('prefer-', '').replace(/-/g, ' ')
    help = `Consider using ${what} instead. This is a best practice recommendation. Disable with: // eslint-disable-next-line ${ruleId} if needed`
  }
  else if (ruleName.includes('sort') || ruleName.includes('order')) {
    // Sorting/ordering rules
    help = `Reorder these items according to the rule requirements, or use --fix to auto-sort. Disable with: // eslint-disable-next-line ${ruleId}`
  }
  else if (ruleName.includes('indent') || ruleName.includes('spacing') || ruleName.includes('newline')) {
    // Formatting rules
    help = `Fix the formatting issue. Run with --fix to automatically format. Disable with: // eslint-disable-next-line ${ruleId}`
  }
  else {
    // Generic help for other rules
    help = `Fix this issue or disable the rule with: // eslint-disable-next-line ${ruleId}. Check the rule documentation for more details`
  }

  return { ...issue, help }
}

async function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let to: any
  const timeout = new Promise<never>((_, reject) => {
    to = setTimeout(() => reject(new Error(`Timeout after ${ms}ms at ${label}`)), ms)
  })
  try {
    return await Promise.race([p, timeout]) as T
  }
  catch (e) {
    // Always surface timeouts to stderr so users see an error without enabling trace
    getLogger().error(`[pickier:error] ${label} failed:`, (e as any)?.message || e)
    trace('withTimeout error:', label, e)
    throw e
  }
  finally {
    clearTimeout(to)
  }
}

async function processWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  if (items.length === 0)
    return results
  let nextIndex = 0
  const workerCount = Math.max(1, Math.min(Math.max(1, concurrency), items.length))

  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await worker(items[index], index)
    }
  }

  await Promise.all(Array.from({ length: workerCount }, runWorker))
  return results
}

interface PlannedRule {
  pluginName: string
  ruleName: string
  fullRuleId: string
  rule: any
  severity?: 'error' | 'warning'
  options?: unknown
}

interface PluginPlan {
  checkRules: PlannedRule[]
  fixRules: PlannedRule[]
  fixableRuleIds: Set<string>
  fixableBareRuleNames: Set<string>
}

const pluginPlanCache = new WeakMap<PickierConfig, PluginPlan>()

function getPluginDefinitions(cfg: PickierConfig): PickierPlugin[] {
  // Defer loading code plugins until linting actually needs them so `--format`
  // never pays the module-load cost of 100+ lint rules.
  // eslint-disable-next-line ts/no-require-imports
  const { getLazyPlugins } = require('./plugins/lazy') as typeof import('./plugins/lazy')
  const builtIns: PickierPlugin[] = getLazyPlugins()

  if (cfg.plugins && cfg.plugins.length > 0) {
    const userPlugins = cfg.plugins.filter(p => typeof p !== 'string') as PickierPlugin[]
    if (userPlugins.length === 0)
      return builtIns
    // Preserve built-in plugins while placing non-empty user plugins ahead so
    // custom rules with matching names take precedence over built-in ones.
    // An empty `{ name: 'regexp', rules: {} }` stub referencing a built-in name
    // simply keeps the built-in plugin intact.
    const builtInNames = new Set(builtIns.map(p => p.name))
    const merged: PickierPlugin[] = []
    for (const p of userPlugins) {
      const hasRules = p.rules && Object.keys(p.rules).length > 0
      if (!hasRules && builtInNames.has(p.name))
        continue
      merged.push(p)
    }
    merged.push(...builtIns)
    return merged
  }

  return builtIns
}

function getRulesConfig(cfg: PickierConfig, pluginDefs: PickierPlugin[]): RulesConfigMap {
  // `rules` and `pluginRules` are both user-facing severity maps, and people
  // reach for whichever they saw first. Only `pluginRules` ships defaults, so
  // any plugin rule id appearing in `rules` was written by the user on
  // purpose and outranks the default it is overriding (#1409).
  const rulesConfig: RulesConfigMap = {
    ...(cfg.pluginRules || {}) as RulesConfigMap,
    ...(cfg.rules || {}) as unknown as RulesConfigMap,
  }
  if (cfg.rules?.noUnusedCapturingGroup)
    rulesConfig['regexp/no-unused-capturing-group'] = cfg.rules.noUnusedCapturingGroup

  const ruleAliases: Record<string, string> = {
    'antfu/curly': 'style/curly',
    'antfu/if-newline': 'style/if-newline',
    'antfu/no-top-level-await': 'ts/no-top-level-await',
  }

  for (const [alias, target] of Object.entries(ruleAliases)) {
    if (rulesConfig[alias as keyof RulesConfigMap])
      rulesConfig[target as keyof RulesConfigMap] = rulesConfig[alias as keyof RulesConfigMap]
  }

  // Bare rule names (`'prefer-const': 'off'`) apply to plugins that own a rule
  // by that name, without clobbering an explicit `plugin/rule` override in `cfg.rules`.
  const explicitInRules = new Set(Object.keys(cfg.rules || {}).filter(k => k.includes('/')))
  for (const [sourceIdx, source] of [cfg.pluginRules, cfg.rules].entries()) {
    for (const key of Object.keys(source || {})) {
      if (key.includes('/'))
        continue
      for (const p of pluginDefs) {
        if (p.rules && Object.prototype.hasOwnProperty.call(p.rules, key)) {
          const full = `${p.name}/${key}`
          if (sourceIdx === 0 && explicitInRules.has(full))
            continue
          ;(rulesConfig as any)[full] = (source as any)[key]
        }
      }
    }
  }

  return rulesConfig
}

function getPluginPlan(cfg: PickierConfig): PluginPlan {
  const cached = pluginPlanCache.get(cfg)
  if (cached)
    return cached

  const pluginDefs = getPluginDefinitions(cfg)
  const rulesConfig = getRulesConfig(cfg, pluginDefs)
  const checkRules: PlannedRule[] = []
  const fixRules: PlannedRule[] = []
  const fixableRuleIds = new Set<string>(['no-debugger', 'indent', 'style/indent'])
  const fixableBareRuleNames = new Set<string>(['no-debugger', 'indent'])
  const executedRules = new Set<string>()

  for (const plugin of pluginDefs) {
    for (const ruleName in plugin.rules) {
      const fullRuleId = `${plugin.name}/${ruleName}`
      const setting = getRuleSetting(rulesConfig, fullRuleId)
      if (!setting.enabled)
        continue

      // Compatibility aliases (eslint/, general/, quality/, pickier/, etc.) can
      // point multiple plugin prefixes at the same implementation. Deduplicate
      // bare rule names within the code-plugin group, while keeping file-type
      // plugins (markdown, shell, stx, publint, lockfile, spell) independent so e.g.
      // `stx/no-multi-spaces` is never shadowed by `style/no-multi-spaces`.
      const isFileScopedPlugin = plugin.name === 'markdown' || plugin.name === 'shell' || plugin.name === 'stx' || plugin.name === 'css' || plugin.name === 'json' || plugin.name === 'yaml' || plugin.name === 'security' || plugin.name === 'publint' || plugin.name === 'lockfile' || plugin.name === 'spell'
      const dedupKey = isFileScopedPlugin ? `${plugin.name}/${ruleName}` : ruleName
      if (executedRules.has(dedupKey))
        continue
      executedRules.add(dedupKey)

      const rule = plugin.rules[ruleName]!
      const planned: PlannedRule = {
        pluginName: plugin.name,
        ruleName,
        fullRuleId,
        rule,
        severity: setting.severity,
        options: setting.options,
      }

      if (typeof (rule as any)?.check === 'function')
        checkRules.push(planned)
      else if (setting.severity === 'error') {
        checkRules.push(planned)
      }

      if (typeof (rule as any)?.fix === 'function') {
        fixRules.push(planned)
        fixableRuleIds.add(fullRuleId)
        fixableBareRuleNames.add(ruleName)
      }
    }
  }

  const plan = { checkRules, fixRules, fixableRuleIds, fixableBareRuleNames }
  pluginPlanCache.set(cfg, plan)
  return plan
}

/**
 * The plugin rules a run with `cfg` checks, in the order it checks them, for
 * the native engine (native.ts) to reproduce.
 */
export function plannedCheckRules(cfg: PickierConfig): Array<{ id: string, plugin: string, severity?: 'error' | 'warning', options?: unknown }> {
  return getPluginPlan(cfg).checkRules.map(r => ({ id: r.fullRuleId, plugin: r.pluginName, severity: r.severity, options: r.options }))
}

function isShellPath(filePath: string, content: string): boolean {
  return SHELL_EXTS.test(filePath) || SHELL_SHEBANG_RE.test(content)
}

function isLockfilePath(filePath: string): boolean {
  return /(?:^|[/\\])(?:bun\.lock|bun\.lockb|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|npm-shrinkwrap\.json)$/.test(filePath)
}

function shouldRunPlannedRule(rule: PlannedRule, filePath: string, content: string): boolean {
  if (rule.fullRuleId === 'pickier/no-handrolled-migrations')
    return isMigrationFilePath(filePath, (rule.options as any)?.migrationsDirs)
  if (rule.fullRuleId === 'pickier/no-inline-route-handlers')
    return isRouteFilePath(filePath, (rule.options as any)?.routesDirs)
  if (rule.fullRuleId === 'pickier/stacks-route-hygiene')
    return isStacksRouteOrActionFile(filePath, (rule.options as any)?.routesDirs, (rule.options as any)?.actionsDirs)
  const isSql = /\.sql$/i.test(filePath)
  if (isSql)
    return false
  switch (rule.pluginName) {
    case 'markdown':
      return /\.(?:md|mdx|markdown)$/i.test(filePath)
    case 'shell':
      return isShellPath(filePath, content)
    case 'stx':
      if (/\.stx$/i.test(filePath))
        return true
      // `stx/max-attributes-per-line` also lints plain `.html`/`.htm` files so
      // linting matches `formatCode`, which already wraps HTML attributes using
      // `format.maxAttributesPerLine`.
      if (rule.fullRuleId === 'stx/max-attributes-per-line' && /\.html?$/i.test(filePath))
        return true
      // `stx/no-inline-dom-access` also lints browser-side `.ts` modules — a
      // store, a composable — that a project opts in with the rule's
      // `browserGlobs` option. Lint only; it writes nothing there.
      return rule.fullRuleId === 'stx/no-inline-dom-access'
        && isBrowserSideModule(filePath, rule.options)
    case 'css':
      return /\.css$/i.test(filePath)
    case 'json':
      return /\.jsonc?$/i.test(filePath)
    case 'yaml':
      return /\.ya?ml$/i.test(filePath)
    case 'security':
      return !isLockfilePath(filePath)
    case 'publint':
      return /(?:^|[/\\])package\.json$/.test(filePath)
    case 'lockfile':
      return isLockfilePath(filePath)
    case 'node':
    case 'ts':
    case 'general':
    case 'quality':
    case 'eslint':
    case 'regexp':
    case 'unused-imports':
    case 'perfectionist':
      return /\.(?:ts|js|tsx|jsx|mts|mjs|cts|cjs)$/.test(filePath)
    default:
      return true
  }
}

/**
 * Run the planned plugin rules on one file. With `skip`, the rules with those
 * plan ids are left out and each issue carries `pos`, its rule's position in
 * the plan.
 */
export async function applyPlugins(filePath: string, content: string, cfg: PickierConfig, skip?: ReadonlySet<string>): Promise<Array<any>> /* PluginLintIssue[] */ {
  const issues: Array<any> = []
  const plan = getPluginPlan(cfg)

  const baseCtx: RuleContext = { filePath, config: cfg }

  for (let pos = 0; pos < plan.checkRules.length; pos++) {
    const planned = plan.checkRules[pos]!
    if (skip?.has(planned.fullRuleId) || !shouldRunPlannedRule(planned, filePath, content))
      continue
    const first = issues.length
    await runPlannedRule(planned, filePath, content, baseCtx, issues)
    if (skip) {
      for (let k = first; k < issues.length; k++)
        issues[k].pos = pos
    }
  }
  return issues
}

// Active per-rule timing collector (enabled via --timing or PICKIER_TIMING=1)
export interface RuleTimingEntry {
  ms: number
  runs: number
}

let activeRuleTimings: Map<string, RuleTimingEntry> | null = null

function recordRuleTiming(ruleId: string, ms: number): void {
  if (!activeRuleTimings)
    return
  const entry = activeRuleTimings.get(ruleId)
  if (entry) {
    entry.ms += ms
    entry.runs++
  }
  else {
    activeRuleTimings.set(ruleId, { ms, runs: 1 })
  }
}

export function formatRuleTimings(timings: ReadonlyMap<string, RuleTimingEntry>, limit = 15): string {
  const entries = Array.from(timings.entries()).sort((a, b) => b[1].ms - a[1].ms)
  if (entries.length === 0)
    return ''
  const totalMs = entries.reduce((sum, [, e]) => sum + e.ms, 0)
  const shown = entries.slice(0, limit)
  const nameWidth = Math.max(24, ...shown.map(([id]) => id.length + 2))
  const lines: string[] = [
    'Rule timing breakdown:',
    `${'Rule'.padEnd(nameWidth)} | ${'Time (ms)'.padStart(10)} | ${'Runs'.padStart(6)} | ${'Relative'.padStart(8)}`,
    `${'-'.repeat(nameWidth)}-+-${'-'.repeat(10)}-+-${'-'.repeat(6)}-+-${'-'.repeat(8)}`,
  ]
  for (const [id, entry] of shown) {
    const pct = totalMs > 0 ? (entry.ms / totalMs) * 100 : 0
    lines.push(`${id.padEnd(nameWidth)} | ${entry.ms.toFixed(2).padStart(10)} | ${String(entry.runs).padStart(6)} | ${`${pct.toFixed(1)}%`.padStart(8)}`)
  }
  lines.push(`${'-'.repeat(nameWidth)}-+-${'-'.repeat(10)}-+-${'-'.repeat(6)}-+-${'-'.repeat(8)}`)
  lines.push(`${'Total'.padEnd(nameWidth)} | ${totalMs.toFixed(2).padStart(10)} | ${''.padStart(6)} | ${'100.0%'.padStart(8)}`)
  return lines.join('\n')
}

async function runPlannedRule(planned: PlannedRule, filePath: string, content: string, baseCtx: RuleContext, issues: Array<any>): Promise<void> {
  const { fullRuleId, rule, severity: overrideSeverity } = planned
  if (!rule || typeof (rule as any).check !== 'function') {
    // If a rule is referenced in config but has no implementation (e.g.
    // JSON-stripped functions), only raise an internal error when configured
    // as 'error'. Otherwise, skip silently.
    if (overrideSeverity === 'error') {
      issues.push({
        filePath,
        line: 1,
        column: 1,
        ruleId: `${fullRuleId}-internal` as any,
        message: 'Rule missing implementation (check function is undefined)',
        severity: 'error',
      })
    }
    return
  }
  try {
    trace('rule:start', fullRuleId)
    const ruleTimeoutMs = ENV.RULE_TIMEOUT_MS
    const ctx: RuleContext = { ...baseCtx, options: planned.options }
    const started = performance.now()
    const result = (rule as any).check(content, ctx)
    const synchronousElapsed = performance.now() - started
    // Other files run between promise continuations. A synchronous rule owns
    // only its invocation, not the time another file spends checking content.
    // Retain the deadline and elapsed guard for JavaScript async plugins.
    const asynchronous = result != null && typeof result.then === 'function'
    const out = asynchronous
      ? await withTimeout(Promise.resolve(result), Math.max(1, ruleTimeoutMs - synchronousElapsed), `rule:${fullRuleId}`)
      : result
    const elapsed = asynchronous ? performance.now() - started : synchronousElapsed
    if (activeRuleTimings)
      recordRuleTiming(fullRuleId, elapsed)
    if (elapsed > ruleTimeoutMs) {
      // A synchronous rule cannot be cut short, so by the time it is measured
      // it has finished and its findings below are complete: running slow on a
      // busy machine (a CI host under load) says nothing about the code, and
      // failing the lint for it turned a slow runner into a red build. It is
      // reported as a warning. An asynchronous rule that misses its deadline
      // is still an error, because withTimeout gave up on its findings.
      issues.push({
        filePath,
        line: 1,
        column: 1,
        ruleId: `${fullRuleId}-internal` as any,
        message: asynchronous
          ? `Rule exceeded timeout budget: ${Math.round(elapsed)}ms > ${ruleTimeoutMs}ms`
          : `Rule ran slowly: ${Math.round(elapsed)}ms > ${ruleTimeoutMs}ms budget (its results are complete)`,
        severity: asynchronous ? 'error' : 'warning',
      })
    }
    trace('rule:end', fullRuleId, Array.isArray(out) ? out.length : 0)
    for (const i of out) {
      // Ensure all issues have help text
      const issueWithHelp = ensureHelpText(i, fullRuleId)
      if (overrideSeverity)
        issues.push({ ...issueWithHelp, severity: overrideSeverity })
      else
        issues.push(issueWithHelp)
    }
  }
  catch (e: any) {
    issues.push({
      filePath,
      line: 1,
      column: 1,
      ruleId: `${fullRuleId}-internal` as any,
      message: `Rule threw: ${e?.message || e}`,
      severity: 'error',
    })
  }
}

/** Files where a backtick means a template literal rather than a code fence. */
const CODE_FILE_RE = /\.(?:[cm]?[jt]sx?|vue|svelte|stx)$/i

/**
 * Undo any part of a fix that landed inside a template-literal body.
 *
 * A template literal in a source file is frequently a program for something
 * else: a shell script sent over SSH, an injected `<script>` blob, a snippet
 * piped to another runtime. A fixer rewriting `let` to `const`, a `var`
 * declaration, an "unnecessary" escape or a trailing space in there is not
 * tidying code — it is editing a different language's source, and the result
 * is a runtime error somewhere nobody is looking. (One such rewrite broke a
 * mail server's forwarding rules and reported nothing.)
 *
 * `prefer-const` and `no-unused-vars` each grew their own guard for this;
 * every other fixer had none. Doing it here covers all of them, including
 * ones written later.
 *
 * Only whole lines are compared, and only when the fix kept the line count —
 * a fixer that adds or removes lines cannot be mapped back safely, and those
 * are formatting fixers that do not rewrite embedded code.
 */
function preserveTemplateBodies(before: string, after: string, filePath: string): string {
  if (!CODE_FILE_RE.test(filePath) || !before.includes('`'))
    return after

  const beforeLines = before.split(/\r?\n/)
  const afterLines = after.split(/\r?\n/)
  if (beforeLines.length !== afterLines.length)
    return after

  const inTemplate = computeLineStartsInTemplate(before)
  let restored = 0

  for (let i = 0; i < afterLines.length; i++) {
    if (inTemplate[i] && afterLines[i] !== beforeLines[i]) {
      afterLines[i] = beforeLines[i]
      restored++
    }
  }

  return restored > 0 ? afterLines.join('\n') : after
}

/**
 * `after` with every line this rule is disabled on put back the way it was,
 * or `before` when that cannot be done without losing something.
 *
 * A fixer is handed the whole file and hands a whole file back, so the only
 * way to tell what it did is to compare the two line by line. Where the line
 * counts match and no content moved between lines, reinstating a disabled
 * line leaves the rule's fixes to the rest of the file standing. Where lines
 * were added or removed there is nothing to line the two versions up
 * against, and where content moved - `sort-imports` reordering a block -
 * reinstating one line would hold it twice and lose another; in both cases
 * the rule's fix is dropped for this file instead.
 */
function restoreSuppressedLines(before: string, after: string, ruleId: string, directives: DisableDirectives): string {
  const beforeLines = before.split(/\r?\n/)
  const afterLines = after.split(/\r?\n/)

  if (beforeLines.length !== afterLines.length) {
    for (let i = 0; i < beforeLines.length; i++) {
      if (isSuppressed(ruleId, i + 1, directives))
        return before
    }
    return after
  }

  const changed: number[] = []
  for (let i = 0; i < beforeLines.length; i++) {
    if (beforeLines[i] !== afterLines[i])
      changed.push(i)
  }
  const suppressed = changed.filter(i => isSuppressed(ruleId, i + 1, directives))
  if (suppressed.length === 0)
    return after

  // Content that one changed line gave up and another took on means the
  // rewrite moved lines rather than editing them in place.
  const vacated = new Map<string, number>()
  for (const i of changed) {
    const key = beforeLines[i].trim()
    if (key)
      vacated.set(key, i)
  }
  for (const i of changed) {
    const key = afterLines[i].trim()
    if (!key)
      continue
    const from = vacated.get(key)
    if (from !== undefined && from !== i)
      return before
  }

  const out = afterLines.slice()
  for (const i of suppressed)
    out[i] = beforeLines[i]
  return out.join('\n')
}

function applyPluginFixes(filePath: string, content: string, cfg: PickierConfig, fixOpts?: { dryRun?: boolean }): string {
  const plan = getPluginPlan(cfg)
  const baseCtx: RuleContext = { filePath, config: cfg, dryRun: fixOpts?.dryRun }
  let out = content
  let changed = true
  let passes = 0
  // Directives are read off the content a rule was handed, because earlier
  // fixers in the same pass move lines. Parsed once per version of it rather
  // than once per rule: 100+ fixers over five passes would otherwise re-read
  // the file for every one of them.
  let directiveSource: string | null = null
  let directives: DisableDirectives | null = null
  while (changed && passes++ < MAX_FIXER_PASSES) {
    changed = false
    for (const planned of plan.fixRules) {
      if (!shouldRunPlannedRule(planned, filePath, out))
        continue
      const ctx: RuleContext = { ...baseCtx, options: planned.options }
      let fixed: string
      try {
        fixed = planned.rule.fix(out, ctx)
      }
      catch (err) {
        trace('applyPluginFixes error:', planned.fullRuleId, err)
        continue
      }
      // Rules that edit string content (class lists, prose) mean to reach
      // inside templates; rules that rewrite JS syntax do not.
      let next = planned.rule.meta?.editsStringContent
        ? fixed
        : preserveTemplateBodies(out, fixed, filePath)
      // `applyPlugins` runs every reported issue past `isSuppressed`, so
      // `// eslint-disable-next-line <rule>` hides a warning. A fixer is
      // handed the whole file and returns the whole file, so the driver had
      // no way to tell which lines it rewrote and wrote the result out
      // verbatim: `--fix` edited lines the reporter had just agreed to leave
      // alone, the contents of string literals among them (#1394).
      //
      // A whole-content fixer offers no ranges to filter, so a disabled
      // line is reinstated after the fact where the two versions can be
      // lined up, and the rule's fix is dropped for the file where they
      // cannot.
      if (next !== out && out.includes('-disable')) {
        if (directiveSource !== out) {
          directives = parseDisableDirectives(out)
          directiveSource = out
        }
        next = restoreSuppressedLines(out, next, planned.fullRuleId, directives!)
      }
      if (next !== out) {
        out = next
        changed = true
      }
    }
  }
  return out
}

/**
 * Remove `debugger` statement lines — the --fix half of the built-in
 * `no-debugger` rule.
 *
 * Line-for-line mirror of the scan's gates, for the same reason
 * `indentRuleSeverity` exists (#1372): the fixer previously deleted any line
 * matching /^\s*debugger\b/ in ANY file — yaml keys (`debugger: true`),
 * markdown code examples, template-literal string content, block-comment
 * text, and lines suppressed via disable directives — none of which the
 * scan reports.
 */
function removeDebuggerLines(filePath: string, content: string, cfg: PickierConfig, suppress: DisableDirectives, commentLines: Set<number>): string {
  const wantDebugger = resolveRuleSeverity(cfg, 'no-debugger', ['noDebugger'])
  if (!wantDebugger || !content.includes('debugger'))
    return content
  // Same file gate as the scan's `skipCodeRules`.
  const ext = filePath.split('.').pop()?.toLowerCase() ?? ''
  const isShellFile = SHELL_EXTS.test(filePath) || SHELL_SHEBANG_RE.test(content)
  if (ext === 'md' || ext === 'yaml' || ext === 'yml' || ext === 'json' || ext === 'jsonc' || ext === 'css' || isShellFile)
    return content
  const dbgLine = /^\s*debugger\b/
  const linesInTemplate = templateLiteralLines(content)
  const parts = content.split(/\r?\n/)
  const next: string[] = []
  let changed = false
  for (let i = 0; i < parts.length; i++) {
    const ln = parts[i]
    const lineNo = i + 1
    if (dbgLine.test(ln) && !commentLines.has(lineNo) && !linesInTemplate.has(lineNo) && !isSuppressed('no-debugger', lineNo, suppress)) {
      changed = true
      continue
    }
    next.push(ln)
  }
  return changed ? next.join('\n') : content
}

/**
 * Whether the built-in `indent` rule applies to a file at all.
 *
 * Single gate shared by the scan (`scanContentOptimized`) and the `--fix`
 * rewrite (`fixIndentLineLocal` call site). Keeping one predicate is the
 * point: when the two sites carried separate hand-maintained conditions,
 * `--fix` rewrote template files no diagnostic ever mentioned, left yaml
 * warnings it advertised as fixable, and ignored `rules.indent: 'off'` (#1372).
 *
 * Exclusions:
 *  - explicit opt-out via rules.indent / pluginRules.indent /
 *    pluginRules['style/indent']
 *  - markdown: lists, blockquotes, and continuation lines legitimately use
 *    3-space and other non-multiple-of-indentSize widths per CommonMark
 *  - templates (.stx/.html/.htm/.vue): markup and embedded scripts mix
 *    indentation conventions, same reasoning as the quotes-rule skip
 *  - yaml: indentation is semantic — rounding a line down to the nearest
 *    stop would silently reparent keys
 *  - shell: the shell plugin owns indentation (`shell/indent`) with a
 *    structure-aware fixer; the line-local rounding here would fight it
 */
function indentRuleSeverity(filePath: string, content: string, cfg: PickierConfig): 'warning' | 'error' | undefined {
  const severity = resolveRuleSeverity(cfg, 'indent', ['style/indent'], 'warn')
  if (!severity)
    return undefined
  const ext = filePath.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'md')
    return undefined
  if (ext === 'stx' || ext === 'html' || ext === 'htm' || ext === 'vue')
    return undefined
  if (ext === 'yaml' || ext === 'yml' || ext === 'sql')
    return undefined
  if (SHELL_EXTS.test(filePath) || SHELL_SHEBANG_RE.test(content))
    return undefined
  return severity
}

/**
 * Line-local indent normalization that pairs with `hasIndentIssue`.
 *
 * Callers must gate on `indentRuleSeverity` — this function is file-type
 * agnostic and would happily rewrite yaml or markdown handed to it.
 *
 * Line gates mirror the scan (#1372): comment-only lines, template-literal
 * content (string data — rewriting it changes runtime values), and lines
 * suppressed via disable directives are left untouched.
 *
 * For each line whose leading whitespace would be flagged, rewrite just that
 * leading whitespace — never touch the rest of the line, never re-derive the
 * "correct" indent level from surrounding code. This stays well clear of the
 * bracket-counting reflow in `processCodeLinesFused`, which mangles JSDoc
 * comments, multi-line function signatures, and generics.
 *
 * Rounding strategy:
 *  - tabs style: tabs allowed; any non-tab → expand to tabs by treating
 *    indentSize spaces as one tab; remainder spaces are dropped.
 *  - spaces style: any tab → expand to indentSize spaces, then round the
 *    total down to the nearest multiple of indentSize.
 *
 * Rounding *down* preserves intent: a flagged line is at a depth slightly
 * past a valid stop, so the nearest valid stop ≤ current depth is the
 * least-surprising answer.
 */
function fixIndentLineLocal(content: string, cfg: PickierConfig, suppress: DisableDirectives, commentLines: Set<number>): string {
  const indentSize = cfg.format.indent
  const indentStyle = cfg.format.indentStyle
  const linesInTemplate = templateLiteralLines(content)
  const lines = content.split(/\r?\n/)
  let changed = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineNo = i + 1
    if (commentLines.has(lineNo) || linesInTemplate.has(lineNo) || isSuppressed('indent', lineNo, suppress))
      continue
    let wsEnd = 0
    while (wsEnd < line.length && (line.charCodeAt(wsEnd) === 32 || line.charCodeAt(wsEnd) === 9))
      wsEnd++
    if (wsEnd === 0)
      continue
    const leading = line.slice(0, wsEnd)
    if (!hasIndentIssue(leading, indentSize, indentStyle, line))
      continue

    let newLeading: string
    if (indentStyle === 'tabs') {
      // Convert any spaces to tabs, dropping fractional remainders.
      let spaceCount = 0
      let tabCount = 0
      for (let j = 0; j < leading.length; j++) {
        const ch = leading.charCodeAt(j)
        if (ch === 9) tabCount++
        else spaceCount++
      }
      const extraTabs = Math.floor(spaceCount / indentSize)
      newLeading = '\t'.repeat(tabCount + extraTabs)
    }
    else {
      // Convert tabs to spaces, then round down to nearest indentSize.
      let total = 0
      for (let j = 0; j < leading.length; j++) {
        const ch = leading.charCodeAt(j)
        if (ch === 9) total += indentSize
        else total++
      }
      const rounded = Math.floor(total / indentSize) * indentSize
      newLeading = ' '.repeat(rounded)
    }

    if (newLeading !== leading) {
      lines[i] = newLeading + line.slice(wsEnd)
      changed = true
    }
  }
  return changed ? lines.join('\n') : content
}

/**
 * Line numbers that fall inside a multi-line template literal.
 *
 * This has to lex, not count: a backtick inside a string, a comment or a regex
 * is not a template delimiter. Counting them meant a single regex such as
 * /`([^`]+)`/g — three backticks — inverted the answer for every line after it
 * in the file, and quote checking then ran over template bodies.
 */
// Scanning and fixing ask for the same file's template lines several times;
// keep the last answer. Callers only read the set.
let lastTemplateLines: { content: string, lines: Set<number> } | null = null

/**
 * Start linting a file. The scans the rules share (lexing, masking, template
 * lines) are cached by content so each runs once per file - and only per
 * file: linting the same text again redoes the work, as it would for a new
 * file, rather than reusing a previous call's results.
 */
function beginFile(): void {
  lastTemplateLines = null
  resetLexCache()
}

function templateLiteralLines(content: string): Set<number> {
  if (lastTemplateLines !== null && lastTemplateLines.content === content)
    return lastTemplateLines.lines
  const lines = scanTemplateLiteralLines(content)
  lastTemplateLines = { content, lines }
  return lines
}

// States for scanTemplateLiteralLines
const S_CODE = 0
const S_SINGLE = 1
const S_DOUBLE = 2
const S_LINE_COMMENT = 3
const S_BLOCK_COMMENT = 4
const S_REGEX = 5
const S_REGEX_CLASS = 6
// Stack frames
const F_TEMPLATE = 1
const F_INTERPOLATION = 2

/**
 * The lines that fall inside a multi-line template literal; see
 * templateLiteralLines. A character loop over the whole file, written for
 * how it runs on a cold start - once per file, mostly in the interpreter -
 * so it compares character codes and keeps "inside a template" in a flag
 * rather than allocating a string and calling a closure per character.
 */
function scanTemplateLiteralLines(content: string): Set<number> {
  const inside = new Set<number>()
  if (!content.includes('`'))
    return inside

  // Each open template pushes a frame; `${` inside one pushes an interpolation
  // frame, whose contents are code again and may open templates of their own.
  const stack: number[] = []
  const interpBraces: number[] = []
  let inTemplate = false
  let state = S_CODE
  let line = 1
  let lastAdded = 0
  // Index of the last non-whitespace code character on this line, -1 for none
  let lastSignificant = -1
  let lineStart = 0
  const length = content.length
  let i = 0

  /**
   * Step over the character an escape applies to. A line break is one of
   * them - a shell script in a template literal ends its continued lines
   * with a backslash - and stepping over it without counting the line
   * shifts every line after it, so the lines a caller is told are template
   * content are not the lines that are (#1380).
   */
  const skipEscaped = (): void => {
    i++
    if (content.charCodeAt(i) === 10) {
      line++
      lineStart = i + 1
      lastSignificant = -1
    }
  }

  for (; i < length; i++) {
    const c = content.charCodeAt(i)

    if (c === 10) {
      if (state === S_LINE_COMMENT)
        state = S_CODE
      line++
      lineStart = i + 1
      lastSignificant = -1
      continue
    }

    if (state === S_CODE && inTemplate && lastAdded !== line) {
      inside.add(line)
      lastAdded = line
    }

    if (state !== S_CODE) {
      switch (state) {
        case S_SINGLE:
        case S_DOUBLE:
          if (c === 92)
            skipEscaped()
          else if ((state === S_SINGLE && c === 39) || (state === S_DOUBLE && c === 34))
            state = S_CODE
          break
        case S_BLOCK_COMMENT:
          if (c === 42 && content.charCodeAt(i + 1) === 47) {
            i++
            state = S_CODE
          }
          break
        case S_REGEX:
          if (c === 92)
            skipEscaped()
          else if (c === 91)
            state = S_REGEX_CLASS
          else if (c === 47)
            state = S_CODE
          break
        case S_REGEX_CLASS:
          if (c === 92)
            skipEscaped()
          else if (c === 93)
            state = S_REGEX
          break
      }
      continue
    }

    // Code, which is also the inside of a template literal body.
    if (inTemplate) {
      if (c === 92) {
        skipEscaped()
        continue
      }
      if (c === 96) {
        stack.pop()
        inTemplate = stack.length > 0 && stack[stack.length - 1] === F_TEMPLATE
        continue
      }
      if (c === 36 && content.charCodeAt(i + 1) === 123) {
        stack.push(F_INTERPOLATION)
        interpBraces.push(0)
        inTemplate = false
        i++
        continue
      }
      continue
    }

    if (c === 96) {
      stack.push(F_TEMPLATE)
      inTemplate = true
      if (lastAdded !== line) {
        inside.add(line)
        lastAdded = line
      }
      continue
    }
    if (c === 39) {
      state = S_SINGLE
      continue
    }
    if (c === 34) {
      state = S_DOUBLE
      continue
    }
    if (c === 47) {
      const next = content.charCodeAt(i + 1)
      if (next === 47) {
        state = S_LINE_COMMENT
        i++
        continue
      }
      if (next === 42) {
        state = S_BLOCK_COMMENT
        i++
        continue
      }
      if (isRegexStart(lastSignificant < 0 ? '' : content[lastSignificant]!, content.slice(lineStart, i + 1), i - lineStart)) {
        state = S_REGEX
        continue
      }
    }
    if (c === 123 && stack.length > 0 && stack[stack.length - 1] === F_INTERPOLATION) {
      interpBraces[interpBraces.length - 1]++
      lastSignificant = i
      continue
    }
    if (c === 125 && stack.length > 0 && stack[stack.length - 1] === F_INTERPOLATION) {
      if (interpBraces[interpBraces.length - 1]! > 0) {
        interpBraces[interpBraces.length - 1]--
        lastSignificant = i
      }
      else {
        interpBraces.pop()
        stack.pop()
        inTemplate = stack.length > 0 && stack[stack.length - 1] === F_TEMPLATE
      }
      continue
    }

    // Not whitespace (as `/\s/` defines it)
    if (!(c === 32 || (c >= 9 && c <= 13) || (c >= 128 && /\s/.test(content[i]!))))
      lastSignificant = i
  }

  return inside
}

/**
 * The text inside the parentheses following `keyword`, respecting nesting.
 *
 * A `[^)]*` capture stops at the first `)`, which for
 * `while ((m = re.exec(s)) !== null)` yields `(m = re.exec(s` — an assignment
 * with no closing paren, and no way to tell it was parenthesised.
 */
function conditionText(line: string, keyword: RegExp): string | null {
  const match = line.match(keyword)
  if (!match || match.index === undefined)
    return null

  const open = match.index + match[0].length - 1
  let depth = 0
  for (let i = open; i < line.length; i++) {
    if (line[i] === '(') {
      depth++
    }
    else if (line[i] === ')') {
      depth--
      if (depth === 0)
        return line.slice(open + 1, i)
    }
  }
  return null
}

/**
 * Drop parenthesised sub-expressions, keeping only what sits at the top level
 * of the condition.
 *
 * This is what makes the rule's own advice true: an assignment wrapped in its
 * own parentheses — `while ((m = re.exec(s)) !== null)`, the idiomatic exec
 * loop — is deliberate and allowed, matching ESLint's `except-parens` default.
 */
function topLevelOnly(condition: string): string {
  let result = ''
  let depth = 0
  for (const ch of condition) {
    if (ch === '(') {
      depth++
      continue
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1)
      continue
    }
    if (depth === 0)
      result += ch
  }
  return result
}

// Helper function to remove regex literals from a line
function stripRegexLiterals(line: string): string {
  // Only a `/` can start a regex or a comment; without one the line is copied as is
  if (!line.includes('/'))
    return line
  let result = ''
  let i = 0
  while (i < line.length) {
    // Check if we're at the start of a regex literal
    if (line[i] === '/') {
      // A comment is not a regex. Leave the rest of the line for stripComments,
      // which knows how to keep string contents intact.
      if (line[i + 1] === '/' || line[i + 1] === '*')
        return result + line.slice(i)

      // isRegexStart is the canonical test, and it accepts a regex that opens
      // the line — an argument on its own line in a multi-line call. The
      // lookbehind this replaced required a preceding operator, so it missed
      // exactly that shape and left the regex body to be read as code.
      const before = line.slice(0, i).trimEnd()
      if (isRegexStart(before[before.length - 1] ?? '', line, i)) {
        // This looks like a regex literal, skip to the closing /
        i++ // skip opening /
        // A `/` inside a character class is a literal slash, not the end of
        // the regex — /[^/]+/ would otherwise terminate at the wrong place.
        let inClass = false
        while (i < line.length) {
          if (line[i] === '\\') {
            i += 2 // skip escape sequence
            continue
          }
          if (line[i] === '[') {
            inClass = true
          }
          else if (line[i] === ']') {
            inClass = false
          }
          else if (line[i] === '/' && !inClass) {
            i++ // skip closing /
            // skip any regex flags (g, i, m, etc.)
            while (i < line.length && /[gimsuvy]/.test(line[i])) {
              i++
            }
            break
          }
          i++
        }
        continue
      }
    }
    result += line[i]
    i++
  }
  return result
}

// Return true when a `/` at `line[idx]` starts a regex literal (as opposed to
// division). Uses the last significant (non-whitespace) character on the line
// up to that point, plus a small keyword lookbehind.
function isRegexStart(lastSignificant: string, line: string, idx: number): boolean {
  if (lastSignificant === '')
    return true
  const regexAfter = '([{,:;!?&|=<>~^+*%-'
  if (regexAfter.includes(lastSignificant))
    return true
  if (/[A-Za-z_$]/.test(lastSignificant)) {
    const prefix = line.slice(0, idx).trimEnd()
    if (/(?:^|[^A-Za-z0-9_$])(?:return|typeof|instanceof|new|delete|void|in|of|yield|await|throw|case)$/.test(prefix))
      return true
  }
  return false
}

// Strip comments from a line, preserving string content
function stripComments(line: string): string {
  // Only a `/` can start a comment; without one the line is copied as is
  if (!line.includes('/'))
    return line
  let result = ''
  let i = 0
  let inString: 'single' | 'double' | 'template' | null = null
  let escaped = false

  while (i < line.length) {
    const ch = line[i]
    const next = line[i + 1]

    if (escaped) {
      result += ch
      escaped = false
      i++
      continue
    }

    if (ch === '\\' && inString) {
      escaped = true
      result += ch
      i++
      continue
    }

    // Handle string boundaries
    if (!inString) {
      if (ch === '"') {
        inString = 'double'
        result += ch
        i++
        continue
      }
      if (ch === '\'') {
        inString = 'single'
        result += ch
        i++
        continue
      }
      if (ch === '`') {
        inString = 'template'
        result += ch
        i++
        continue
      }

      // Check for single-line comment
      if (ch === '/' && next === '/') {
        // Rest of line is a comment, stop here
        break
      }

      // Check for block comment start
      if (ch === '/' && next === '*') {
        // Skip until we find */
        i += 2
        while (i < line.length) {
          if (line[i] === '*' && line[i + 1] === '/') {
            i += 2
            break
          }
          i++
        }
        // Add a space to preserve word boundaries
        result += ' '
        continue
      }

      result += ch
      i++
    }
    else {
      // Inside string, check for end
      if ((inString === 'double' && ch === '"')
        || (inString === 'single' && ch === '\'')
        || (inString === 'template' && ch === '`')) {
        inString = null
      }
      result += ch
      i++
    }
  }

  return result
}

// Build a set of line numbers that are entirely inside comments
// Uses a proper state machine to handle strings, block comments, and line comments correctly
function getCommentLines(content: string, filePath?: string): Set<number> {
  const commentLines = new Set<number>()
  // Mark HTML `<!-- ... -->` comment-only lines in markup/template files so
  // built-in rules (no-console, no-debugger) ignore commented-out markup/code.
  if (content.includes('<!--') && (!filePath || /\.(?:stx|html|htm|vue|svelte)$/i.test(filePath))) {
    const rawLines = content.split(/\r?\n/)
    let inHtmlComment = false
    for (let li = 0; li < rawLines.length; li++) {
      const trimmed = rawLines[li]!.trim()
      if (inHtmlComment) {
        if (trimmed.includes('-->')) {
          const after = trimmed.slice(trimmed.indexOf('-->') + 3).trim()
          inHtmlComment = false
          if (!after)
            commentLines.add(li + 1)
        }
        else {
          commentLines.add(li + 1)
        }
        continue
      }
      if (trimmed.startsWith('<!--')) {
        const closeIdx = trimmed.indexOf('-->', 4)
        if (closeIdx === -1) {
          commentLines.add(li + 1)
          inHtmlComment = true
        }
        else if (!trimmed.slice(closeIdx + 3).trim()) {
          commentLines.add(li + 1)
        }
      }
    }
  }

  // Track state while parsing
  type State = 'code' | 'string-single' | 'string-double' | 'string-template' | 'line-comment' | 'block-comment'
  let state: State = 'code'
  let lineNo = 1
  let lineHasCode = false // Track if current line has any non-comment code
  let lineSawComment = false // Track if current line contains only comment text
  let lineStartedInBlockComment = false // Track if line started inside a block comment
  // Brace-depth stack for `${ … }` template-literal interpolations. Each entry
  // tracks the `{`/`}` nesting inside one interpolation so the closing `}` is
  // matched correctly (and nested templates/regex/strings don't desync the
  // scanner, which previously made block comments below a template literal with
  // an interpolation get misread as code).
  const interpStack: number[] = []

  for (let i = 0; i < content.length; i++) {
    const ch = content[i]
    const next = content[i + 1]

    // Handle newlines - finalize line state
    if (ch === '\n') {
      // A line is a "comment line" if:
      // 1. It started in a block comment and stayed there, OR
      // 2. It has no code (only whitespace/comments)
      if (lineStartedInBlockComment && state === 'block-comment') {
        commentLines.add(lineNo)
      }
      else if (!lineHasCode && lineSawComment && state !== 'block-comment') {
        // Line had no code and contains a complete line/block comment.
        commentLines.add(lineNo)
      }
      else if (!lineHasCode && state === 'block-comment') {
        commentLines.add(lineNo)
      }

      // Reset for next line
      lineNo++
      lineHasCode = false
      lineSawComment = false
      lineStartedInBlockComment = (state === 'block-comment')

      // Line comments end at newline
      if (state === 'line-comment') {
        state = 'code'
      }
      continue
    }

    // State transitions
    switch (state) {
      case 'code':
        if (ch === '/' && next === '/') {
          state = 'line-comment'
          lineSawComment = true
          i++ // skip next char
        }
        else if (ch === '/' && next === '*') {
          // Check if this `/*` starts a regex literal rather than a block comment
          // Only treat as regex if preceded by an operator — NOT after newline (which is a comment)
          let isRegex = false
          if (i > 0) {
            let k = i - 1
            while (k > 0 && (content[k] === ' ' || content[k] === '\t')) k--
            const bc = content[k]
            // If preceded by an operator/delimiter (but NOT newline), it's likely a regex like /*/
            if ('=([{,;!&|?:~^%+-'.includes(bc) && bc !== '\n') {
              isRegex = true
            }
            // 'return', 'case', etc.
            else if (/[a-z]/.test(bc)) {
              const slice = content.slice(Math.max(0, k - 6), k + 1)
              if (/\b(?:return|case|typeof|void|in|of|new|throw|delete)$/.test(slice)) {
                isRegex = true
              }
            }
          }
          if (isRegex) {
            // Skip the regex literal
            lineHasCode = true
            i++ // skip past the `*`
            while (i < content.length) {
              if (content[i] === '\\') {
                i += 2
                continue
              }
              if (content[i] === '/') {
                i++
                break
              }
              if (content[i] === '\n') {
                break // unterminated regex, stop
              }
              i++
            }
            // Skip flags
            while (i < content.length && /[gimsuy]/.test(content[i])) {
              i++
            }
            i-- // will be incremented by for loop
          }
          else {
            lineSawComment = true
            state = 'block-comment'
            i++ // skip next char
          }
        }
        else if (ch === '/' && next !== undefined) {
          // Check if this `/` starts a regex literal (not followed by `*` or `/`)
          let isRegex = false
          if (i > 0) {
            let k = i - 1
            while (k > 0 && (content[k] === ' ' || content[k] === '\t')) k--
            const bc = content[k]
            if ('=([{,;!&|?:~^%+-'.includes(bc) || bc === '\n') {
              isRegex = true
            }
else if (/[a-z]/.test(bc)) {
              const slice = content.slice(Math.max(0, k - 6), k + 1)
              if (/\b(?:return|case|typeof|void|in|of|new|throw|delete)$/.test(slice)) {
                isRegex = true
              }
            }
          }
          if (isRegex) {
            lineHasCode = true
            i++ // skip past the first char after `/`
            while (i < content.length) {
              if (content[i] === '\\') {
                i += 2
                continue
              }
              if (content[i] === '/') {
                i++
                break
              }
              if (content[i] === '\n') {
                break
              }
              i++
            }
            while (i < content.length && /[gimsuy]/.test(content[i])) {
              i++
            }
            i--
          }
else {
            lineHasCode = true
          }
        }
        else if (ch === '\'') {
          state = 'string-single'
          lineHasCode = true
        }
        else if (ch === '"') {
          state = 'string-double'
          lineHasCode = true
        }
        else if (ch === '`') {
          state = 'string-template'
          lineHasCode = true
        }
        else if (ch === '{') {
          // Track nesting inside an active `${ … }` interpolation.
          if (interpStack.length)
            interpStack[interpStack.length - 1]++
          lineHasCode = true
        }
        else if (ch === '}') {
          // A `}` at interpolation depth 0 closes the interpolation and returns
          // to the enclosing template literal; otherwise it's a normal block.
          if (interpStack.length) {
            if (interpStack[interpStack.length - 1] === 0) {
              interpStack.pop()
              state = 'string-template'
            }
            else {
              interpStack[interpStack.length - 1]--
            }
          }
          lineHasCode = true
        }
        // Not whitespace as `/\s/` has it (ch is one character)
        else if (ch !== ' ' && (ch < '\t' || ch > '\r') && (ch < '\u0080' || !/\s/.test(ch))) {
          lineHasCode = true
        }
        break

      case 'string-single':
        if (ch === '\\') {
          if (i + 1 < content.length && content[i + 1] !== '\n')
            i++
          break
        }
        if (ch === '\'') state = 'code'
        break

      case 'string-double':
        if (ch === '\\') {
          if (i + 1 < content.length && content[i + 1] !== '\n')
            i++
          break
        }
        if (ch === '"') state = 'code'
        break

      case 'string-template':
        if (ch === '\\') {
          if (i + 1 < content.length && content[i + 1] !== '\n')
            i++
          break
        }
        if (ch === '$' && next === '{') {
          // Enter a `${ … }` interpolation: its contents are code.
          interpStack.push(0)
          state = 'code'
          i++ // skip '{'
          break
        }
        if (ch === '`') state = 'code'
        break

      case 'line-comment':
        // Stay in line comment until newline (handled above)
        break

      case 'block-comment':
        if (ch === '*' && next === '/') {
          state = 'code'
          i++ // skip next char
        }
        break
    }
  }

  // Handle last line (no trailing newline)
  if (lineStartedInBlockComment && state === 'block-comment') {
    commentLines.add(lineNo)
  }
  else if (!lineHasCode && lineSawComment && state !== 'block-comment') {
    commentLines.add(lineNo)
  }
  else if (!lineHasCode && state === 'block-comment') {
    commentLines.add(lineNo)
  }

  return commentLines
}

type JsTsLoader = 'ts' | 'tsx' | 'js' | 'jsx'

let cachedTranspilers: Record<JsTsLoader, Bun.Transpiler> | null = null

function getSyntaxLoader(filePath: string): JsTsLoader | null {
  const dot = filePath.lastIndexOf('.')
  if (dot === -1)
    return null
  const ext = filePath.slice(dot + 1).toLowerCase()
  if (ext === 'ts' || ext === 'mts' || ext === 'cts')
    return 'ts'
  if (ext === 'tsx')
    return 'tsx'
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs')
    return 'js'
  if (ext === 'jsx')
    return 'jsx'
  return null
}

/**
 * Parse a JS/TS file with Bun's native transpiler scanner (`Bun.Transpiler.scan`)
 * so syntax errors are reported at their exact line/column with exit code 1
 * instead of silently passing lint (#1421).
 */
export function checkJsTsSyntax(filePath: string, content: string, cfg: PickierConfig): LintIssue[] {
  if (!content.trim())
    return []
  if (typeof Bun === 'undefined' || typeof Bun.Transpiler !== 'function')
    return []
  const loader = getSyntaxLoader(filePath)
  if (!loader)
    return []
  const severity = resolveRuleSeverity(cfg, 'syntax-error', ['syntaxError'], 'error')
  if (!severity)
    return []

  if (!cachedTranspilers) {
    cachedTranspilers = {
      ts: new Bun.Transpiler({ loader: 'ts' }),
      tsx: new Bun.Transpiler({ loader: 'tsx' }),
      js: new Bun.Transpiler({ loader: 'js' }),
      jsx: new Bun.Transpiler({ loader: 'jsx' }),
    }
  }

  try {
    cachedTranspilers[loader].scan(content)
    return []
  }
  catch (err: any) {
    const rawErrors: any[] = Array.isArray(err?.errors) && err.errors.length > 0 ? err.errors : [err]
    const seen = new Set<string>()
    const syntaxIssues: LintIssue[] = []
    for (const e of rawErrors) {
      const line = typeof e?.position?.line === 'number' && e.position.line >= 1 ? e.position.line : 1
      const column = typeof e?.position?.column === 'number' && e.position.column >= 1 ? e.position.column : 1
      const message = typeof e?.message === 'string' && e.message.trim() ? e.message.trim() : 'Syntax error'
      const key = `${line}:${column}:${message}`
      if (seen.has(key))
        continue
      seen.add(key)
      syntaxIssues.push({
        filePath,
        line,
        column,
        ruleId: 'syntax-error',
        message,
        severity,
        help: 'Fix the syntax error so this file parses as valid JavaScript/TypeScript.',
      })
    }
    return syntaxIssues
  }
}

// Optimized version that accepts pre-computed directive and comment data
export function scanContentOptimized(
  filePath: string,
  content: string,
  cfg: PickierConfig,
  suppress: DisableDirectives,
  commentLines: Set<number>,
): LintIssue[] {
  const issues: LintIssue[] = checkJsTsSyntax(filePath, content, cfg)

  const preferredQuotes = cfg.format.quotes
  // Skip quotes check for JSON/JSONC files (double quotes required by spec), lock files,
  // markdown files (HTML attributes use double quotes), and YAML files
  const fileExt = filePath.split('.').pop()?.toLowerCase() ?? ''
  const isMd = fileExt === 'md'
  const isShell = fileExt === 'sh' || fileExt === 'bash' || fileExt === 'zsh'
    || fileExt === 'ksh' || fileExt === 'dash'
    || /^#!\s*(?:\/usr\/bin\/env\s+)?(?:ba|z|k|da)?sh\b/.test(content)
  const quotesSeverity = resolveRuleSeverity(cfg, 'quotes', ['style/quotes'], 'warn')
  const skipQuotesCheck = !quotesSeverity
    || fileExt === 'json' || fileExt === 'jsonc' || fileExt === 'lock' || fileExt === 'css' || fileExt === 'sql'
    || isMd || fileExt === 'yaml' || fileExt === 'yml'
    // .stx templates legitimately mix HTML attribute quotes (double) with JS
    // expression quotes (single), so the rule produces noise here.
    || fileExt === 'stx' || fileExt === 'html' || fileExt === 'htm' || fileExt === 'vue'
    || isShell
    || filePath.endsWith('bun.lock')
  // Skip code-level rules for non-code files (markdown, yaml, sql, etc.)
  const skipCodeRules = isMd || fileExt === 'yaml' || fileExt === 'yml' || fileExt === 'json' || fileExt === 'jsonc' || fileExt === 'css' || fileExt === 'sql' || isShell
  const indentSeverity = indentRuleSeverity(filePath, content, cfg)
  let quotesReported = false
  // Every built-in rule resolves its severity the same way plugin rules do:
  // by reported id first, then the legacy camelCase key it used to read
  // directly. `undefined` means off, so each gate below doubles as the
  // opt-out check.
  const wantDebugger = resolveRuleSeverity(cfg, 'no-debugger', ['noDebugger'])
  const wantConsole = resolveRuleSeverity(cfg, 'no-console', ['noConsole'])
  const wantNoTemplateCurly = resolveRuleSeverity(cfg, 'no-template-curly-in-string', ['noTemplateCurlyInString'])
  const wantNoCondAssign = resolveRuleSeverity(cfg, 'no-cond-assign', ['noCondAssign'])
  const consoleCall = /\bconsole\.log\s*\(/
  const debuggerStmt = /^\s*debugger\b/

  // Whole-file fast-paths: skip checks whose required characters/keywords are absent
  const badQuote = preferredQuotes === 'single' ? '"' : '\''
  const needQuotes = !skipQuotesCheck && content.includes(badQuote)
  const needIndent = Boolean(indentSeverity)
  const needDebugger = !skipCodeRules && Boolean(wantDebugger) && content.includes('debugger')
  const needConsole = !skipCodeRules && Boolean(wantConsole) && content.includes('console.log')
  const needCurly = !skipCodeRules && Boolean(wantNoTemplateCurly) && content.includes('\x24{')
  const needCondAssign = !skipCodeRules && Boolean(wantNoCondAssign) && content.includes('=')
  if (!needQuotes && !needIndent && !needDebugger && !needConsole && !needCurly && !needCondAssign)
    return issues

  // Base formatting-related checks (lightweight heuristics)
  const lines = content.split(/\r?\n/)

  // Build a set of line numbers that are inside fenced code blocks (for markdown files)
  const linesInFencedCodeBlock = new Set<number>()
  if (fileExt === 'md' && needIndent) {
    let inFence = false
    for (let li = 0; li < lines.length; li++) {
      if (/^(?:`{3,}|~{3,})/.test(lines[li].trim())) {
        inFence = !inFence
        continue
      }
      if (inFence)
        linesInFencedCodeBlock.add(li + 1)
    }
  }

  // Line numbers inside multi-line template literals (shared with --fix gates)
  const linesInTemplate = content.includes('`') ? templateLiteralLines(content) : new Set<number>()
  const hasCommentLines = commentLines.size > 0
  const hasTemplateLines = linesInTemplate.size > 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineNo = i + 1

    // Skip lines that are entirely comments
    if (hasCommentLines && commentLines.has(lineNo)) {
      continue
    }

    const inTemplate = hasTemplateLines && linesInTemplate.has(lineNo)

    // Skip quote detection for JSON/lock files and lines inside multi-line template literals
    if (needQuotes && !quotesReported && !inTemplate && line.includes(badQuote)) {
      // Strip comments and regex literals to avoid false positives
      const strippedLine = stripComments(stripRegexLiterals(line))
      const indices = detectQuoteIssues(strippedLine, preferredQuotes)
      if (indices.length > 0) {
        if (!isSuppressed('quotes', lineNo, suppress)) {
          issues.push({ filePath, line: lineNo, column: (indices[0] || 0) + 1, ruleId: 'quotes', message: 'Inconsistent quote style', severity: quotesSeverity!, help: `Use ${preferredQuotes} quotes consistently throughout your code. You can change the preferred quote style in your config with format.quotes: '${preferredQuotes === 'single' ? 'double' : 'single'}'` })
          quotesReported = true
        }
      }
    }
    // indentation check: pass leading whitespace and line content for context.
    // File-type and opt-out gating lives in indentRuleSeverity (shared with the
    // --fix path); fenced code blocks in markdown are content, not style.
    if (needIndent && !inTemplate) {
      let wsEnd = 0
      while (wsEnd < line.length && (line.charCodeAt(wsEnd) === 32 || line.charCodeAt(wsEnd) === 9))
        wsEnd++
      if (wsEnd > 0 && !linesInFencedCodeBlock.has(lineNo) && hasIndentIssue(line.slice(0, wsEnd), cfg.format.indent, cfg.format.indentStyle, line)) {
        if (!isSuppressed('indent', lineNo, suppress))
          issues.push({ filePath, line: lineNo, column: 1, ruleId: 'indent', message: 'Incorrect indentation detected', severity: indentSeverity!, help: `Use ${cfg.format.indentStyle === 'spaces' ? `${cfg.format.indent} spaces` : 'tabs'} for indentation. Configure with format.indent and format.indentStyle in your config` })
      }
    }

    if (inTemplate)
      continue

    // built-in lint rules (skip for non-code files like markdown, yaml, json).
    // Lines inside template literals are string content, not statements —
    // reporting one would invite the fixer to change the string's value.
    if (needDebugger && line.includes('debugger') && debuggerStmt.test(line)) {
      if (!isSuppressed('no-debugger', lineNo, suppress))
        issues.push({ filePath, line: lineNo, column: 1, ruleId: 'no-debugger', message: 'Unexpected debugger statement', severity: wantDebugger!, help: 'Remove debugger statements before committing code. Use breakpoints in your IDE instead, or run with --fix to auto-remove' })
    }
    // Skip console detection for lines inside multi-line template literals
    if (needConsole && line.includes('console.log') && consoleCall.test(line)) {
      // Skip if console appears in a comment
      const commentIdx = line.indexOf('//')
      const consoleIdx = line.indexOf('console.')
      if (commentIdx !== -1 && consoleIdx > commentIdx) {
        // console is inside a comment, skip it
      }
      else {
        // Check if console is inside a string literal
        let inString: 'single' | 'double' | 'template' | null = null
        for (let k = 0; k < line.length; k++) {
          const ch = line[k]
          if (!inString) {
            if (ch === '"') {
              inString = 'double'
            }
            else if (ch === '\'') {
              inString = 'single'
            }
            else if (ch === '`') {
              inString = 'template'
            }
            else if (line.slice(k).startsWith('console.')) {
              // Found console outside of string, this is a real console call
              const col = k + 1
              if (!isSuppressed('no-console', lineNo, suppress))
                issues.push({ filePath, line: lineNo, column: col, ruleId: 'no-console', message: 'Unexpected console call', severity: wantConsole!, help: 'Remove console statements before committing. Use a proper logging library or disable this rule if console output is intentional' })
              break
            }
          }
          else {
            // Check for string end
            if ((inString === 'double' && ch === '"') || (inString === 'single' && ch === '\'') || (inString === 'template' && ch === '`')) {
              // Only an odd number of preceding backslashes escapes the quote
              // ("test\\" ends the string — the backslash itself is escaped)
              let backslashes = 0
              for (let p = k - 1; p >= 0 && line[p] === '\\'; p--)
                backslashes++
              if (backslashes % 2 === 0)
                inString = null
            }
            // If console.log is found inside a string, we just skip it (no action needed)
          }
        }
      }
    }

    // no-template-curly-in-string: flag ${...} inside normal strings (" or '), not in template literals
    // Skip this check for lines inside multi-line template literals (test content)
    if (needCurly && line.includes('\x24{')) {
      const ln = line
      let inStr: 'single' | 'double' | 'template' | null = null
      let inRegex = false
      let inRegexClass = false
      let lastSig = ''
      let prev = ''
      for (let k = 0; k < ln.length; k++) {
        const ch = ln[k]
        if (inRegex) {
          if (prev === '\\') {
            prev = ch
            continue
          }
          if (inRegexClass) {
            if (ch === ']')
              inRegexClass = false
          }
          else if (ch === '[') {
            inRegexClass = true
          }
          else if (ch === '/') {
            inRegex = false
            // consume flags
            while (k + 1 < ln.length && /[a-z]/i.test(ln[k + 1]))
              k++
            lastSig = '/'
          }
          prev = ch
          continue
        }
        if (!inStr) {
          if (ch === '"') {
            inStr = 'double'
            prev = ch
            continue
          }
          if (ch === '\'') {
            inStr = 'single'
            prev = ch
            continue
          }
          if (ch === '`') {
            inStr = 'template'
            prev = ch
            continue
          }
          if (ch === '/' && ln[k + 1] !== '/' && ln[k + 1] !== '*' && isRegexStart(lastSig, ln, k)) {
            inRegex = true
            inRegexClass = false
            prev = ch
            continue
          }
          if (ch !== ' ' && ch !== '\t')
            lastSig = ch
        }
        else {
          if ((inStr === 'double' && ch === '"') || (inStr === 'single' && ch === '\'') || (inStr === 'template' && ch === '`')) {
            if (prev !== '\\')
              inStr = null
          }
          else if (ch === '$' && ln[k + 1] === '{' && prev !== '\\' && inStr !== 'template') {
            if (!isSuppressed('no-template-curly-in-string', lineNo, suppress)) {
              issues.push({ filePath, line: lineNo, column: k + 1, ruleId: 'no-template-curly-in-string', message: 'Unexpected template string expression in normal string', severity: wantNoTemplateCurly!, help: 'Change the string quotes from \' or " to backticks (`) to use template literal interpolation, or escape the $ if you meant to use it literally' })
            }
            break
          }
        }
        prev = ch
      }
    }

    // no-cond-assign: forbid assignments inside condition parentheses
    // Skip this check for lines inside multi-line template literals (test content)
    if (needCondAssign && line.includes('=') && (line.includes('if') || line.includes('while') || line.includes('for'))) {
      // Strip comments, regex literals, and string literals to avoid false positives
      const strippedLine = stripComments(stripRegexLiterals(line))
      const conditionLine = strippedLine.replace(/'[^']*'|"[^"]*"/g, '""')
      // Check for assignment (single =) but exclude comparisons (==, ===) and arrow functions (=>)
      // Also strip string literals from condition before checking (e.g., ch === '=' should not trigger)
      const checkCond = (cond: string) => /[^=!<>]=(?![=>])/.test(cond)
      // Column should point at the condition's own paren, not the first (
      // on the line (e.g. `foo(); if (x = 1)` must not report inside foo()).
      const condParenColumn = (keyword: RegExp): number => {
        const km = line.match(keyword)
        if (km && km.index !== undefined)
          return km.index + km[0].length
        return Math.max(1, line.indexOf('(') + 1)
      }
      const m1 = conditionText(conditionLine, /\b(?:if|while)\s*\(/)
      if (m1) {
        const cond = topLevelOnly(m1)
        if (checkCond(cond)) {
          if (!isSuppressed('no-cond-assign', lineNo, suppress)) {
            issues.push({
              filePath,
              line: lineNo,
              column: condParenColumn(/\b(?:if|while)\s*\(/),
              ruleId: 'no-cond-assign',
              message: 'Unexpected assignment within a conditional expression',
              severity: wantNoCondAssign!,
              help: 'Use === or == for comparison instead of = (assignment). Wrap intentional assignments in extra parentheses.',
            })
          }
        }
      }
      const mFor = conditionText(conditionLine, /\bfor\s*\(/)
      if (mFor) {
        const parts = mFor.split(';')
        if (parts.length >= 2) {
          const cond = topLevelOnly(parts[1])
          if (checkCond(cond)) {
            if (!isSuppressed('no-cond-assign', lineNo, suppress)) {
              issues.push({
                filePath,
                line: lineNo,
                column: condParenColumn(/\bfor\s*\(/),
                ruleId: 'no-cond-assign',
                message: 'Unexpected assignment within a conditional expression',
                severity: wantNoCondAssign!,
                help: 'Use === or == for comparison instead of = (assignment). Wrap intentional assignments in extra parentheses.',
              })
            }
          }
        }
      }
    }
  }

  return issues
}

export function scanContent(filePath: string, content: string, cfg: PickierConfig): LintIssue[] {
  // Parse directives and comment lines ONCE
  const suppress = parseDisableDirectives(content)
  const commentLines = getCommentLines(content)

  // Use optimized version for base scanning
  const issues = scanContentOptimized(filePath, content, cfg, suppress, commentLines)

  // Synchronous plugin rule checks for callers that directly use scanContent
  // (mostly unit tests). CLI paths call scanContentOptimized + applyPlugins so
  // they can use async timeout handling without mutating shared config.
  try {
    const plan = getPluginPlan(cfg)
    const ctx: RuleContext = { filePath, config: cfg }
    for (const planned of plan.checkRules) {
      if (!shouldRunPlannedRule(planned, filePath, content))
        continue
      if (!planned.rule || typeof planned.rule.check !== 'function')
        continue
      const out = planned.rule.check(content, { ...ctx, options: planned.options })
      if (!Array.isArray(out))
        continue
      for (const i of out) {
        if (isSuppressed(i.ruleId as string, i.line, suppress))
          continue
        if (commentLines.has(i.line) && shouldSkipCommentOnlyPluginIssue(i.ruleId as string))
          continue
        const issueWithHelp = ensureHelpText(i, planned.fullRuleId)
        issues.push(planned.severity ? { ...issueWithHelp, severity: planned.severity } : issueWithHelp)
      }
    }
  }
  catch {
    // swallow plugin errors in scanContent to keep behavior simple for tests
  }

  return issues
}

/**
 * Lint one file the way a CLI run does: format-only, or scan + plugin rules,
 * then fixes when asked for. Shared by the main thread and the lint workers
 * (lint-worker.ts) so both produce the same issues for the same file.
 */
export async function lintFileForRun(file: string, cfg: PickierConfig, options: LintOptions): Promise<LintIssue[]> {
  beginFile()
  const src = readFileSync(file, 'utf8')

  // FAST PATH: format-only mode — just run formatCode() directly, skip scanning/plugins
  if (options._formatOnly) {
    const fixed = formatCode(src, cfg, file)
    if (fixed !== src) {
      if (options.diff) {
        const diffText = formatUnifiedDiff(relative(process.cwd(), file) || file, src, fixed)
        if (diffText)
          process.stdout.write(diffText)
      }
      if (!options.dryRun && !options.diff) {
        writeFileAtomic(file, fixed)
      }
      else {
        return [{
          filePath: file,
          line: 1,
          column: 1,
          ruleId: 'format',
          message: 'File is not formatted',
          severity: 'error',
          help: 'Run pickier format with --write to apply formatting.',
        }]
      }
    }
    return []
  }

  if (options._nativeRules)
    return lintRemainingRules(file, src, cfg, options._nativeRules)

  // OPTIMIZATION: Parse directives and comment lines ONCE upfront
  const suppress = parseDisableDirectives(src)
  const isCodeFileForComments = /\.(?:ts|js|tsx|jsx|mts|mjs|cts|cjs|stx|html|htm|vue|svelte)$/.test(file)
  const commentLines = isCodeFileForComments ? getCommentLines(src, file) : new Set<number>()

  const scanStart = activeRuleTimings ? performance.now() : 0
  let issues = scanContentOptimized(file, src, cfg, suppress, commentLines)
  if (activeRuleTimings)
    recordRuleTiming('builtin/scan', performance.now() - scanStart)

  // Run plugin rules (async with timeouts) and merge
  try {
    const pluginIssues = await applyPlugins(file, src, cfg)
    for (const i of pluginIssues) {
      if (isSuppressed(i.ruleId as string, i.line, suppress))
        continue
      if (commentLines.has(i.line) && shouldSkipCommentOnlyPluginIssue(i.ruleId as string))
        continue
      issues.push({
        filePath: i.filePath,
        line: i.line,
        column: i.column,
        ruleId: i.ruleId,
        message: i.message,
        severity: i.severity,
        ...(i.help && { help: i.help }),
      })
    }
  }
  catch {
    // Already surfaced via applyPlugins error path; keep going
  }

  // Dedup issues by (filePath, line, column, ruleId) to handle aliased rules pointing to the same implementation
  {
    const seen = new Set<string>()
    issues = issues.filter((i) => {
      const key = `${i.line}:${i.column}:${i.ruleId}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }

  if (options.fix) {
    const fixed = fixText(src, cfg, file, { dryRun: Boolean(options.dryRun || options.diff) })

    // If content changed, re-scan the fixed version (both built-ins and plugins)
    if (fixed !== src) {
      const newSuppress = parseDisableDirectives(fixed)
      const newCommentLines = isCodeFileForComments ? getCommentLines(fixed, file) : new Set<number>()
      issues = scanContentOptimized(file, fixed, cfg, newSuppress, newCommentLines)
      try {
        const pluginIssues = await applyPlugins(file, fixed, cfg)
        for (const i of pluginIssues) {
          if (isSuppressed(i.ruleId as string, i.line, newSuppress))
            continue
          if (newCommentLines.has(i.line) && shouldSkipCommentOnlyPluginIssue(i.ruleId as string))
            continue
          issues.push({
            filePath: i.filePath,
            line: i.line,
            column: i.column,
            ruleId: i.ruleId,
            message: i.message,
            severity: i.severity,
            ...(i.help && { help: i.help }),
          })
        }
      }
      catch {}
      const seen = new Set<string>()
      issues = issues.filter((i) => {
        const key = `${i.line}:${i.column}:${i.ruleId}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })

      if (options.reportUnusedDisableDirectives)
        issues.push(...collectUnusedDisableDirectives(file, newSuppress))

      if (options.diff) {
        const diffText = formatUnifiedDiff(relative(process.cwd(), file) || file, src, fixed)
        if (diffText)
          process.stdout.write(diffText)
      }

      // Write file only if not dry-run / diff
      if (!options.dryRun && !options.diff) {
        writeFileAtomic(file, fixed)
      }

      if (options.dryRun && (options.verbose !== undefined ? options.verbose : cfg.verbose)) {
        getLogger().debug(colors.gray(`dry-run: would apply fixes in ${relative(process.cwd(), file)}`))
      }
      trace('scan done', relative(process.cwd(), file), issues.length)
      return issues
    }
  }

  if (options.reportUnusedDisableDirectives)
    issues.push(...collectUnusedDisableDirectives(file, suppress))

  trace('scan done', relative(process.cwd(), file), issues.length)
  return issues
}

let remainderSkip: { ids: string[], set: ReadonlySet<string> } | null = null

/**
 * The plugin rules of a run that the native engine did not run, on a file it
 * linted: the issues lintFileForRun would add for them, before dedupe, each
 * with its rule's plan position for mergeIssues (native.ts).
 */
async function lintRemainingRules(file: string, src: string, cfg: PickierConfig, nativeRules: string[]): Promise<LintIssue[]> {
  if (remainderSkip?.ids !== nativeRules)
    remainderSkip = { ids: nativeRules, set: new Set(nativeRules) }
  const found = await applyPlugins(file, src, cfg, remainderSkip.set)
  if (found.length === 0)
    return found
  const suppress = parseDisableDirectives(src)
  const commentLines = getCommentLines(src)
  const issues: LintIssue[] = []
  for (const i of found) {
    if (isSuppressed(i.ruleId as string, i.line, suppress))
      continue
    if (commentLines.has(i.line) && shouldSkipCommentOnlyPluginIssue(i.ruleId as string))
      continue
    issues.push({
      filePath: i.filePath,
      line: i.line,
      column: i.column,
      ruleId: i.ruleId,
      message: i.message,
      severity: i.severity,
      ...(i.help && { help: i.help }),
      pos: i.pos,
    } as LintIssue)
  }
  return issues
}

export async function runLintResult(globs: string[], options: LintOptions): Promise<LintRunResult> {
  // Diagnostics and traces interleave with progress, so load the logger before
  // the first one rather than letting them queue.
  if (ENV.DIAGNOSTICS || ENV.TRACE)
    await getLogger().ready()
  try {
    return await lintFiles(globs, options)
  }
  finally {
    // The CLI exits as soon as this returns; write what is still queued first.
    await flushLogs()
  }
}

export async function runLint(globs: string[], options: LintOptions): Promise<number> {
  const result = await runLintResult(globs, options)
  return result.exitCode
}

async function lintFiles(globs: string[], options: LintOptions): Promise<LintRunResult> {
  trace('runLint:start', { globs, options })
  const enableDiagnostics = ENV.DIAGNOSTICS
  const enableTiming = Boolean(options.timing || process.env.PICKIER_TIMING === '1')
  const prevTimings = activeRuleTimings
  if (enableTiming)
    activeRuleTimings = new Map<string, RuleTimingEntry>()
  if (enableDiagnostics)
    getLogger().info('[pickier:diagnostics] Starting lint process...')
  try {
    if (enableDiagnostics)
      getLogger().info('[pickier:diagnostics] Loading config...')
    const cfg = applyRuleOverrides(await loadConfigFromPath(options.config), options.ruleOverrides)
    trace('config:loaded', { reporter: cfg.lint.reporter, ext: cfg.lint.extensions.join(',') })

    const { files, coverage, entriesCount } = await discoverAndFilterLintTargets(globs, cfg, options, undefined, enableDiagnostics)

    trace('globbed entries', entriesCount)
    if (enableDiagnostics)
      getLogger().info(`[pickier:diagnostics] File discovery complete: ${entriesCount} files found`)

    // Safety check: warn if file count is suspiciously high
    if (entriesCount > 10000) {
      getLogger().warn(`[pickier:warn] Found ${entriesCount} files. This seems unusually high and may cause memory issues.`)
      getLogger().warn(`[pickier:warn] Consider checking your ignore patterns or being more specific with your glob pattern.`)
      getLogger().warn(`[pickier:warn] Common culprits: node_modules, build directories, cache folders, or vendor dependencies.`)
      if (entriesCount > 100000) {
        getLogger().error(`[pickier:error] File count exceeds 100,000 (${entriesCount}). This will likely cause out-of-memory errors.`)
        getLogger().error(`[pickier:error] Aborting to prevent crash. Please refine your glob pattern or ignore patterns.`)
        return { exitCode: 1, errors: 0, warnings: 0, issues: [], coverage }
      }
    }

    trace('filter:cli', {
      total: coverage.discovered,
      included: coverage.scanned,
      node_modules: coverage.ignoredNodeModules,
      ignored: coverage.ignored,
      wrongExt: coverage.wrongExtension,
    })
    trace('filtered files', files.length)
    if (enableDiagnostics) {
      getLogger().info(`[pickier:diagnostics] Filtering complete:`)
      getLogger().info(`[pickier:diagnostics]   Total files found: ${coverage.discovered}`)
      getLogger().info(`[pickier:diagnostics]   Files to lint: ${coverage.scanned}`)
      getLogger().info(`[pickier:diagnostics]   Excluded (node_modules): ${coverage.ignoredNodeModules}`)
      getLogger().info(`[pickier:diagnostics]   Excluded (ignored): ${coverage.ignored}`)
      getLogger().info(`[pickier:diagnostics]   Excluded (wrong extension): ${coverage.wrongExtension}`)
    }

    // Safety check after filtering
    if (files.length > 5000) {
      getLogger().warn(`[pickier:warn] After filtering, ${files.length} files will be linted. This may take a while and use significant memory.`)
      if (files.length > 50000) {
        getLogger().error(`[pickier:error] ${files.length} files to lint exceeds safe limit (50,000). This will likely cause out-of-memory errors.`)
        getLogger().error(`[pickier:error] Aborting to prevent crash. Please be more specific with your glob pattern.`)
        getLogger().error(`[pickier:error] Example: Instead of '../stx', try '../stx/src' or '../stx/packages/core'`)
        return { exitCode: 1, errors: 0, warnings: 0, issues: [], coverage }
      }
    }

    // OPTIMIZATION: Parallel file processing with a bounded worker queue.
    const concurrency = ENV.CONCURRENCY
    if (enableDiagnostics)
      getLogger().info(`[pickier:diagnostics] Starting to process ${files.length} files with concurrency ${concurrency}...`)

    let processedCount = 0
    const processFile = async (file: string): Promise<LintIssue[]> => {
      if (enableDiagnostics) {
        processedCount++
        if (processedCount === 1 || processedCount % 10 === 0 || processedCount === files.length)
          getLogger().info(`[pickier:diagnostics] Processing file ${processedCount}/${files.length}: ${relative(process.cwd(), file)}`)
      }
      return lintFileForRun(file, cfg, options)
    }

    // Many files: spread them over worker threads. Diagnostics and traces
    // narrate the run in order, so those runs stay on this thread.
    const lintOnTypeScript = async (list: string[], opts: LintOptions = options): Promise<LintIssue[][]> => {
      if (list.length === 0)
        return []
      const lintHere = opts === options ? processFile : (file: string) => lintFileForRun(file, cfg, opts)
      const workerCount = enableDiagnostics || enableTiming || options.diff || ENV.TRACE ? 0 : workerThreadsFor(list.length, Boolean(opts._formatOnly))
      return workerCount > 1
        ? lintInWorkers(list, opts, workerCount, lintHere)
        : processWithConcurrency(list, concurrency, lintHere)
    }

    // TS/JS files go to the native engine (native.ts), which reports what this
    // linter would for the built-in checks and the rules it has ports of.
    // Rules it has no port of run here on the same files meanwhile, and the
    // two are merged. Files it declines, and everything else, are linted here.
    const native = enableDiagnostics || enableTiming || ENV.TRACE ? null : nativePlan(cfg, options)
    const lintAll = async (list: string[]): Promise<LintIssue[][]> => {
      const results = new Array<LintIssue[] | undefined>(list.length)
      if (native) {
        const nativeIndexes: number[] = []
        const nonNativeIndexes: number[] = []
        const migrationRuleCfg = cfg.pluginRules?.['pickier/no-handrolled-migrations'] ?? cfg.pluginRules?.['no-handrolled-migrations']
        const customMigrationDirs = Array.isArray(migrationRuleCfg)
          ? (migrationRuleCfg[1] as { migrationsDirs?: string[] } | undefined)?.migrationsDirs
          : undefined
        const inlineRouteRuleCfg = cfg.pluginRules?.['pickier/no-inline-route-handlers'] ?? cfg.pluginRules?.['no-inline-route-handlers']
        const customRoutesDirs = Array.isArray(inlineRouteRuleCfg)
          ? (inlineRouteRuleCfg[1] as { routesDirs?: string[] } | undefined)?.routesDirs
          : undefined
        const routeHygieneRuleCfg = cfg.pluginRules?.['pickier/stacks-route-hygiene'] ?? cfg.pluginRules?.['stacks-route-hygiene']
        const customHygieneRoutesDirs = Array.isArray(routeHygieneRuleCfg)
          ? (routeHygieneRuleCfg[1] as { routesDirs?: string[] } | undefined)?.routesDirs
          : undefined
        const customHygieneActionsDirs = Array.isArray(routeHygieneRuleCfg)
          ? (routeHygieneRuleCfg[1] as { actionsDirs?: string[] } | undefined)?.actionsDirs
          : undefined
        for (let i = 0; i < list.length; i++) {
          const filePath = list[i]!
          if (
            isNativeFile(filePath)
            && !isMigrationFilePath(filePath, customMigrationDirs)
            && !isRouteFilePath(filePath, customRoutesDirs)
            && !isStacksRouteOrActionFile(filePath, customHygieneRoutesDirs, customHygieneActionsDirs)
          ) {
            nativeIndexes.push(i)
          }
          else {
            nonNativeIndexes.push(i)
          }
        }
        const nativeFiles = nativeIndexes.map(i => list[i]!)
        const nonNativeFiles = nonNativeIndexes.map(i => list[i]!)
        const collectNativeSyntaxAsync = async (): Promise<LintIssue[][]> => {
          if (!resolveRuleSeverity(cfg, 'syntax-error', ['syntaxError'], 'error'))
            return nativeFiles.map(() => [])
          return nativeFiles.map((f) => {
            try {
              return checkJsTsSyntax(f, readFileSync(f, 'utf8'), cfg)
            }
            catch {
              return []
            }
          })
        }
        const withSyntax = (syntax: LintIssue[], base: LintIssue[]): LintIssue[] =>
          syntax.length > 0 ? [...syntax, ...base] : base
        const hybridNativeThreads = Math.max(1, Math.floor(availableParallelism() / 2))
        if (nativeFiles.length > 0 && native.hybrid) {
          const [out, remaining, nonNativeOut, nativeSyntax] = await Promise.all([
            lintNativeAsync(nativeFiles, native.request, native.binary, native.positions, hybridNativeThreads),
            lintOnTypeScript(nativeFiles, { ...options, _nativeRules: native.nativeRules }),
            nonNativeFiles.length > 0 ? lintOnTypeScript(nonNativeFiles) : Promise.resolve<LintIssue[][]>([]),
            collectNativeSyntaxAsync(),
          ])
          if (out) {
            nativeIndexes.forEach((fileIndex, k) => {
              if (out[k])
                results[fileIndex] = withSyntax(nativeSyntax[k]!, mergeIssues(out[k]!, remaining[k]!))
            })
          }
          nonNativeIndexes.forEach((fileIndex, k) => {
            results[fileIndex] = nonNativeOut[k]!
          })
          trace('native', { files: nativeFiles.length, linted: out ? out.filter(Boolean).length : 0, hybrid: true })
        }
        else if (nativeFiles.length > 0 && nonNativeFiles.length > 0) {
          // Overlap Zig native linting on TS/JS files with TS linting on non-TS files and syntax checks
          const [out, nonNativeOut, nativeSyntax] = await Promise.all([
            lintNativeAsync(nativeFiles, native.request, native.binary, undefined, hybridNativeThreads),
            lintOnTypeScript(nonNativeFiles),
            collectNativeSyntaxAsync(),
          ])
          if (out) {
            nativeIndexes.forEach((fileIndex, k) => {
              if (out[k])
                results[fileIndex] = withSyntax(nativeSyntax[k]!, out[k]!)
            })
          }
          nonNativeIndexes.forEach((fileIndex, k) => {
            results[fileIndex] = nonNativeOut[k]!
          })
          trace('native', { files: nativeFiles.length, linted: out ? out.filter(Boolean).length : 0, overlapped: nonNativeFiles.length })
        }
        else if (nativeFiles.length > 0) {
          const [out, nativeSyntax] = await Promise.all([
            lintNativeAsync(nativeFiles, native.request, native.binary),
            collectNativeSyntaxAsync(),
          ])
          if (out) {
            nativeIndexes.forEach((fileIndex, k) => {
              if (out[k])
                results[fileIndex] = withSyntax(nativeSyntax[k]!, out[k]!)
            })
          }
          trace('native', { files: nativeFiles.length, linted: out ? out.filter(Boolean).length : 0 })
        }
      }
      const rest = list.flatMap((_, i) => results[i] === undefined ? [i] : [])
      const linted = await lintOnTypeScript(rest.map(i => list[i]!))
      rest.forEach((fileIndex, k) => {
        results[fileIndex] = linted[k]!
      })
      return results as LintIssue[][]
    }

    let issueArrays: LintIssue[][]
    if (cacheApplies(cfg, options)) {
      // Fast-path unchanged files via stat (mtimeMs + size + ctimeMs + ino) without reading file contents.
      // When stat differs (e.g. fresh CI checkout), fall back to reading + content hash, storing only
      // the compact hash (never retaining full file contents in RAM across all misses).
      const cache = openLintCache(cfg, options)
      issueArrays = new Array<LintIssue[]>(files.length)
      const misses: number[] = []
      const missHashes: Array<string | null> = []
      const missStats: Array<{ mtimeMs: number, size: number, ctimeMs?: number, ino?: number } | undefined> = []
      for (let i = 0; i < files.length; i++) {
        const f = files[i]!
        let statStamp: { mtimeMs: number, size: number, ctimeMs?: number, ino?: number } | undefined
        try {
          const st = statSync(f)
          statStamp = { mtimeMs: st.mtimeMs, size: st.size, ctimeMs: st.ctimeMs, ino: st.ino }
          const statHit = cache.getByStat(f, st.mtimeMs, st.size, st.ctimeMs, st.ino)
          if (statHit !== undefined) {
            issueArrays[i] = statHit
            continue
          }
        }
        catch {
          // File unreadable or gone; fall through to read attempt
        }
        let content: string | null = null
        try {
          content = readFileSync(f, 'utf8')
        }
        catch {
          content = null
        }
        const hit = content === null ? undefined : cache.get(f, content, statStamp)
        if (hit !== undefined) {
          issueArrays[i] = hit
        }
        else {
          misses.push(i)
          missHashes.push(content === null ? null : hashContent(content))
          missStats.push(statStamp)
        }
      }
      const linted = misses.length > 0 ? await lintAll(misses.map(i => files[i]!)) : []
      misses.forEach((fileIndex, k) => {
        issueArrays[fileIndex] = linted[k]!
        if (missHashes[k] !== null)
          cache.setWithHash(files[fileIndex]!, missHashes[k]!, linted[k]!, missStats[k])
      })
      cache.save()
      trace('cache', { hits: files.length - misses.length, misses: misses.length })
    }
    else {
      issueArrays = await lintAll(files)
    }
    const rawIssues = issueArrays.flat()
    const allIssues = options.quiet ? rawIssues.filter(i => i.severity === 'error') : rawIssues
    if (enableDiagnostics)
      getLogger().info(`[pickier:diagnostics] Processing complete! Found ${allIssues.length} issues total`)

    let errors = 0
    let warnings = 0
    for (const i of allIssues) {
      if (i.severity === 'error')
        errors++
      else if (i.severity === 'warning')
        warnings++
    }
    trace('issues:summary', { errors, warnings })
    if (enableDiagnostics)
      getLogger().info(`[pickier:diagnostics] Errors: ${errors}, Warnings: ${warnings}`)

    const reporter = options.reporter || cfg.lint.reporter
    const isMachineReporter = reporter === 'json' || reporter === 'sarif'
    // Determine verbose mode with proper precedence: CLI option > config > default
    const isVerbose = options.verbose !== undefined ? options.verbose : cfg.verbose

    let reportText = ''
    if (reporter === 'json') {
      const { scannedFiles: _scannedFiles, ...jsonCoverage } = coverage
      reportText = JSON.stringify({ errors, warnings, issues: allIssues, coverage: jsonCoverage }, null, 2)
    }
    else if (reporter === 'sarif') {
      reportText = formatSarif(allIssues)
    }
    else if (reporter === 'github') {
      if (allIssues.length > 0)
        reportText = formatGitHub(allIssues)
    }
    else if (reporter === 'summary') {
      if (allIssues.length > 0)
        reportText = formatSummary(allIssues)
    }
    else if (reporter === 'compact') {
      if (allIssues.length > 0)
        reportText = allIssues.map(i => `${relative(process.cwd(), i.filePath)}:${i.line}:${i.column} ${i.severity} ${i.ruleId} ${i.message}`).join('\n')
    }
    else if (allIssues.length > 0) {
      reportText = isVerbose ? formatVerbose(allIssues) : formatStylish(allIssues)
    }

    if (options.outputFile) {
      const outPath = isAbsolute(options.outputFile) ? options.outputFile : resolve(process.cwd(), options.outputFile)
      mkdirSync(dirname(outPath), { recursive: true })
      const plain = isMachineReporter ? reportText : stripAnsi(reportText)
      writeFileAtomic(outPath, plain.length > 0 ? `${plain}\n` : '')
    }
    else if (reportText.length > 0) {
      // eslint-disable-next-line no-console
      console.log(reportText)
    }

    // Print summary (similar to ESLint)
    if (allIssues.length > 0 && !isMachineReporter && reporter !== 'github') {
      const total = errors + warnings
      const problemsText = total === 1 ? 'problem' : 'problems'
      const errorsText = errors === 1 ? 'error' : 'errors'
      const warningsText = warnings === 1 ? 'warning' : 'warnings'

      // Count fixable issues from the cached plugin plan (skip loading plugins for format-only runs).
      //
      // Not after `--fix`: the fixers have already run, so whatever is still
      // reported is precisely what `--fix` could NOT fix. Telling the reader
      // to run `--fix` on it sent them in a circle.
      let fixableErrors = 0
      let fixableWarnings = 0
      if (!options._formatOnly && !options.fix) {
        const pluginPlan = getPluginPlan(cfg)
        for (const issue of allIssues) {
          const ruleId = issue.ruleId as string
          const isFixable = pluginPlan.fixableRuleIds.has(ruleId)
            || pluginPlan.fixableBareRuleNames.has(ruleId)

          if (isFixable) {
            if (issue.severity === 'error')
              fixableErrors++
            else if (issue.severity === 'warning')
              fixableWarnings++
          }
        }
      }

      // eslint-disable-next-line no-console
      console.log()
      // eslint-disable-next-line no-console
      console.log(colors.red(`✖ ${total} ${problemsText} (${errors} ${errorsText}, ${warnings} ${warningsText})`))

      if (fixableErrors > 0 || fixableWarnings > 0) {
        const fixableErrorsText = fixableErrors === 1 ? 'error' : 'errors'
        const fixableWarningsText = fixableWarnings === 1 ? 'warning' : 'warnings'
        // eslint-disable-next-line no-console
        console.log(colors.gray(`  ${fixableErrors} ${fixableErrorsText} and ${fixableWarnings} ${fixableWarningsText} potentially fixable with the \`--fix\` option.`))
      }
    }

    // Don't print summary for machine-readable reporters (would invalidate JSON/SARIF output)
    if (!isMachineReporter && reporter !== 'github' && coverage.ignoredExplicitTargets.length > 0) {
      const ignoredList = coverage.ignoredExplicitTargets.map(target => relative(process.cwd(), target) || target).join(', ')
      // eslint-disable-next-line no-console
      console.log(colors.yellow(`Ignored explicit target(s) excluded by ignore rules: ${ignoredList} (pass --no-ignore to lint them).`))
    }
    if (isVerbose && !isMachineReporter && reporter !== 'github') {
      // eslint-disable-next-line no-console
      console.log(colors.gray(`Scanned ${files.length} files, found ${errors} errors and ${warnings} warnings.`))
    }
    if (enableTiming && activeRuleTimings && activeRuleTimings.size > 0) {
      const table = formatRuleTimings(activeRuleTimings)
      if (isMachineReporter) {
        process.stderr.write(`\n${table}\n`)
      }
      else {
        // eslint-disable-next-line no-console
        console.log(`\n${table}`)
      }
    }

    const exitCode = computeLintExitCode(errors, warnings, options, cfg)
    trace('runLint:end', exitCode)
    return { exitCode, errors, warnings, issues: allIssues, coverage }
  }
  catch (e: any) {
    getLogger().error('[pickier:error] runLint failed:', e?.message || e)
    trace('runLint:exception', e)
    return { exitCode: 1, errors: 0, warnings: 0, issues: [], coverage: emptyCoverage() }
  }
  finally {
    activeRuleTimings = prevTimings
  }
}
