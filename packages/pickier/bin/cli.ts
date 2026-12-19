#!/usr/bin/env bun

// ---------------------------------------------------------------------------
// Fast-path argv parsing for format / auto commands
//
// For the common case of `pickier run . --mode format --write` (or auto mode),
// we parse process.argv directly and call runUnified via a dynamic import,
// bypassing the CLI framework entirely. This saves ~5ms on the hot path.
//
// Lint-only flags (--fix, --dry-run, --max-warnings)
// fall through to the full CLI framework below.
// ---------------------------------------------------------------------------

async function writeStdoutAndExit(output: string, code = 0): Promise<never> {
  if (output.length > 0) {
    if (typeof Bun !== 'undefined' && typeof Bun.write === 'function') {
      await Bun.write(Bun.stdout, output)
    }
    else {
      await new Promise<void>(resolve => process.stdout.write(output, () => resolve()))
    }
  }
  process.exit(code)
}

async function main() {
  const argv = process.argv.slice(2)

  // Normalise: strip a leading sub-command so both
  //   `pickier run . --mode format` and `pickier . --mode format` work.
  // `lint` and `format` are the documented shorthands for the two modes and
  // are stripped the same way. Only `run` was, so `pickier format src
  // --write` collected `format` as a path and left the mode at lint: it
  // linted the files instead of formatting them and wrote nothing. `lint`
  // was harmless only because the mode was already lint.
  const sub = argv[0] ?? ''
  const isRunSubcommand = sub === 'run'
  const startIdx = isRunSubcommand || sub === 'lint' || sub === 'format' ? 1 : 0

  // Fast-path mode default:
  //   - bare `pickier .` should lint (no auto-fix), matching the default
  //     command's behaviour in the full CLI below
  //   - `pickier run .` historically defaulted to 'auto' (which writes
  //     files when nothing else is specified), so preserve that
  let mode = isRunSubcommand ? 'auto' : sub === 'format' ? 'format' : 'lint'
  let check = false
  let write = false
  let fix = false
  let dryRun = false
  let diff = false
  let maxWarnings: number | undefined
  let format = false
  let verbose = false
  let config: string | undefined
  let ext: string | undefined
  let ignorePath: string | undefined
  let cache = false
  let cacheLocation: string | undefined
  let reporter: 'stylish' | 'json' | 'compact' | 'github' | 'sarif' | 'summary' | undefined
  let outputFile: string | undefined
  let noColor = false
  let noIgnore = false
  let quiet = false
  let stdin = false
  let stdinFilename: string | undefined
  let listRules = false
  let listPlugin: string | undefined
  let listEnabledOnly = false
  let listFixableOnly = false
  let printConfig = false
  let initConfig = false
  let force = false
  let timing = false
  let reportUnusedDisableDirectives = false
  let staged = false
  let changed = false
  let since: string | undefined
  const ruleSpecs: string[] = []
  const globs: string[] = []
  // Anything the framework below answers itself - the version, the help - is
  // not a run, and must not be taken for a path to lint
  const useFastPath = !argv.some(a => a === 'version' || a === 'help' || a === '--version' || a === '-v' || a === '--help' || a === '-h')

  const parseReporterValue = (value: string | undefined): 'stylish' | 'json' | 'compact' | 'github' | 'sarif' | 'summary' =>
    (value === 'json' || value === 'compact' || value === 'github' || value === 'sarif' || value === 'summary') ? value : 'stylish'

  const parseMaxWarnings = (raw: string | undefined): number => {
    if (raw === undefined || raw === '' || !Number.isFinite(Number(raw))) {
      process.stderr.write(`pickier: invalid --max-warnings value "${raw ?? ''}". Expected an integer.\n`)
      process.exit(2)
    }
    return Number(raw)
  }

  for (let i = startIdx; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--mode') {
      mode = argv[++i] || 'auto'
    }
    else if (a.startsWith('--mode=')) {
      mode = a.slice('--mode='.length) || 'auto'
    }
    else if (a === '--format') {
      format = true
      mode = 'format'
    }
    else if (a === '--check') {
      check = true
    }
    else if (a === '--diff') {
      diff = true
    }
    else if (a === '--write') {
      write = true
    }
    else if (a === '--fix') {
      fix = true
    }
    else if (a === '--dry-run') {
      dryRun = true
    }
    else if (a === '--fix-dry-run') {
      fix = true
      dryRun = true
    }
    else if (a === '--max-warnings') {
      maxWarnings = parseMaxWarnings(argv[++i])
    }
    else if (a.startsWith('--max-warnings=')) {
      maxWarnings = parseMaxWarnings(a.slice('--max-warnings='.length))
    }
    else if (a === '--config') {
      config = argv[++i]
    }
    else if (a.startsWith('--config=')) {
      config = a.slice('--config='.length)
    }
    else if (a === '--verbose') {
      verbose = true
    }
    else if (a === '--ext') {
      ext = argv[++i]
    }
    else if (a.startsWith('--ext=')) {
      ext = a.slice('--ext='.length)
    }
    else if (a === '--ignore-path') {
      ignorePath = argv[++i]
    }
    else if (a.startsWith('--ignore-path=')) {
      ignorePath = a.slice('--ignore-path='.length)
    }
    else if (a === '--no-ignore') {
      noIgnore = true
    }
    else if (a === '--cache') {
      cache = true
    }
    else if (a === '--cache-location') {
      cacheLocation = argv[++i]
    }
    else if (a.startsWith('--cache-location=')) {
      cacheLocation = a.slice('--cache-location='.length)
    }
    else if (a === '--reporter') {
      reporter = parseReporterValue(argv[++i])
    }
    else if (a.startsWith('--reporter=')) {
      reporter = parseReporterValue(a.slice('--reporter='.length))
    }
    else if (a === '--output-file' || a === '-o') {
      outputFile = argv[++i]
    }
    else if (a.startsWith('--output-file=')) {
      outputFile = a.slice('--output-file='.length)
    }
    else if (a === '--no-color') {
      noColor = true
    }
    else if (a === '--quiet') {
      quiet = true
    }
    else if (a === '--stdin') {
      stdin = true
    }
    else if (a === '--stdin-filename') {
      stdinFilename = argv[++i]
    }
    else if (a.startsWith('--stdin-filename=')) {
      stdinFilename = a.slice('--stdin-filename='.length)
    }
    else if (a === '--list-rules') {
      listRules = true
    }
    else if (a === '--plugin') {
      listPlugin = argv[++i]
    }
    else if (a.startsWith('--plugin=')) {
      listPlugin = a.slice('--plugin='.length)
    }
    else if (a === '--enabled') {
      listEnabledOnly = true
    }
    else if (a === '--fixable') {
      listFixableOnly = true
    }
    else if (a === '--print-config') {
      printConfig = true
    }
    else if (a === '--init') {
      initConfig = true
    }
    else if (a === '--force') {
      force = true
    }
    else if (a === '--timing') {
      timing = true
    }
    else if (a === '--report-unused-disable-directives') {
      reportUnusedDisableDirectives = true
    }
    else if (a === '--staged') {
      staged = true
    }
    else if (a === '--changed') {
      changed = true
    }
    else if (a === '--since') {
      since = argv[++i]
    }
    else if (a.startsWith('--since=')) {
      since = a.slice('--since='.length)
    }
    else if (a === '--rule') {
      const val = argv[++i]
      if (val) ruleSpecs.push(val)
    }
    else if (a.startsWith('--rule=')) {
      ruleSpecs.push(a.slice('--rule='.length))
    }
    else if (a.startsWith('--')) {
      // Unknown flag — skip
    }
    else {
      globs.push(a)
    }
  }

  // Respect --no-color before any output is generated (fast path and full CLI)
  if (noColor || argv.includes('--no-color')) {
    const { setColorEnabled } = await import('../src/utils.ts')
    setColorEnabled(false)
  }

  // `--format` is the imperative shorthand - "format these files" - so it
  // writes, as the default command in the full CLI does with it; `--check`
  // asks for a report instead. `pickier format .` is the sub-command, and
  // writes only with --write.
  if (format && !check && !dryRun && !diff)
    write = true

  // Parse --rule specs into a RuleSeverity override map
  let ruleOverrides: Record<string, 'off' | 'warn' | 'error'> | undefined
  if (ruleSpecs.length > 0) {
    const { parseRuleOverrideSpec } = await import('../src/utils.ts')
    ruleOverrides = {}
    for (const spec of ruleSpecs) {
      const parsed = parseRuleOverrideSpec(spec)
      if (!parsed) {
        process.stderr.write(`pickier: invalid --rule value "${spec}". Expected "<rule-id>:<off|warn|error>".\n`)
        process.exit(2)
      }
      ruleOverrides[parsed[0]] = parsed[1]
    }
  }

  // --init: scaffold a starter pickier.config.ts in the current working directory
  if (initConfig && useFastPath) {
    const { existsSync, readFileSync, writeFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const targetPath = resolve(process.cwd(), 'pickier.config.ts')
    if (existsSync(targetPath) && !force) {
      process.stderr.write(`pickier: ${targetPath} already exists. Pass --force to overwrite.\n`)
      process.exit(1)
    }
    let hasTailwind = false
    try {
      const pkgPath = resolve(process.cwd(), 'package.json')
      if (existsSync(pkgPath)) {
        const pkgText = readFileSync(pkgPath, 'utf8')
        hasTailwind = /"tailwindcss"|"@tailwindcss\/|"crosswind"/.test(pkgText)
      }
    }
    catch {}
    const template = `import type { PickierOptions } from 'pickier'

const config: PickierOptions = {
  format: {
    extensions: ['ts', 'js', 'stx', 'html', 'css', 'json', 'yaml', 'md'],
    indent: 2,
    quotes: 'single',
    semi: false,
  },
  rules: {
    noDebugger: 'error',
    noConsole: 'warn',
  },${hasTailwind
    ? `
  tailwind: {
    enabled: true,
  },`
    : ''}
  pluginRules: {
    // Enforce one attribute per line on STX/HTML components
    'stx/max-attributes-per-line': ['warn', { singleline: 1, multiline: 1 }],
  },
}

export default config
`
    writeFileSync(targetPath, template, 'utf8')
    return writeStdoutAndExit(`Created ${targetPath}\n`, 0)
  }

  // --print-config: print the resolved configuration as JSON and exit
  if (printConfig && useFastPath) {
    const { applyRuleOverrides, loadConfigFromPath } = await import('../src/utils.ts')
    const cfg = applyRuleOverrides(await loadConfigFromPath(config), ruleOverrides)
    const serialized = JSON.stringify(cfg, (_k, v) => (typeof v === 'function' ? '[Function]' : v), 2)
    return writeStdoutAndExit(`${serialized}\n`, 0)
  }

  // --list-rules: list all built-in and plugin rules with effective severities and fixability
  if (listRules && useFastPath) {
    const { applyRuleOverrides, getRuleSetting, loadConfigFromPath, resolveRuleSeverity } = await import('../src/utils.ts')
    const { getAllPlugins } = await import('../src/plugins/index.ts')
    const cfg = applyRuleOverrides(await loadConfigFromPath(config), ruleOverrides)
    const plugins = getAllPlugins()

    interface ListedRule {
      id: string
      plugin: string
      severity: 'error' | 'warn' | 'off'
      fixable: boolean
      docs: string
    }

    const toSev = (s: 'error' | 'warning' | undefined): 'error' | 'warn' | 'off' =>
      s === 'error' ? 'error' : s === 'warning' ? 'warn' : 'off'

    const builtinList: ListedRule[] = [
      { id: 'syntax-error', plugin: 'builtin', severity: toSev(resolveRuleSeverity(cfg, 'syntax-error', ['syntaxError'], 'error')), fixable: false, docs: 'Report JS/TS syntax errors' },
      { id: 'quotes', plugin: 'builtin', severity: toSev(resolveRuleSeverity(cfg, 'quotes', ['style/quotes'], 'warn')), fixable: true, docs: 'Enforce configured quote style (single/double)' },
      { id: 'indent', plugin: 'builtin', severity: toSev(resolveRuleSeverity(cfg, 'indent', ['style/indent'], 'warn')), fixable: true, docs: 'Enforce configured indentation' },
      { id: 'no-debugger', plugin: 'builtin', severity: toSev(resolveRuleSeverity(cfg, 'no-debugger', ['noDebugger'])), fixable: true, docs: 'Disallow debugger statements' },
      { id: 'no-console', plugin: 'builtin', severity: toSev(resolveRuleSeverity(cfg, 'no-console', ['noConsole'])), fixable: false, docs: 'Disallow console.* calls' },
      { id: 'no-cond-assign', plugin: 'builtin', severity: toSev(resolveRuleSeverity(cfg, 'no-cond-assign', ['noCondAssign'])), fixable: false, docs: 'Disallow assignment operators in conditional expressions' },
      { id: 'no-template-curly-in-string', plugin: 'builtin', severity: toSev(resolveRuleSeverity(cfg, 'no-template-curly-in-string', ['noTemplateCurlyInString'])), fixable: false, docs: 'Disallow template literal placeholder syntax in regular strings' },
    ]

    const rulesMap = { ...(cfg.pluginRules || {}), ...(cfg.rules || {}) } as Record<string, any>
    const allListed: ListedRule[] = [...builtinList]
    const seenIds = new Set<string>(builtinList.map(r => r.id))

    for (const plugin of plugins) {
      for (const [ruleName, rule] of Object.entries(plugin.rules)) {
        const fullId = `${plugin.name}/${ruleName}`
        if (seenIds.has(fullId))
          continue
        seenIds.add(fullId)
        const setting = getRuleSetting(rulesMap, fullId)
        allListed.push({
          id: fullId,
          plugin: plugin.name,
          severity: setting.enabled ? (setting.severity === 'error' ? 'error' : 'warn') : 'off',
          fixable: typeof rule.fix === 'function',
          docs: rule.meta?.docs || '',
        })
      }
    }

    const listed = allListed.filter((r) => {
      if (listPlugin && r.plugin !== listPlugin)
        return false
      if (listEnabledOnly && r.severity === 'off')
        return false
      if (listFixableOnly && !r.fixable)
        return false
      return true
    })

    if (reporter === 'json') {
      return writeStdoutAndExit(`${JSON.stringify(listed, null, 2)}\n`, 0)
    }

    const lines: string[] = []
    let currentPlugin = ''
    let enabledCount = 0
    let fixableCount = 0
    for (const r of listed) {
      if (r.plugin !== currentPlugin) {
        if (currentPlugin) lines.push('')
        currentPlugin = r.plugin
        lines.push(`[${currentPlugin}]`)
      }
      if (r.severity !== 'off') enabledCount++
      if (r.fixable) fixableCount++
      const sevCol = r.severity.padEnd(5)
      const fixCol = r.fixable ? '[fixable]' : '         '
      const desc = r.docs ? `  ${r.docs}` : ''
      lines.push(`  ${r.id.padEnd(46)} ${sevCol}  ${fixCol}${desc}`)
    }
    lines.push('')
    lines.push(`Total: ${listed.length} rules (${enabledCount} enabled, ${fixableCount} auto-fixable)`)
    return writeStdoutAndExit(`${lines.join('\n')}\n`, 0)
  }

  // --stdin support: read source from stdin, lint/fix/format it, write output to stdout
  if (stdin && useFastPath) {
    const readStdinText = async (): Promise<string> => {
      const bunStdin = (globalThis as any).Bun?.stdin
      if (bunStdin && typeof bunStdin.stream === 'function')
        return new Response(bunStdin.stream()).text()
      const chunks: Buffer[] = []
      for await (const chunk of process.stdin)
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      return Buffer.concat(chunks).toString('utf8')
    }
    const input = await readStdinText()
    const fileName = stdinFilename || 'stdin.ts'
    const { applyRuleOverrides, ENV, loadConfigFromPath } = await import('../src/utils.ts')
    const cfg = applyRuleOverrides(await loadConfigFromPath(config), ruleOverrides)

    if (mode === 'format' || format) {
      const { formatCode } = await import('../src/format.ts')
      const formatted = formatCode(input, cfg, fileName)
      if (diff) {
        const { formatUnifiedDiff } = await import('../src/diff.ts')
        return writeStdoutAndExit(formatUnifiedDiff(fileName, input, formatted), formatted === input ? 0 : 1)
      }
      if (check) {
        process.exit(formatted === input ? 0 : 1)
      }
      return writeStdoutAndExit(formatted, 0)
    }

    if (write || fix) {
      const { fixText } = await import('../src/linter.ts')
      const fixed = fixText(input, cfg, fileName)
      if (diff) {
        const { formatUnifiedDiff } = await import('../src/diff.ts')
        return writeStdoutAndExit(formatUnifiedDiff(fileName, input, fixed), fixed === input ? 0 : 1)
      }
      return writeStdoutAndExit(fixed, 0)
    }

    const { lintText } = await import('../src/linter.ts')
    const rawIssues = await lintText(input, cfg, fileName, undefined, reportUnusedDisableDirectives ? { reportUnusedDisableDirectives: true } : undefined)
    const issues = quiet ? rawIssues.filter(i => i.severity === 'error') : rawIssues
    const errors = issues.filter(i => i.severity === 'error').length
    const warnings = issues.filter(i => i.severity === 'warning').length
    const activeReporter = reporter || cfg.lint.reporter

    let output = ''
    if (activeReporter === 'json') {
      output = `${JSON.stringify({ errors, warnings, issues }, null, 2)}\n`
    }
    else if (activeReporter === 'sarif') {
      const { formatSarif } = await import('../src/formatter.ts')
      output = `${formatSarif(issues)}\n`
    }
    else if (activeReporter === 'github') {
      const { formatGitHub } = await import('../src/formatter.ts')
      const out = formatGitHub(issues)
      if (out) output = `${out}\n`
    }
    else if (activeReporter === 'summary') {
      const { formatSummary } = await import('../src/formatter.ts')
      const out = formatSummary(issues)
      if (out) output = `${out}\n`
    }
    else if (activeReporter === 'compact') {
      output = issues.map(issue => `${issue.filePath}:${issue.line}:${issue.column} ${issue.severity} ${issue.ruleId} ${issue.message}\n`).join('')
    }
    else if (issues.length > 0) {
      const { formatStylish } = await import('../src/formatter.ts')
      output = `${formatStylish(issues)}\n`
    }
    const effectiveMaxWarnings = maxWarnings ?? cfg.lint.maxWarnings
    const exitCode = (errors > 0 || (ENV.FAIL_ON_WARNINGS && warnings > 0) || (effectiveMaxWarnings >= 0 && warnings > effectiveMaxWarnings)) ? 1 : 0
    if (outputFile) {
      const { mkdirSync, writeFileSync } = await import('node:fs')
      const { dirname, isAbsolute, resolve } = await import('node:path')
      const { stripAnsi } = await import('../src/utils.ts')
      const outPath = isAbsolute(outputFile) ? outputFile : resolve(process.cwd(), outputFile)
      mkdirSync(dirname(outPath), { recursive: true })
      const plain = (activeReporter === 'json' || activeReporter === 'sarif') ? output : stripAnsi(output)
      writeFileSync(outPath, plain, 'utf8')
      process.exit(exitCode)
    }
    return writeStdoutAndExit(output, exitCode)
  }

  // Git-aware targeting: --staged, --changed, --since <ref>
  const hasGitTarget = staged || changed || Boolean(since)
  if (hasGitTarget && !stdin && useFastPath) {
    const { resolveGitTargetFiles } = await import('../src/git.ts')
    const gitFiles = resolveGitTargetFiles({ staged, changed, since })
    if (gitFiles.length === 0 && globs.length === 0) {
      let emptyOut = ''
      if (reporter === 'json') {
        emptyOut = `${JSON.stringify({ errors: 0, warnings: 0, issues: [] }, null, 2)}\n`
      }
      else if (reporter === 'sarif') {
        const { formatSarif } = await import('../src/formatter.ts')
        emptyOut = `${formatSarif([])}\n`
      }
      if (outputFile) {
        const { mkdirSync, writeFileSync } = await import('node:fs')
        const { dirname, isAbsolute, resolve } = await import('node:path')
        const outPath = isAbsolute(outputFile) ? outputFile : resolve(process.cwd(), outputFile)
        mkdirSync(dirname(outPath), { recursive: true })
        writeFileSync(outPath, emptyOut, 'utf8')
        process.exit(0)
      }
      if (emptyOut)
        return writeStdoutAndExit(emptyOut, 0)
      process.exit(0)
    }
    globs.push(...gitFiles)
  }

  // The fast path only handles modes that DON'T write files unless asked
  // (lint reports issues; format/auto write only when --write or `bun
  // pickier .` is used in their respective semantics). Lint mode flows
  // here too so the bare `pickier .` invocation doesn't silently
  // round-trip through auto mode's "default to fix" branch in runUnified.
  if (useFastPath && (mode === 'format' || mode === 'auto' || mode === 'lint') && globs.length > 0) {
    const { runUnified } = await import('../src/run.ts')
    const code = await runUnified(globs, { mode: mode as 'format' | 'auto' | 'lint', check, write, ...(fix && { fix }), ...(dryRun && { dryRun }), ...(diff && { diff }), ...(maxWarnings !== undefined && { maxWarnings }), verbose, config, ext, ...(ignorePath && { ignorePath }), ...(quiet && { quiet }), ...(timing && { timing }), ...(ruleOverrides && { ruleOverrides }), ...(reportUnusedDisableDirectives && { reportUnusedDisableDirectives }), ...(noIgnore && { noIgnore }), ...(cache && { cache }), ...(cacheLocation && { cacheLocation }), ...(reporter && { reporter }), ...(outputFile && { outputFile }) })
    process.exit(code)
  }

  // ---------------------------------------------------------------------------
  // Full CLI framework — handles lint mode, deprecated sub-commands, help, etc.
  // ---------------------------------------------------------------------------

  const { CLI } = await import('@stacksjs/clapp')
  const { version } = await import('../package.json')

  const cli = new CLI('pickier')

  const normalizeActionArgs = async (args: unknown[]): Promise<[string[], Record<string, unknown>]> => {
    const [cmdGlobsRaw, optsRaw] = args
    const cmdGlobs = Array.isArray(cmdGlobsRaw) ? cmdGlobsRaw.filter((item): item is string => typeof item === 'string') : []
    const opts = optsRaw && typeof optsRaw === 'object' ? { ...(optsRaw as Record<string, unknown>) } : {}
    if (opts.noIgnore === true || opts.ignore === false)
      opts.noIgnore = true
    if (opts.fixDryRun === true) {
      opts.fix = true
      opts.dryRun = true
      delete opts.fixDryRun
    }
    if (opts.noColor === true || opts.color === false) {
      const { setColorEnabled } = await import('../src/utils.ts')
      setColorEnabled(false)
    }
    if (typeof opts.o === 'string' && !opts.outputFile)
      opts.outputFile = opts.o
    if (opts.rule !== undefined) {
      const { parseRuleOverrideSpec } = await import('../src/utils.ts')
      const specs = Array.isArray(opts.rule) ? opts.rule : [opts.rule]
      const overrides: Record<string, 'off' | 'warn' | 'error'> = {}
      for (const spec of specs) {
        if (typeof spec !== 'string') continue
        const parsed = parseRuleOverrideSpec(spec)
        if (!parsed) {
          process.stderr.write(`pickier: invalid --rule value "${spec}". Expected "<rule-id>:<off|warn|error>".\n`)
          process.exit(2)
        }
        overrides[parsed[0]] = parsed[1]
      }
      if (Object.keys(overrides).length > 0)
        opts.ruleOverrides = overrides
      delete opts.rule
    }
    if (opts.staged || opts.changed || typeof opts.since === 'string') {
      const { resolveGitTargetFiles } = await import('../src/git.ts')
      const gitFiles = resolveGitTargetFiles({
        staged: Boolean(opts.staged),
        changed: Boolean(opts.changed),
        since: typeof opts.since === 'string' ? opts.since : undefined,
      })
      delete opts.staged
      delete opts.changed
      delete opts.since
      if (gitFiles.length === 0 && cmdGlobs.length === 0) {
        if (opts.reporter === 'json') {
          process.stdout.write(`${JSON.stringify({ errors: 0, warnings: 0, issues: [] }, null, 2)}\n`)
        }
        else if (opts.reporter === 'sarif') {
          const { formatSarif } = await import('../src/formatter.ts')
          process.stdout.write(`${formatSarif([])}\n`)
        }
        process.exit(0)
      }
      cmdGlobs.push(...gitFiles)
    }
    return [cmdGlobs, opts]
  }

  // Default command: `pickier .` lints, `pickier . --format` formats
  cli
    .command('[...globs]', 'Lint files (default)')
    .option('--fix', 'Auto-fix lint problems')
    .option('--fix-dry-run', 'Simulate auto-fixes without writing files')
    .option('--format', 'Format files instead of linting')
    .option('--dry-run', 'Simulate fixes without writing')
    .option('--diff', 'Print unified diff of changes without writing')
    .option('--timing', 'Print per-rule timing summary')
    .option('--diff', 'Print unified diffs for fixes/formatting without writing files')
    .option('--check', 'Check formatting without writing (CI-friendly)')
    .option('--max-warnings <n>', 'Max warnings before non-zero exit', { default: -1 })
    .option('--quiet', 'Report errors only (suppress warnings)')
    .option('--staged', 'Lint or format git staged files only')
    .option('--changed', 'Lint or format git modified, staged, and untracked files')
    .option('--since <ref>', 'Lint or format files changed since a git ref (e.g. origin/main)')
    .option('--rule <spec>', 'Override rule severity (repeatable, e.g. no-console:off)')
    .option('--report-unused-disable-directives', 'Report unused disable-next-line directives as warnings')
    .option('--timing', 'Print per-rule execution timing breakdown')
    .option('--init', 'Scaffold a starter pickier.config.ts file')
    .option('--force', 'Overwrite existing config when used with --init')
    .option('--list-rules', 'List all built-in and plugin rules with effective severities')
    .option('--print-config', 'Print resolved configuration as JSON')
    .option('--stdin', 'Read input from stdin')
    .option('--stdin-filename <path>', 'Virtual filename when reading from stdin')
    .option('--reporter <name>', 'stylish|json|compact|github|sarif|summary', { default: 'stylish' })
    .option('-o, --output-file <path>', 'Write report output to a file instead of stdout')
    .option('--no-color', 'Disable ANSI color output')
    .option('--config <path>', 'Path to pickier config')
    .option('--ignore-path <file>', 'Ignore file (like .gitignore)')
    .option('--no-ignore', 'Bypass default and configured ignore patterns')
    .option('--ext <exts>', 'Comma-separated extensions')
    .option('--cache', 'Enable cache')
    .option('--cache-location <path>', 'Where the cache lives (default .pickiercache)')
    .option('--verbose', 'Verbose output')
    .example('pickier .')
    .example('pickier . --fix')
    .example('pickier . --format')
    .example('pickier src --fix --verbose')
    .action(async (...args: unknown[]) => {
      const [cmdGlobs, opts] = await normalizeActionArgs(args)
      if (cmdGlobs.length === 0) {
        cli.outputHelp()
        return
      }

      const { runUnified } = await import('../src/run.ts')
      let runMode: 'lint' | 'format'
      if (opts.format) {
        runMode = 'format'
        if (!opts.check && !opts.dryRun && !opts.diff) opts.write = true
      }
      else {
        runMode = 'lint'
      }

      const code = await runUnified(cmdGlobs, { ...(opts as Record<string, unknown>), mode: runMode } as Parameters<typeof runUnified>[1])
      process.exit(code)
    })

  // Deprecated lint command
  cli
    .command('lint [...globs]', '[DEPRECATION] Use `pickier [...globs]` instead. Lint files')
    .option('--fix', 'Auto-fix problems')
    .option('--fix-dry-run', 'Simulate auto-fixes without writing files')
    .option('--dry-run', 'Simulate fixes without writing')
    .option('--diff', 'Print unified diff of changes without writing')
    .option('--timing', 'Print per-rule timing summary')
    .option('--max-warnings <n>', 'Max warnings before non-zero exit', { default: -1 })
    .option('--quiet', 'Report errors only (suppress warnings)')
    .option('--staged', 'Lint git staged files only')
    .option('--changed', 'Lint git modified, staged, and untracked files')
    .option('--since <ref>', 'Lint files changed since a git ref')
    .option('--rule <spec>', 'Override rule severity (repeatable, e.g. no-console:off)')
    .option('--report-unused-disable-directives', 'Report unused disable-next-line directives as warnings')
    .option('--stdin', 'Read input from stdin')
    .option('--stdin-filename <path>', 'Virtual filename when reading from stdin')
    .option('--reporter <name>', 'stylish|json|compact|github|sarif|summary', { default: 'stylish' })
    .option('-o, --output-file <path>', 'Write report output to a file instead of stdout')
    .option('--no-color', 'Disable ANSI color output')
    .option('--config <path>', 'Path to pickier config')
    .option('--ignore-path <file>', 'Ignore file (like .gitignore)')
    .option('--no-ignore', 'Bypass default and configured ignore patterns')
    .option('--ext <exts>', 'Comma-separated extensions')
    .option('--cache', 'Enable cache')
    .option('--cache-location <path>', 'Where the cache lives (default .pickiercache)')
    .option('--verbose', 'Verbose output')
    .example('pickier lint .')
    .example('pickier lint src --fix')
    .example('pickier lint "src/**/*.{ts,tsx}" --reporter json')
    .action(async (...args: unknown[]) => {
      const [cmdGlobs, opts] = await normalizeActionArgs(args)
      const { runUnified } = await import('../src/run.ts')
      const code = await runUnified(cmdGlobs, { ...opts, mode: 'lint' } as Parameters<typeof runUnified>[1])
      process.exit(code)
    })

  // Deprecated format command
  cli
    .command('format [...globs]', '[DEPRECATION] Use `pickier [...globs] --format` instead. Format files')
    .option('--write', 'Write changes to files')
    .option('--dry-run', 'Report formatting without writing')
    .option('--check', 'Check without writing (CI-friendly)')
    .option('--diff', 'Print unified diff of changes without writing')
    .option('--timing', 'Print per-rule timing summary')
    .option('--stdin', 'Read input from stdin')
    .option('--stdin-filename <path>', 'Virtual filename when reading from stdin')
    .option('--config <path>', 'Path to pickier config')
    .option('--ignore-path <file>', 'Ignore file')
    .option('--no-ignore', 'Bypass default and configured ignore patterns')
    .option('--ext <exts>', 'Comma-separated extensions')
    .option('--verbose', 'Verbose output')
    .example('pickier format . --write')
    .example('pickier format . --check')
    .action(async (...args: unknown[]) => {
      const [cmdGlobs, opts] = await normalizeActionArgs(args)
      const { runUnified } = await import('../src/run.ts')
      const code = await runUnified(cmdGlobs, { ...opts, mode: 'format' } as Parameters<typeof runUnified>[1])
      process.exit(code)
    })

  // Run command (unified mode)
  cli
    .command('run [...globs]', 'Unified mode (auto, lint, or format)')
    .option('--mode <mode>', 'auto|lint|format', { default: 'auto' })
    .option('--fix', 'Auto-fix problems (lint mode)')
    .option('--fix-dry-run', 'Simulate auto-fixes without writing files (lint mode)')
    .option('--dry-run', 'Simulate fixes or formatting without writing')
    .option('--diff', 'Print unified diff of changes without writing')
    .option('--timing', 'Print per-rule timing summary')
    .option('--stdin', 'Read input from stdin')
    .option('--stdin-filename <path>', 'Virtual filename when reading from stdin')
    .option('--max-warnings <n>', 'Max warnings before non-zero exit (lint mode)', { default: -1 })
    .option('--quiet', 'Report errors only (suppress warnings)')
    .option('--staged', 'Lint or format git staged files only')
    .option('--changed', 'Lint or format git modified, staged, and untracked files')
    .option('--since <ref>', 'Lint or format files changed since a git ref')
    .option('--rule <spec>', 'Override rule severity (repeatable, e.g. no-console:off)')
    .option('--report-unused-disable-directives', 'Report unused disable-next-line directives as warnings')
    .option('--reporter <name>', 'stylish|json|compact|github|sarif|summary (lint mode)', { default: 'stylish' })
    .option('-o, --output-file <path>', 'Write report output to a file instead of stdout')
    .option('--no-color', 'Disable ANSI color output')
    .option('--write', 'Write changes to files (format mode)')
    .option('--check', 'Check without writing (format mode)')
    .option('--config <path>', 'Path to pickier config')
    .option('--ignore-path <file>', 'Ignore file (like .gitignore)')
    .option('--no-ignore', 'Bypass default and configured ignore patterns')
    .option('--ext <exts>', 'Comma-separated extensions')
    .option('--cache', 'Enable cache (lint mode)')
    .option('--cache-location <path>', 'Where the cache lives (default .pickiercache)')
    .option('--verbose', 'Verbose output')
    .example('pickier run . --mode lint --fix')
    .example('pickier run . --mode format --write')
    .action(async (...args: unknown[]) => {
      const [cmdGlobs, opts] = await normalizeActionArgs(args)
      const { runUnified } = await import('../src/run.ts')
      const code = await runUnified(cmdGlobs, opts as Parameters<typeof runUnified>[1])
      process.exit(code)
    })

  cli.command('version', 'Show the version of the CLI').action(async () => {
    const { version: ver } = await import('../package.json')
    process.stdout.write(`${ver}\n`)
  })

  cli.version(version)
  cli.help()
  // `cli.parse()` parses argv and (by default) invokes the matched
  // command's action. Action handlers call `process.exit(code)`
  // themselves, so non-usage errors bubble to `main().catch`.
  cli.parse()
}

main().catch((err) => {
  // Anything that escapes `cli.parse()` is an unexpected failure — a
  // config-file parse error, a filesystem problem mid-run, a rule bug.
  // Report it concisely; exit 1 distinguishes these from the exit-2
  // usage-error path clapp handles.
  const msg = err instanceof Error ? err.message : String(err)
  process.stderr.write(`pickier: ${msg}\n`)
  process.exit(1)
})
