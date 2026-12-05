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
  let format = false
  let verbose = false
  let config: string | undefined
  let ext: string | undefined
  let cache = false
  let cacheLocation: string | undefined
  let reporter: 'stylish' | 'json' | 'compact' | 'github' | 'sarif' | 'summary' | undefined
  let noIgnore = false
  let quiet = false
  let stdin = false
  let stdinFilename: string | undefined
  const globs: string[] = []
  // Anything the framework below answers itself - the version, the help - is
  // not a run, and must not be taken for a path to lint
  let useFastPath = !argv.some(a => a === 'version' || a === 'help' || a === '--version' || a === '-v' || a === '--help' || a === '-h')

  for (let i = startIdx; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--mode') {
      mode = argv[++i] || 'auto'
    }
    else if (a === '--format') {
      format = true
      mode = 'format'
    }
    else if (a === '--check') {
      check = true
    }
    else if (a === '--write') {
      write = true
    }
    else if (a === '--config') {
      config = argv[++i]
    }
    else if (a === '--verbose') {
      verbose = true
    }
    else if (a === '--ext') {
      ext = argv[++i]
    }
    else if (a === '--ignore-path') {
      i++ // skip value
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
    else if (a === '--reporter') {
      const value = argv[++i]
      reporter = (value === 'json' || value === 'compact' || value === 'github' || value === 'sarif' || value === 'summary') ? value : 'stylish'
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
    else if (a === '--fix' || a === '--dry-run' || a === '--max-warnings') {
      if (stdin) {
        // Handle --stdin with --fix directly in the stdin branch below
        if (a === '--fix') write = true
      }
      else {
        // Lint-only flags — fall through to full CLI
        useFastPath = false
        globs.length = 0
        break
      }
    }
    else if (a.startsWith('--')) {
      // Unknown flag — skip
    }
    else {
      globs.push(a)
    }
  }

  // `--format` is the imperative shorthand - "format these files" - so it
  // writes, as the default command in the full CLI does with it; `--check`
  // asks for a report instead. `pickier format .` is the sub-command, and
  // writes only with --write.
  if (format && !check)
    write = true

  // --stdin support: read source from stdin, lint/fix/format it, write output to stdout
  if (stdin) {
    const input = await new Response(Bun.stdin.stream()).text()
    const fileName = stdinFilename || 'stdin.ts'
    const { loadConfigFromPath } = await import('../src/utils.ts')
    const cfg = await loadConfigFromPath(config)

    if (mode === 'format' || format) {
      const { formatCode } = await import('../src/format.ts')
      const formatted = formatCode(input, cfg, fileName)
      if (check) {
        process.exit(formatted === input ? 0 : 1)
      }
      process.stdout.write(formatted)
      process.exit(0)
    }

    if (write) {
      const { fixText } = await import('../src/linter.ts')
      process.stdout.write(fixText(input, cfg, fileName))
      process.exit(0)
    }

    const { lintText } = await import('../src/linter.ts')
    const rawIssues = await lintText(input, cfg, fileName)
    const issues = quiet ? rawIssues.filter(i => i.severity === 'error') : rawIssues
    const errors = issues.filter(i => i.severity === 'error').length
    const warnings = issues.filter(i => i.severity === 'warning').length
    const activeReporter = reporter || cfg.lint.reporter

    if (activeReporter === 'json') {
      process.stdout.write(`${JSON.stringify({ errors, warnings, issues }, null, 2)}\n`)
    }
    else if (activeReporter === 'sarif') {
      const { formatSarif } = await import('../src/formatter.ts')
      process.stdout.write(`${formatSarif(issues)}\n`)
    }
    else if (activeReporter === 'github') {
      const { formatGitHub } = await import('../src/formatter.ts')
      const out = formatGitHub(issues)
      if (out) process.stdout.write(`${out}\n`)
    }
    else if (activeReporter === 'summary') {
      const { formatSummary } = await import('../src/formatter.ts')
      const out = formatSummary(issues)
      if (out) process.stdout.write(`${out}\n`)
    }
    else if (activeReporter === 'compact') {
      for (const issue of issues)
        process.stdout.write(`${issue.filePath}:${issue.line}:${issue.column} ${issue.severity} ${issue.ruleId} ${issue.message}\n`)
    }
    else if (issues.length > 0) {
      const { formatStylish } = await import('../src/formatter.ts')
      process.stdout.write(`${formatStylish(issues)}\n`)
    }
    process.exit(errors > 0 ? 1 : 0)
  }

  // The fast path only handles modes that DON'T write files unless asked
  // (lint reports issues; format/auto write only when --write or `bun
  // pickier .` is used in their respective semantics). Lint mode flows
  // here too so the bare `pickier .` invocation doesn't silently
  // round-trip through auto mode's "default to fix" branch in runUnified.
  if (useFastPath && (mode === 'format' || mode === 'auto' || mode === 'lint') && globs.length > 0) {
    const { runUnified } = await import('../src/run.ts')
    const code = await runUnified(globs, { mode: mode as 'format' | 'auto' | 'lint', check, write, verbose, config, ext, ...(quiet && { quiet }), ...(noIgnore && { noIgnore }), ...(cache && { cache }), ...(cacheLocation && { cacheLocation }), ...(reporter && { reporter }) })
    process.exit(code)
  }

  // ---------------------------------------------------------------------------
  // Full CLI framework — handles lint mode, deprecated sub-commands, help, etc.
  // ---------------------------------------------------------------------------

  const { CLI } = await import('@stacksjs/clapp')
  const { version } = await import('../package.json')

  const cli = new CLI('pickier')

  const normalizeActionArgs = (args: unknown[]): [string[], Record<string, unknown>] => {
    const [cmdGlobsRaw, optsRaw] = args
    const cmdGlobs = Array.isArray(cmdGlobsRaw) ? cmdGlobsRaw.filter((item): item is string => typeof item === 'string') : []
    const opts = optsRaw && typeof optsRaw === 'object' ? { ...(optsRaw as Record<string, unknown>) } : {}
    if (opts.noIgnore === true || opts.ignore === false)
      opts.noIgnore = true
    return [cmdGlobs, opts]
  }

  // Default command: `pickier .` lints, `pickier . --format` formats
  cli
    .command('[...globs]', 'Lint files (default)')
    .option('--fix', 'Auto-fix lint problems')
    .option('--format', 'Format files instead of linting')
    .option('--dry-run', 'Simulate fixes without writing')
    .option('--check', 'Check formatting without writing (CI-friendly)')
    .option('--max-warnings <n>', 'Max warnings before non-zero exit', { default: -1 })
    .option('--quiet', 'Report errors only (suppress warnings)')
    .option('--stdin', 'Read input from stdin')
    .option('--stdin-filename <path>', 'Virtual filename when reading from stdin')
    .option('--reporter <name>', 'stylish|json|compact|github|sarif|summary', { default: 'stylish' })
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
      const [cmdGlobs, opts] = normalizeActionArgs(args)
      if (cmdGlobs.length === 0) {
        cli.outputHelp()
        return
      }

      const { runUnified } = await import('../src/run.ts')
      let runMode: 'lint' | 'format'
      if (opts.format) {
        runMode = 'format'
        if (!opts.check && !opts.dryRun) opts.write = true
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
    .option('--dry-run', 'Simulate fixes without writing')
    .option('--max-warnings <n>', 'Max warnings before non-zero exit', { default: -1 })
    .option('--quiet', 'Report errors only (suppress warnings)')
    .option('--stdin', 'Read input from stdin')
    .option('--stdin-filename <path>', 'Virtual filename when reading from stdin')
    .option('--reporter <name>', 'stylish|json|compact|github|sarif|summary', { default: 'stylish' })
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
      const [cmdGlobs, opts] = normalizeActionArgs(args)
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
    .option('--config <path>', 'Path to pickier config')
    .option('--ignore-path <file>', 'Ignore file')
    .option('--no-ignore', 'Bypass default and configured ignore patterns')
    .option('--ext <exts>', 'Comma-separated extensions')
    .option('--verbose', 'Verbose output')
    .example('pickier format . --write')
    .example('pickier format . --check')
    .action(async (...args: unknown[]) => {
      const [cmdGlobs, opts] = normalizeActionArgs(args)
      const { runUnified } = await import('../src/run.ts')
      const code = await runUnified(cmdGlobs, { ...opts, mode: 'format' } as Parameters<typeof runUnified>[1])
      process.exit(code)
    })

  // Run command (unified mode)
  cli
    .command('run [...globs]', 'Unified mode (auto, lint, or format)')
    .option('--mode <mode>', 'auto|lint|format', { default: 'auto' })
    .option('--fix', 'Auto-fix problems (lint mode)')
    .option('--dry-run', 'Simulate fixes or formatting without writing')
    .option('--max-warnings <n>', 'Max warnings before non-zero exit (lint mode)', { default: -1 })
    .option('--reporter <name>', 'stylish|json|compact (lint mode)', { default: 'stylish' })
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
      const [cmdGlobs, opts] = normalizeActionArgs(args)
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
