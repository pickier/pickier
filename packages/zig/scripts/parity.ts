/**
 * Native vs TypeScript lint parity.
 *
 *   bun scripts/parity.ts <dir>... [--rule <id>] [--show N] [--threads N]
 *
 * Lints every TS/JS file under the given directories twice - with the
 * TypeScript linter (`lintFileForRun`, as the CLI runs it without --fix) and
 * with the native engine (`pickier-zig lint-batch`) - under the default
 * config, and reports every issue the two disagree on, by rule.
 *
 * `--rule <id>` turns every other rule off on both sides so one port can be
 * checked alone: a plugin rule id such as `general/prefer-const`, or a
 * built-in: `quotes`, `indent`, `no-debugger`, `no-console`,
 * `no-template-curly-in-string`, `no-cond-assign`.
 *
 * A port is done when this reports no differences on every corpus at hand.
 */
/* eslint-disable no-console -- a command-line report */
import { resolve } from 'node:path'
import { defaultConfig } from '../../pickier/src/config'
import { lintFileForRun } from '../../pickier/src/linter'
import { lintNative, nativeBinary, nativeRequest } from '../../pickier/src/native'

const args = process.argv.slice(2)
const flag = (name: string) => {
  const i = args.indexOf(name)
  if (i === -1)
    return undefined
  const v = args[i + 1]
  args.splice(i, 2)
  return v
}
const only = flag('--rule')
const show = Number(flag('--show') ?? 8)
const threads = flag('--threads') ? Number(flag('--threads')) : undefined
const dirs = args.length ? args : ['.']

const BUILTINS = ['quotes', 'indent', 'no-debugger', 'no-console', 'no-template-curly-in-string', 'no-cond-assign']
const BUILTIN_ALIASES: Record<string, string[]> = { 'quotes': ['style/quotes'], 'indent': ['style/indent'], 'no-debugger': ['noDebugger'], 'no-console': ['noConsole'], 'no-template-curly-in-string': ['noTemplateCurlyInString'], 'no-cond-assign': ['noCondAssign'] }

// The default config, or with --rule only that rule left on
function config() {
  const cfg = structuredClone({ ...defaultConfig, pluginRules: { ...defaultConfig.pluginRules }, rules: { ...defaultConfig.rules } }) as typeof defaultConfig
  if (!only)
    return cfg
  const off: Record<string, any> = {}
  for (const id of BUILTINS) {
    if (id !== only) {
      off[id] = 'off'
      for (const alias of BUILTIN_ALIASES[id]!) off[alias] = 'off'
    }
  }
  // A plan id such as `general/prefer-const` is enabled through an alias
  // (`pickier/prefer-const`): leave every id with the same rule name on.
  const name = (id: string) => id.slice(id.lastIndexOf('/') + 1)
  for (const id of Object.keys(cfg.pluginRules ?? {})) {
    if (id !== only && name(id) !== name(only))
      off[id] = 'off'
  }
  if (BUILTINS.includes(only)) {
    // Keep its default severity, or turn on one that is off by default -
    // through its legacy alias where it has one: a bare `no-cond-assign`
    // would also switch on the plugin rule of that name.
    const alias = BUILTIN_ALIASES[only]!.find(a => !a.includes('/'))
    off[alias ?? only] = (cfg.rules as any)[only] ?? (cfg.rules as any)[alias ?? ''] ?? 'warn'
  }
  // A rule that is off by default (absent or explicitly 'off') is switched on
  if (!BUILTINS.includes(only) && (!(only in (cfg.pluginRules ?? {})) || (cfg.pluginRules as any)[only] === 'off'))
    off[only] = 'warn'
  cfg.rules = { ...(cfg.rules as any), ...off }
  cfg.pluginRules = { ...(cfg.pluginRules as any), ...Object.fromEntries(Object.entries(off).filter(([k]) => k.includes('/'))) }
  return cfg
}

const cfg = config()
const files: string[] = []
for (const dir of dirs) {
  for (const f of new Bun.Glob('**/*.{ts,js,mts,mjs,cts,cjs,tsx,jsx}').scanSync({ cwd: dir, absolute: true, followSymlinks: false })) {
    const norm = f.replace(/\\/g, '/')
    if (!norm.includes('/node_modules/') || dir.replace(/\\/g, '/').includes('node_modules'))
      files.push(resolve(f))
  }
}

const { request, ruleIds } = nativeRequest(cfg)
// The engine the CLI would run: $PICKIER_NATIVE_BINARY, the shipped build in
// packages/pickier/dist/native, or this package's zig-out
const binary = nativeBinary()
if (!binary) {
  console.error('no native engine: build one with `zig build -Doptimize=ReleaseFast` or packages/pickier/scripts/build-native.ts')
  process.exit(2)
}
let t0 = performance.now()
const native = lintNative(files, request, binary, threads)
const nativeMs = performance.now() - t0
if (!native) {
  console.error('native engine declined the request (unsupported rule?)')
  process.exit(2)
}

t0 = performance.now()
const options = { reporter: 'json' } as any
const key = (i: any) => `${i.line}:${i.column}:${i.ruleId}:${i.severity}:${i.message}:${i.help ?? ''}`
const byRule: Record<string, { tsOnly: number, nativeOnly: number }> = {}
const examples: string[] = []
let same = 0
let declined = 0
let tsErrors = 0
for (let k = 0; k < files.length; k++) {
  let ts: Awaited<ReturnType<typeof lintFileForRun>> | null = null
  try {
    ts = await lintFileForRun(files[k]!, cfg, options)
  }
  catch (err) {
    tsErrors++
    if (examples.length < show)
      examples.push(`TS_ERR ${files[k]}: ${err instanceof Error ? err.message : String(err)}`)
  }
  const nat = native[k]
  if (nat === null) {
    declined++
    continue
  }
  if (ts === null)
    continue
  // Native engine does not run Bun.Transpiler syntax-error checks
  const tsFiltered = ts.filter(i => i.ruleId !== 'syntax-error')
  const tsKeys = tsFiltered.map(key)
  const natKeys = nat.map(key)
  // order matters too: compare as sequences, report as sets
  if (tsKeys.join('\n') === natKeys.join('\n')) {
    same += tsFiltered.length
    continue
  }
  const natSet = new Set(natKeys)
  const tsSet = new Set(tsKeys)
  for (const i of tsFiltered) {
    if (!natSet.has(key(i))) {
      (byRule[i.ruleId] ??= { tsOnly: 0, nativeOnly: 0 }).tsOnly++
      if (examples.length < show)
        examples.push(`TS     ${files[k]}:${key(i)}`)
    }
    else {
      same++
    }
  }
  for (const i of nat) {
    if (!tsSet.has(key(i))) {
      (byRule[i.ruleId] ??= { tsOnly: 0, nativeOnly: 0 }).nativeOnly++
      if (examples.length < show)
        examples.push(`NATIVE ${files[k]}:${key(i)}`)
    }
  }
  if (tsKeys.length === natKeys.length && new Set([...tsKeys, ...natKeys]).size === tsKeys.length)
    (byRule['(order)'] ??= { tsOnly: 0, nativeOnly: 0 }).tsOnly++
}
const tsMs = performance.now() - t0

console.log(`files ${files.length}  rules ${only ?? `all (${ruleIds.length})`}  matching issues ${same}  declined files ${declined}  ts errors ${tsErrors}`)
console.log(`native ${nativeMs.toFixed(0)} ms   typescript ${tsMs.toFixed(0)} ms`)
const diffs = Object.entries(byRule).sort((a, b) => (b[1].tsOnly + b[1].nativeOnly) - (a[1].tsOnly + a[1].nativeOnly))
if (diffs.length === 0 && tsErrors === 0) {
  console.log('PARITY: no differences')
}
else {
  console.log('DIFFERENCES (rule: only-in-typescript / only-in-native):')
  for (const [rule, d] of diffs) console.log(`  ${rule}: ${d.tsOnly} / ${d.nativeOnly}`)
  for (const e of examples) console.log(`  ${e}`)
  process.exitCode = 1
}
