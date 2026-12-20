import type { LazyLogger } from './logger'
import type { FormatOptions, LintIssue, PickierConfig, PickierPlugin } from './types'
import { readFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import pkg from '../package.json'
import { formatCode } from './format'
import { createLazyLogger } from './logger'
import { getLazyPlugins } from './plugins/lazy'
import { colors, createIgnoreMatcher, ENV, expandPatterns, getRuleSetting, glob, isRuleOff, loadConfigFromPath, loadIgnoreFilePatterns, MAX_FIXER_PASSES, UNIVERSAL_IGNORES, withAlwaysIgnores, writeFileAtomic } from './utils'

// Loads @stacksjs/clarity on first use; see logger.ts
const _logger = createLazyLogger('pickier')
function getLogger(): LazyLogger {
  return _logger
}

function trace(...args: any[]) {
  if (ENV.TRACE)
    getLogger().debug('[pickier:trace]', args)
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
    getLogger().error(`[pickier:error] ${label} failed:`, (e as any)?.message || e)
    trace('withTimeout error:', label, e)
    throw e
  }
  finally {
    clearTimeout(to)
  }
}

export function applyPluginFixes(filePath: string, content: string, cfg: PickierConfig, fixOpts?: { dryRun?: boolean }): string {
  const pluginDefs: Array<PickierPlugin> = getLazyPlugins()

  // Fixers here run unless explicitly switched off, but the opt-out itself has
  // to be found wherever the user wrote it — `rules` or `pluginRules`, under
  // the qualified id or the bare rule name.
  const isRuleEnabled = (pluginName: string, ruleName: string) =>
    !isRuleOff(cfg, `${pluginName}/${ruleName}`) && !isRuleOff(cfg, ruleName)

  let current = content
  let changed = true
  let passes = 0

  while (changed && passes < MAX_FIXER_PASSES) {
    changed = false
    passes++
    for (const plugin of pluginDefs) {
      for (const ruleName in plugin.rules) {
        if (!isRuleEnabled(plugin.name, ruleName))
          continue
        const rule = plugin.rules[ruleName]!
        if (!rule.fix)
          continue
        const setting = getRuleSetting(cfg.pluginRules || {}, `${plugin.name}/${ruleName}`)
        try {
          const fixed = rule.fix(current, { filePath, config: cfg, options: setting.options, dryRun: fixOpts?.dryRun })
          if (fixed !== current) {
            current = fixed
            changed = true
          }
        }
        catch (err) {
          trace('applyPluginFixes error:', `${plugin.name}/${ruleName}`, err)
        }
      }
    }
    trace('format pass', relative(process.cwd(), filePath), changed ? 'changed' : 'unchanged')
  }

  return current
}

export function applyFixes(filePath: string, content: string, cfg: PickierConfig): string {
  let current = content
  // 1) quick built-in fix: strip debugger statements if rule enabled
  const lines = current.split(/\r?\n/)
  const kept: string[] = []
  const debuggerStmt = /^\s*debugger\b/
  for (const line of lines) {
    if (!isRuleOff(cfg, 'no-debugger') && !isRuleOff(cfg, 'noDebugger') && debuggerStmt.test(line))
      continue
    kept.push(line)
  }
  current = kept.join('\n')

  // 2) apply plugin rule fixers iteratively
  current = applyPluginFixes(filePath, current, cfg)

  // 3) apply global formatter as a canonical fixer (until all formatters are migrated to rules)
  current = formatCode(current, cfg, filePath)

  return current
}

export function formatVerbose(issues: LintIssue[]): string {
  if (issues.length === 0)
    return ''

  // Group issues by file
  const byFile = new Map<string, LintIssue[]>()
  for (const issue of issues) {
    const list = byFile.get(issue.filePath) || []
    list.push(issue)
    byFile.set(issue.filePath, list)
  }

  let out = ''
  for (const [filePath, fileIssues] of byFile) {
    // Print filename header
    out += `\n${colors.bold(colors.underline(filePath))}\n`

    // Read the file to get source code for snippets
    let fileContent: string
    try {
      fileContent = readFileSync(filePath, 'utf8')
    }
    catch {
      // If we can't read the file, fall back to basic formatting without snippets
      for (const issue of fileIssues) {
        const sev = issue.severity === 'error' ? colors.red('error') : colors.yellow('warn ')
        out += `  ${issue.line}:${issue.column}  ${sev}  ${issue.message}  ${colors.blue(issue.ruleId)}\n`
      }
      continue
    }

    const lines = fileContent.split(/\r?\n/)

    for (const issue of fileIssues) {
      const icon = issue.severity === 'error' ? colors.red('!') : colors.yellow('!')
      const ruleText = colors.blue(issue.ruleId)

      // Header: "  ! rule-id: message"
      out += `\n  ${icon} ${ruleText}: ${issue.message}\n`

      // Show context: 2 lines before and after the error line
      const contextBefore = 2
      const contextAfter = 2
      const startLine = Math.max(1, issue.line - contextBefore)
      const endLine = Math.min(lines.length, issue.line + contextAfter)

      // Calculate padding for line numbers
      const maxLineNum = endLine
      const lineNumWidth = String(maxLineNum).length

      // Location indicator: "    ,-[:line:col]"
      out += `  ${colors.gray('  ,-')}${colors.gray(`[:${issue.line}:${issue.column}]`)}\n`

      // Show code snippet with line numbers
      for (let i = startLine; i <= endLine; i++) {
        const lineNum = String(i).padStart(lineNumWidth)
        const lineContent = lines[i - 1] || ''

        if (i === issue.line) {
          // Highlight the error line
          out += ` ${colors.gray(lineNum)} ${colors.gray('|')} ${colors.red(',->     ')}${lineContent}\n`
        }
        else {
          // Regular context line
          out += ` ${colors.gray(lineNum)} ${colors.gray('|       ')}${lineContent}\n`
        }
      }

      // End marker
      out += `  ${colors.gray('  `----')}\n`

      // Help text if available
      if (issue.help) {
        out += `  ${colors.blue('help')}: ${issue.help}\n`
      }
    }
  }

  return out
}

export function formatStylish(issues: LintIssue[]): string {
  if (issues.length === 0)
    return ''

  // Group issues by file
  const byFile = new Map<string, LintIssue[]>()
  for (const issue of issues) {
    const list = byFile.get(issue.filePath) || []
    list.push(issue)
    byFile.set(issue.filePath, list)
  }

  // Built once: a run can report tens of thousands of issues
  const errorLabel = colors.red('error')
  const warnLabel = colors.yellow('warn ')
  const ruleLabels = new Map<string, string>()

  let out = ''
  for (const [filePath, fileIssues] of byFile) {
    // Use full absolute path and underline it (ESLint style)
    out += `\n${colors.bold(colors.underline(filePath))}\n`

    for (const issue of fileIssues) {
      const sev = issue.severity === 'error' ? errorLabel : warnLabel
      let ruleLabel = ruleLabels.get(issue.ruleId)
      if (ruleLabel === undefined) {
        ruleLabel = colors.blue(issue.ruleId)
        ruleLabels.set(issue.ruleId, ruleLabel)
      }

      // Format: "  line:col  severity  message  ruleId"
      // Pad line:col to align nicely (e.g., "  5:10")
      const lineCol = `${issue.line}:${issue.column}`
      const paddedLineCol = lineCol.padStart(6)

      // Align message and ruleId with proper spacing
      // Message on left, ruleId on right (like ESLint)
      const messageWidth = 60
      const paddedMessage = issue.message.padEnd(messageWidth)

      out += `${paddedLineCol}  ${sev}  ${paddedMessage}  ${ruleLabel}\n`
    }
  }
  return out
}

function escapeGitHubAnnotation(value: string): string {
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

function escapeGitHubProperty(value: string): string {
  return escapeGitHubAnnotation(value).replace(/:/g, '%3A').replace(/,/g, '%2C')
}

/**
 * Format lint issues as GitHub Actions workflow annotations (`::error` / `::warning`).
 */
export function formatGitHub(issues: LintIssue[]): string {
  if (issues.length === 0)
    return ''
  const cwd = process.cwd()
  return issues.map((issue) => {
    const level = issue.severity === 'error' ? 'error' : 'warning'
    const file = escapeGitHubProperty(relative(cwd, issue.filePath).replace(/\\/g, '/') || issue.filePath)
    const title = escapeGitHubProperty(issue.ruleId)
    const msg = escapeGitHubAnnotation(issue.message)
    return `::${level} file=${file},line=${issue.line},col=${issue.column},title=${title}::${msg}`
  }).join('\n')
}

/**
 * Format lint issues as SARIF 2.1.0 JSON for GitHub Code Scanning and IDE integrations.
 */
export function formatSarif(issues: LintIssue[], toolVersion: string = pkg.version): string {
  const cwd = process.cwd()
  const ruleIds = [...new Set(issues.map(i => i.ruleId))]
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'pickier',
            version: toolVersion,
            informationUri: 'https://github.com/pickier/pickier',
            rules: ruleIds.map(id => ({ id })),
          },
        },
        results: issues.map(issue => ({
          ruleId: issue.ruleId,
          level: issue.severity === 'error' ? 'error' : 'warning',
          message: { text: issue.message },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: (relative(cwd, issue.filePath) || issue.filePath).replace(/\\/g, '/'),
                },
                region: {
                  startLine: issue.line,
                  startColumn: issue.column,
                },
              },
            },
          ],
        })),
      },
    ],
  }
  return JSON.stringify(sarif, null, 2)
}

/**
 * Format a per-rule summary table sorted by frequency (highest count first).
 */
export function formatSummary(issues: LintIssue[]): string {
  if (issues.length === 0)
    return ''
  const counts = new Map<string, { errors: number, warnings: number }>()
  for (const issue of issues) {
    const entry = counts.get(issue.ruleId) ?? { errors: 0, warnings: 0 }
    if (issue.severity === 'error')
      entry.errors++
    else
      entry.warnings++
    counts.set(issue.ruleId, entry)
  }
  const rows = [...counts.entries()].sort((a, b) => {
    const totalDiff = (b[1].errors + b[1].warnings) - (a[1].errors + a[1].warnings)
    return totalDiff !== 0 ? totalDiff : a[0].localeCompare(b[0])
  })
  const ruleWidth = Math.max(4, ...rows.map(([id]) => id.length))
  const lines = [
    `${'Rule'.padEnd(ruleWidth)}  Errors  Warnings  Total`,
    `${'-'.repeat(ruleWidth)}  ------  --------  -----`,
  ]
  for (const [id, c] of rows) {
    const total = c.errors + c.warnings
    lines.push(`${id.padEnd(ruleWidth)}  ${String(c.errors).padStart(6)}  ${String(c.warnings).padStart(8)}  ${String(total).padStart(5)}`)
  }
  return lines.join('\n')
}

export async function runFormat(globs: string[], options: FormatOptions): Promise<number> {
  trace('runFormat:start', { globs, options })
  const cfg = await loadConfigFromPath(options.config)
  const raw = globs.length ? globs : ['.']
  const patterns = expandPatterns(raw)
  trace('patterns', patterns)
  const extSet = new Set((options.ext || cfg.format.extensions.join(',')).split(',').map((s: string) => {
    const t = s.trim()
    return t.startsWith('.') ? t : `.${t}`
  }))

  const timeoutMs = ENV.TIMEOUT_MS

  // Filter ignore patterns based on whether we're globbing inside or outside the project
  const cwd = resolve(process.cwd())
  const cwdPrefix = cwd.endsWith('/') ? cwd : `${cwd}/`
  const isGlobbingOutsideProject = patterns.some((p) => {
    const base = p.replace(/\/?\*\*(?:\/\*+)?$/, '')
    const absBase = isAbsolute(base) ? base : resolve(cwd, base)
    return absBase !== cwd && !absBase.startsWith(cwdPrefix)
  })

  const ignoreFilePatterns = options.noIgnore ? [] : loadIgnoreFilePatterns(options.ignorePath, cwd)
  const globIgnores = options.noIgnore
    ? withAlwaysIgnores([])
    : isGlobbingOutsideProject
      ? withAlwaysIgnores([...UNIVERSAL_IGNORES, ...ignoreFilePatterns])
      : withAlwaysIgnores([...cfg.ignores, ...ignoreFilePatterns])
  const ignoreMatcher = createIgnoreMatcher(globIgnores, cwd, ignoreFilePatterns)

  let entries: string[] = []
  const simpleDirPattern = patterns.length === 1 && /\*\*\/\*$/.test(patterns[0])
  if (simpleDirPattern) {
    const base = patterns[0].replace(/\/?\*\*\/\*$/, '')
    try {
      const { readdirSync, realpathSync, statSync } = await import('node:fs')
      const { join } = await import('node:path')
      const visited = new Set<string>()
      const stack: string[] = [base]
      while (stack.length) {
        const dir = stack.pop()!
        let realDir = dir
        try {
          realDir = realpathSync(dir)
        }
        catch {
          continue
        }
        if (visited.has(realDir))
          continue
        visited.add(realDir)
        let items: string[]
        try {
          items = readdirSync(dir)
        }
        catch {
          continue
        }
        for (const it of items) {
          const full = join(dir, it)
          if (ignoreMatcher(full))
            continue
          let st
          try {
            st = statSync(full)
          }
          catch {
            continue
          }
          if (st.isDirectory())
            stack.push(full)
          else if (st.isFile())
            entries.push(full)
        }
      }
    }
    catch {
      entries = await withTimeout(glob(patterns, {
        dot: false,
        ignore: globIgnores,
        onlyFiles: true,
        absolute: true,
      }), timeoutMs, 'glob')
    }
  }
  else {
    entries = await withTimeout(glob(patterns, {
      dot: false,
      ignore: globIgnores,
      onlyFiles: true,
      absolute: true,
    }), timeoutMs, 'glob')
  }

  trace('globbed entries', entries.length)

  const files = entries.filter((f) => {
    if (ignoreMatcher(f))
      return false
    const idx = f.lastIndexOf('.')
    if (idx < 0)
      return true // include files without extensions (edge-case test expects this)
    const ext = f.slice(idx)
    return extSet.has(ext)
  })
  trace('filtered files', files.length)

  let checked = 0
  const unformatted: string[] = []
  for (const file of files) {
    trace('format start', relative(process.cwd(), file))
    const src = readFileSync(file, 'utf8')
    const fmt = formatCode(src, cfg, file)
    const differs = fmt !== src
    if (options.write) {
      if (differs)
        writeFileAtomic(file, fmt)
    }
    // check mode (explicit `--check` or the default no-flag preview): record,
    // don't touch. `--write` also records what it rewrote for the summary.
    if (differs)
      unformatted.push(relative(process.cwd(), file))
    checked++
  }

  const changed = unformatted.length

  // Surface which files need formatting. Previously this was logged only at
  // `debug` level, so `--check` failed with a bare non-zero exit and no hint at
  // what was wrong. Mirror the linter's visible summary instead.
  if (changed > 0) {
    for (const file of unformatted)
      // eslint-disable-next-line no-console
      console.log(colors.gray(`  ${file}`))

    // eslint-disable-next-line no-console
    console.log(options.write
      ? colors.gray(`Formatted ${changed} of ${checked} file(s).`)
      : colors.yellow(`${changed} of ${checked} file(s) need formatting. Run with --write to fix.`))
  }
  else {
    const isVerbose = options.verbose !== undefined ? options.verbose : cfg.verbose
    if (isVerbose)
      // eslint-disable-next-line no-console
      console.log(colors.gray(`Checked ${checked} files, all formatted.`))
  }

  // In check mode, non-zero exit when changes are needed; otherwise 0
  return options.check && changed > 0 ? 1 : 0
}
