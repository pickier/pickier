import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText, runLintProgrammatic } from '../../../src/linter'
import { noInlineDomAccessRule } from '../../../src/rules/stx/reactivity'

/**
 * `stx/no-inline-dom-access` reads the client `<script>` blocks of `.stx`
 * files. Browser-side code also lives in plain modules — a store, a
 * composable — and those were never checked: a review of a real STX app found
 * three `document.addEventListener` calls in its stores that the rule could
 * not see. The `browserGlobs` option opts those files in.
 *
 * Lint only, deliberately: the fix for a DOM selector declares a ref signal
 * and stamps `ref="..."` on the element, and a module has no template.
 */

const STORE = `export const auth = {
  init() {
    document.addEventListener('visibilitychange', this.sync)
    const el = document.getElementById('toast')
    window.location.href = '/login'
    return el
  },
}
`

const globs = { browserGlobs: ['resources/stores/**/*.ts'] }
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0)
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function ctxFor(relPath: string, options?: unknown) {
  return { filePath: join(process.cwd(), relPath), config: defaultConfig, options }
}

describe('stx/no-inline-dom-access — browserGlobs', () => {
  test('reports DOM access in a .ts file the globs match', () => {
    const issues = noInlineDomAccessRule.check(STORE, ctxFor('resources/stores/auth.ts', globs))
    expect(issues).toHaveLength(3)
    expect(issues.map(i => i.line)).toEqual([3, 4, 5])
    // The message names browser-side code, not an STX script block.
    expect(issues[0]!.message).toContain('inside browser-side code')
    expect(issues[0]!.message).not.toContain('STX client scripts')
    expect(issues[0]!.help).toContain('browserGlobs')
    expect(issues[0]!.help).toContain('never auto-fixed')
  })

  test('ignores a .ts file the globs do not match', () => {
    expect(noInlineDomAccessRule.check(STORE, ctxFor('resources/helpers/auth.ts', globs))).toHaveLength(0)
  })

  test('checks no .ts file by default, with no globs configured', () => {
    expect(noInlineDomAccessRule.check(STORE, ctxFor('resources/stores/auth.ts'))).toHaveLength(0)
    expect(noInlineDomAccessRule.check(STORE, ctxFor('resources/stores/auth.ts', {}))).toHaveLength(0)
    expect(noInlineDomAccessRule.check(STORE, ctxFor('resources/stores/auth.ts', { browserGlobs: [] }))).toHaveLength(0)
  })

  test('only applies to code extensions, not to any matching path', () => {
    expect(noInlineDomAccessRule.check(STORE, ctxFor('resources/stores/auth.md', globs))).toHaveLength(0)
    expect(noInlineDomAccessRule.check(STORE, ctxFor('resources/stores/auth.json', globs))).toHaveLength(0)
  })

  test('never rewrites a matched .ts file', () => {
    const matched = ctxFor('resources/stores/auth.ts', globs)
    expect(noInlineDomAccessRule.check(STORE, matched)).toHaveLength(3)
    expect(noInlineDomAccessRule.fix!(STORE, matched)).toBe(STORE)
  })

  test('leaves .stx behaviour exactly as it was', async () => {
    const src = `<script client>
const field = document.getElementById('email')
</script>

<input id="email" type="email" />
`
    // Both with the option set and without it.
    for (const options of [globs, undefined]) {
      const ctx = { filePath: '/app/Form.stx', config: defaultConfig, options }
      expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(1)
      const fixed = noInlineDomAccessRule.fix!(src, ctx)
      expect(fixed).toContain(`const email = state<HTMLElement | null>(null)`)
      expect(fixed).toContain(`const field = email()`)
      expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
    }

    // Still reached through the plugin pipeline, which no longer wraps this
    // rule in `stxOnly`.
    expect((await lintText(src, defaultConfig, '/app/Form.stx'))
      .filter(i => i.ruleId === 'stx/no-inline-dom-access')).toHaveLength(1)
    expect(fixText(src, defaultConfig, '/app/Form.stx')).toContain(`ref="email"`)
  })

  test('end to end: a configured run reports the store and --fix leaves it alone', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-browser-globs-'))
    tempDirs.push(dir)
    const storeDir = join(dir, 'resources', 'stores')
    mkdirSync(storeDir, { recursive: true })
    const file = join(storeDir, 'auth.ts')
    writeFileSync(file, STORE, 'utf8')

    // Absolute globs, so the run's cwd does not come into it.
    const cfgPath = join(dir, 'cfg.json')
    writeFileSync(cfgPath, JSON.stringify({
      lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
      rules: { noDebugger: 'off', noConsole: 'off', indent: 'off', quotes: 'off' },
      pluginRules: {
        'stx/no-inline-dom-access': ['warn', { browserGlobs: [join(dir, 'resources/stores/**/*.ts')] }],
      },
    }), 'utf8')

    const before = await runLintProgrammatic([file], { config: cfgPath, reporter: 'json', maxWarnings: -1 })
    expect(before.issues.filter(i => i.ruleId === 'stx/no-inline-dom-access')).toHaveLength(3)

    // `--fix` reports the same three and writes nothing.
    const after = await runLintProgrammatic([file], { config: cfgPath, reporter: 'json', fix: true, maxWarnings: -1 })
    expect(after.issues.filter(i => i.ruleId === 'stx/no-inline-dom-access')).toHaveLength(3)
    expect(readFileSync(file, 'utf8')).toBe(STORE)
  })

  /**
   * The native engine is handed only TS/JS files and assumed no `stx` rule
   * could apply to one, so it did not ask for the TypeScript pass that runs
   * this rule: configured globs reported nothing at all through the CLI while
   * every unit test passed. `nativePlan` now goes hybrid for this rule.
   */
  test('the native engine and the TypeScript path report the same findings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-browser-globs-native-'))
    tempDirs.push(dir)
    const storeDir = join(dir, 'resources', 'stores')
    mkdirSync(storeDir, { recursive: true })
    writeFileSync(join(storeDir, 'auth.ts'), STORE, 'utf8')

    const cfgPath = join(dir, 'cfg.json')
    writeFileSync(cfgPath, JSON.stringify({
      lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
      rules: { noDebugger: 'off', noConsole: 'off', indent: 'off', quotes: 'off' },
      pluginRules: {
        'stx/no-inline-dom-access': ['warn', { browserGlobs: [join(dir, 'resources/stores/**/*.ts')] }],
      },
    }), 'utf8')

    const run = async () => {
      const res = await runLintProgrammatic([dir], { config: cfgPath, reporter: 'json', maxWarnings: -1 })
      return res.issues
        .filter(i => i.ruleId === 'stx/no-inline-dom-access')
        .map(i => `${i.line}:${i.column}`)
        .sort()
    }

    const previous = process.env.PICKIER_NATIVE
    try {
      delete process.env.PICKIER_NATIVE
      const withNative = await run()
      process.env.PICKIER_NATIVE = '0'
      const withoutNative = await run()
      expect(withoutNative).toEqual(['3:5', '4:16', '5:5'])
      expect(withNative).toEqual(withoutNative)
    }
    finally {
      if (previous === undefined)
        delete process.env.PICKIER_NATIVE
      else
        process.env.PICKIER_NATIVE = previous
    }
  })

  test('matches relative browserGlobs even when target path crosses a symlinked cwd (e.g. /var vs /private/var)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-browser-globs-cwd-'))
    tempDirs.push(dir)
    const storeDir = join(dir, 'stores')
    mkdirSync(storeDir, { recursive: true })
    const file = join(storeDir, 'app.ts')
    writeFileSync(file, STORE, 'utf8')

    const cfgPath = join(dir, 'cfg.json')
    writeFileSync(cfgPath, JSON.stringify({
      lint: { extensions: ['ts'], reporter: 'json', cache: false, maxWarnings: -1 },
      rules: { noDebugger: 'off', noConsole: 'off', indent: 'off', quotes: 'off' },
      pluginRules: {
        'stx/no-inline-dom-access': ['warn', { browserGlobs: ['stores/**/*.ts'] }],
      },
    }), 'utf8')

    const prevCwd = process.cwd()
    try {
      process.chdir(dir)
      const res = await runLintProgrammatic([file], { config: cfgPath, reporter: 'json', maxWarnings: -1 })
      expect(res.issues.filter(i => i.ruleId === 'stx/no-inline-dom-access')).toHaveLength(3)
    }
    finally {
      process.chdir(prevCwd)
    }
  })
})
