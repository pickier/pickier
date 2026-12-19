/**
 * A lint worker thread for lintInWorkers (parallel.ts).
 *
 * It loads the config exactly as the main thread did - same cwd, same
 * options, same environment - and lints the batches of files it is sent with
 * the same lintFileForRun, posting each batch's issues back by file index.
 */
import type { LintIssue, LintOptions, PickierConfig } from './types'
import { readFileSync } from 'node:fs'
import { resetConfigCache } from './config'
import { flushLogs } from './logger'
import { applyRuleOverrides, loadConfigFromPath, writeFileAtomic } from './utils'

declare const self: Worker

let options: LintOptions
let config: Promise<PickierConfig> | null = null
let formatFn: ((src: string, cfg: PickierConfig, filePath: string) => string) | null = null
let lintFn: ((file: string, cfg: PickierConfig, opts: LintOptions) => Promise<LintIssue[]>) | null = null

async function runFormatOnly(file: string, cfg: PickierConfig, opts: LintOptions): Promise<LintIssue[]> {
  if (!formatFn) {
    const mod = await import('./format')
    formatFn = mod.formatCode
  }
  const src = readFileSync(file, 'utf8')
  const fixed = formatFn(src, cfg, file)
  if (fixed !== src) {
    if (!opts.dryRun && !opts.diff) {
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

self.onmessage = async (event: MessageEvent) => {
  const message = event.data
  if (message.type === 'init') {
    options = message.options
    // Reset cached config so parked workers pick up config changes or cwd changes between runs
    resetConfigCache()
    config = loadConfigFromPath(options.config).then(cfg => applyRuleOverrides(cfg, options.ruleOverrides))
    // Prevent unhandled rejection if init fails before a lint batch arrives; error still surfaces on `await config!`
    config.catch(() => {})
    return
  }

  try {
    const cfg = await config!
    const results: Array<[number, LintIssue[]]> = []
    if (options._formatOnly) {
      for (const [index, file] of message.batch as Array<[number, string]>)
        results.push([index, await runFormatOnly(file, cfg, options)])
    }
    else {
      if (!lintFn) {
        const mod = await import('./linter')
        lintFn = mod.lintFileForRun
      }
      for (const [index, file] of message.batch as Array<[number, string]>)
        results.push([index, await lintFn(file, cfg, options)])
    }
    // The main thread parks this worker once the files run out
    await flushLogs()
    postMessage({ type: 'done', results })
  }
  catch (e: any) {
    await flushLogs()
    postMessage({ type: 'error', message: e?.message || String(e) })
  }
}
