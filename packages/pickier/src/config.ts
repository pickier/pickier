import type { PickierConfig } from './types'
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Aliases pickier probes for — bunfig walks them in order until one matches.
// `code-style` is the documented brand alias; `lint` plays nicely with
// project conventions like Stacks's `config/lint.ts`.
const CONFIG_ALIASES = ['code-style', 'lint'] as const

export const defaultConfig: PickierConfig = {
  ignores: [
    '**/node_modules/**',
    '**/.pnpm/**',
    '**/.yarn/**',
    '**/dist/**',
    '**/build/**',
    '**/out/**',
    '**/.output/**',
    '**/.next/**',
    '**/.nuxt/**',
    '**/.vite/**',
    '**/.turbo/**',
    '**/.cache/**',
    '**/coverage/**',
    '**/vendor/**',
    '**/pantry/**',
    '**/zig-pkg/**', // Zig's compiler-managed source dependency cache
    '**/tmp/**',
    '**/.git/**',
    '**/.idea/**',
    '**/.vscode/**',
    '**/.zed/**',
    '**/.cursor/**',
    '**/.claude/**',
    '**/.github/**',
    '**/*.test.ts',
    '**/*.spec.ts',
    // Generated/cache files should not be linted
    '**/.bunpress/**',
    '**/.vitepress/cache/**',
    // Stacks keeps machine-local build state here: the stx bundle cache and
    // route manifest, the migration lock, temp bundles, and the release
    // bundles a deploy packs up. All of it is gitignored and rewritten on
    // boot, and none of it is anybody's code — a lint error inside a vendored
    // release tarball's package.json is one nobody can act on.
    '**/storage/framework/stx/**',
    '**/storage/framework/runtime/**',
    '**/storage/cloud/**',
    // Lock files are auto-generated and should not be linted
    '**/*.lock',
    '**/package-lock.json',
    '**/pnpm-lock.yaml',
  ],
  lint: {
    extensions: ['ts', 'js', 'html', 'css', 'json', 'jsonc', 'md', 'yaml', 'yml', 'stx', 'sh', 'bash', 'zsh', 'sql'],
    reporter: 'stylish',
    cache: false,
    maxWarnings: -1,
  },
  format: {
    extensions: ['ts', 'js', 'html', 'css', 'json', 'jsonc', 'md', 'yaml', 'yml', 'stx', 'sh', 'bash', 'zsh'],
    trimTrailingWhitespace: true,
    maxConsecutiveBlankLines: 1,
    finalNewline: 'one',
    indent: 2,
    indentStyle: 'spaces',
    preserveCodeIndentation: false,
    quotes: 'single',
    semi: false,
    // 3, not 1: at 1 an upgrade reflows nearly every template in an app,
    // and 3 is what matched real STX codebases' own formatters.
    maxAttributesPerLine: 3,
  },
  rules: {
    noDebugger: 'error',
    noConsole: 'warn',
    // `indent` and `quotes` are NOT listed here on purpose, and are still on:
    // each resolves to 'warn' when no config mentions it (see
    // `resolveRuleSeverity` in linter.ts). Setting them here would make
    // `rules.*` win over a project's `pluginRules['style/indent']`, so a
    // config that turns the rule off that way would stop working. They are
    // therefore on for every code file — .css included — which is why `--fix`
    // normalizes indentation in files no plugin rule flagged.
  },
  pluginRules: {
    'style/brace-style': 'warn',
    'style/curly': 'off',
    'style/if-newline': 'off',
    'style/max-statements-per-line': 'warn',
    'pickier/import-dedupe': 'warn',
    'pickier/no-import-node-modules-by-path': 'error',
    'pickier/no-import-dist': 'error',
    'pickier/prefer-const': 'error',
    'pickier/prefer-template': 'warn',
    'pickier/no-unused-vars': 'error',
    'pickier/no-unused-imports': 'error',
    'pickier/sort-tailwind-classes': 'warn',
    'pickier/no-margin-spaced-components': 'warn',
    'pickier/no-handrolled-migrations': ['error', { stacksOnly: true }],
    'pickier/no-inline-route-handlers': ['error', { stacksOnly: true }],
    'pickier/stacks-route-hygiene': ['warn', { stacksOnly: true }],
    'regexp/no-unused-capturing-group': 'error',
    'regexp/no-super-linear-backtracking': 'error',
    'regexp/no-useless-lazy': 'error',
    'ts/no-top-level-await': 'error',
    'ts/member-delimiter-style': 'off',
    'ts/type-annotation-spacing': 'off',
    // Style formatting rules
    'style/comma-dangle': 'off',
    'style/keyword-spacing': 'off',
    'style/arrow-spacing': 'off',
    'style/space-infix-ops': 'off',
    'style/object-curly-spacing': 'off',
    'style/spaced-comment': 'off',
    'style/block-spacing': 'off',
    'style/space-before-blocks': 'off',
    'style/comma-spacing': 'off',
    'style/semi-spacing': 'off',
    'style/rest-spread-spacing': 'off',
    'style/key-spacing': 'off',
    'style/computed-property-spacing': 'off',
    'style/array-bracket-spacing': 'off',
    'style/space-in-parens': 'off',
    'style/template-curly-spacing': 'off',
    'style/space-unary-ops': 'off',
    'style/switch-colon-spacing': 'off',
    'style/arrow-parens': 'off',
    'style/space-before-function-paren': 'off',
    'style/quote-props': 'off',
    'style/no-floating-decimal': 'off',
    'style/new-parens': 'off',
    'style/no-extra-parens': 'off',
    'style/wrap-iife': 'off',
    'style/comma-style': 'off',
    'style/dot-location': 'off',
    'style/operator-linebreak': 'off',
    'style/multiline-ternary': 'off',
    'style/padded-blocks': 'off',
    'style/padding-line-between-statements': 'off',
    'style/lines-between-class-members': 'off',
    'style/no-tabs': 'off',
    'style/no-mixed-spaces-and-tabs': 'off',
    'style/generator-star-spacing': 'off',
    'style/yield-star-spacing': 'off',
    'style/function-call-spacing': 'off',
    'style/template-tag-spacing': 'off',
    'style/no-whitespace-before-property': 'off',
    'style/no-mixed-operators': 'off',
    'style/indent-binary-ops': 'off',
    'ts/type-generic-spacing': 'off',
    'ts/type-named-tuple-spacing': 'off',
    'ts/consistent-type-imports': 'off',
    'ts/no-non-null-assertion': 'off',
    'ts/no-empty-interface': 'off',
    'ts/prefer-as-const': 'off',
    'ts/array-type': 'off',
    // Markdown rules
    'markdown/heading-increment': 'warn',
    'markdown/heading-style': 'warn',
    'markdown/no-missing-space-atx': 'error',
    'markdown/no-multiple-space-atx': 'error',
    'markdown/no-missing-space-closed-atx': 'error',
    'markdown/no-multiple-space-closed-atx': 'error',
    'markdown/blanks-around-headings': 'warn',
    'markdown/heading-start-left': 'warn',
    'markdown/no-duplicate-heading': 'warn',
    'markdown/single-title': 'warn',
    'markdown/no-trailing-punctuation': 'warn',
    'markdown/ul-style': 'warn',
    'markdown/list-indent': 'error',
    'markdown/ul-indent': 'warn',
    'markdown/ol-prefix': 'warn',
    'markdown/list-marker-space': 'error',
    'markdown/blanks-around-lists': 'warn',
    'markdown/no-trailing-spaces': 'error',
    'markdown/no-hard-tabs': 'error',
    'markdown/no-multiple-blanks': 'warn',
    'markdown/no-multiple-space-blockquote': 'error',
    'markdown/no-blanks-blockquote': 'warn',
    'markdown/blanks-around-fences': 'warn',
    'markdown/single-trailing-newline': 'error',
    'markdown/blanks-around-tables': 'warn',
    'markdown/no-reversed-links': 'error',
    'markdown/no-bare-urls': 'warn',
    'markdown/no-space-in-links': 'error',
    'markdown/no-empty-links': 'error',
    'markdown/link-fragments': 'warn',
    'markdown/reference-links-images': 'warn',
    'markdown/link-image-reference-definitions': 'warn',
    'markdown/link-image-style': 'warn',
    'markdown/descriptive-link-text': 'warn',
    'markdown/line-length': 'off',
    'markdown/commands-show-output': 'warn',
    'markdown/fenced-code-language': 'warn',
    'markdown/code-block-style': 'off',
    'markdown/code-fence-style': 'warn',
    'markdown/no-emphasis-as-heading': 'warn',
    'markdown/no-space-in-emphasis': 'warn',
    'markdown/no-space-in-code': 'warn',
    'markdown/emphasis-style': 'warn',
    'markdown/strong-style': 'warn',
    'markdown/no-inline-html': 'off',
    'markdown/hr-style': 'warn',
    'markdown/first-line-heading': 'off',
    'markdown/required-headings': 'off',
    'markdown/proper-names': 'off',
    'markdown/no-alt-text': 'warn',
    'markdown/table-pipe-style': 'warn',
    'markdown/table-column-count': 'warn',
    'markdown/table-column-style': 'warn',
    // Lockfile security rules
    'lockfile/validate-host': ['warn', { allowedHosts: ['npm', 'yarn'] }],
    'lockfile/validate-https': 'error',
    'lockfile/validate-integrity': ['warn', { requiredAlgorithm: 'sha512' }],
    'lockfile/validate-package-names': 'error',
    'lockfile/validate-scheme': ['error', { allowedSchemes: ['https:', 'git+https:', 'git+ssh:'] }],
    // publint package.json validation rules
    'publint/exports-types-should-be-first': 'error',
    'publint/exports-default-should-be-last': 'error',
    'publint/exports-module-should-precede-require': 'error',
    'publint/exports-value-invalid': 'error',
    'publint/imports-key-invalid': 'error',
    'publint/imports-value-invalid': 'error',
    'publint/imports-default-should-be-last': 'error',
    'publint/imports-module-should-precede-require': 'error',
    'publint/use-type': 'warn',
    'publint/deprecated-field-jsnext': 'warn',
    'publint/field-invalid-value-type': 'error',
    'publint/local-dependency': 'error',
    'publint/has-module-but-no-exports': 'warn',
    'publint/exports-missing-root-entrypoint': 'warn',
    'publint/exports-fallback-array-use': 'warn',
    'publint/file-does-not-exist': 'warn',
    'publint/file-invalid-format': 'warn',
    'publint/module-should-be-esm': 'error',
    'publint/bin-file-not-executable': 'error',
    'publint/exports-module-should-be-esm': 'error',
    // Shell script rules
    'shell/command-substitution': 'error',
    'shell/quote-variables': 'warn',
    'shell/no-cd-without-check': 'warn',
    'shell/no-eval': 'error',
    'shell/no-useless-cat': 'warn',
    'shell/shebang': 'warn',
    'shell/indent': 'warn',
    'shell/function-style': 'warn',
    'shell/operator-spacing': 'warn',
    'shell/keyword-spacing': 'warn',
    'shell/no-trailing-semicolons': 'warn',
    'shell/no-trailing-whitespace': 'error',
    'shell/prefer-double-brackets': 'warn',
    'shell/set-options': 'off',
    'shell/prefer-printf': 'warn',
    'shell/consistent-case-terminators': 'warn',
    'shell/no-broken-redirect': 'error',
    'shell/heredoc-indent': 'warn',
    'shell/no-ls-parsing': 'warn',
    'shell/no-variable-in-single-quotes': 'warn',
    'shell/no-exit-in-subshell': 'warn',
    // STX template & component rules
    'stx/padding-line-between-blocks': 'warn',
    'stx/element-newline': 'warn',
    'stx/no-spaces-around-equal-signs-in-attribute': 'warn',
    'stx/no-multi-spaces': 'warn',
    'stx/attribute-quotes': 'warn',
    'stx/attributes-order': 'off',
    'stx/max-attributes-per-line': 'warn',
    'stx/first-attribute-linebreak': 'warn',
    'stx/html-closing-bracket-newline': 'warn',
    'stx/html-closing-bracket-spacing': 'warn',
    'stx/html-self-closing': 'warn',
    'stx/mustache-interpolation-spacing': 'warn',
    'stx/no-useless-mustaches': 'warn',
    'stx/no-duplicate-class': 'warn',
    'stx/no-empty-attribute': 'warn',
    'stx/prefer-shorthand-boolean-attribute': 'warn',
    'stx/consistent-directive-style': 'warn',
    'stx/html-comment-content-spacing': 'warn',
    'stx/no-trailing-spaces': 'warn',
    'stx/no-multiple-empty-lines': 'warn',
    'stx/html-indent': 'warn',
    'stx/require-for-key': 'error',
    'stx/no-duplicate-attributes': 'error',
    'stx/no-duplicate-id': 'error',
    'stx/no-unclosed-tags': 'error',
    'stx/no-use-if-with-for': 'warn',
    'stx/no-empty-block': 'warn',
    'stx/component-name-casing': 'warn',
    'stx/no-lone-template': 'warn',
    'stx/no-textarea-mustache': 'warn',
    'stx/prefer-button-type': 'warn',
    'stx/no-target-blank': 'warn',
    'stx/require-img-alt': 'warn',
    'stx/no-aria-hidden-on-focusable': 'error',
    'stx/no-nested-interactive': 'error',
    'stx/no-positive-tabindex': 'warn',
    'stx/no-script-url': 'error',
    'stx/no-deprecated-html-tags': 'warn',
    'stx/require-iframe-title': 'warn',
    'stx/no-redundant-roles': 'warn',
    'stx/no-void-element-children': 'error',
    'stx/no-empty-heading': 'warn',
    'stx/require-lang-on-html': 'warn',
    'stx/no-accesskey': 'warn',
    'stx/no-obsolete-attributes': 'warn',
    'stx/no-duplicate-meta': 'warn',
    'stx/prefer-loading-lazy': 'off',
    'stx/valid-else': 'error',
    'stx/no-dupe-else-if': 'error',
    'stx/no-autofocus': 'off',
    'stx/no-static-inline-styles': 'off',
    'stx/no-unsafe-raw-html': 'off',
    'stx/script-no-var': 'error',
    'stx/script-prefer-const': 'warn',
    'stx/script-quotes': 'warn',
    'stx/script-sort-imports': 'warn',
    'stx/script-imports': 'error',
    'stx/no-unused-script-imports': 'warn',
    // Checks the client `<script>` blocks of `.stx` files. To check
    // browser-side `.ts` modules too — stores, composables — give it the
    // globs, which are lint-only (never auto-fixed):
    //   'stx/no-inline-dom-access': ['warn', { browserGlobs: ['resources/stores/**/*.ts'] }]
    'stx/no-inline-dom-access': 'warn',
    // CSS stylesheet rules
    'css/no-trailing-spaces': 'warn',
    'css/color-hex-case': 'warn',
    'css/zero-unit': 'warn',
    'css/no-invalid-hex': 'error',
    'css/no-empty-blocks': 'warn',
    'css/no-duplicate-properties': 'warn',
    'css/no-duplicate-selectors': 'warn',
    'css/no-important': 'off',
    // JSON / JSONC validation rules
    'json/no-trailing-comma': 'error',
    'json/no-comments': 'error',
    'json/no-duplicate-keys': 'error',
    'json/valid-json': 'error',
    'json/sort-keys': 'off',
    // YAML validation rules
    'yaml/no-tabs': 'error',
    'yaml/no-trailing-spaces': 'warn',
    'yaml/no-duplicate-keys': 'error',
    'yaml/valid-yaml': 'error',
    // Security rules (opt-in)
    'security/no-hardcoded-secrets': 'off',
    'security/no-inner-html': 'off',
    'security/no-document-write': 'off',
    'security/no-implied-eval': 'off',
    // Spell-check rules (requires optional ts-spell-check dependency)
    'spell/check': 'off',
    'spell/check-comments': 'off',
    'spell/check-markdown': 'off',
  },
  verbose: true,
}

// Env vars pickier reads itself at runtime. bunfig maps other `PICKIER_*`
// vars onto config keys (`PICKIER_VERBOSE` -> `verbose`), so any var outside
// this list means bunfig has something to apply.
const RUNTIME_ENV = new Set([
  'PICKIER_CONCURRENCY',
  'PICKIER_DIAGNOSTICS',
  'PICKIER_FAIL_ON_WARNINGS',
  'PICKIER_NATIVE',
  'PICKIER_NATIVE_BINARY',
  'PICKIER_TIMING',
  'PICKIER_NO_AUTO_CONFIG',
  'PICKIER_RULE_TIMEOUT_MS',
  'PICKIER_TIMEOUT_MS',
  'PICKIER_TRACE',
  'PICKIER_WORKERS',
])

// A file bunfig could load. It tries names built only from `config`, the
// config name and its aliases - `pickier.config`, `.lint`, `config`,
// `pickier.code-style.config` and so on - with a script or JSON extension.
// This accepts any name made of those words, a superset of its list, and
// ignores case for case-insensitive file systems. `eslint.config.js` and
// `.markdownlint.jsonc` are not among them.
const RE_CONFIG_FILE = /^\.?(?:pickier|code-style|lint|config)(?:\.(?:pickier|code-style|lint|config))*\.(?:ts|js|mjs|cjs|mts|cts|json|jsonc)$/i
// Exact basenames (without extension) that bunfig searches for `name: 'pickier'` + `CONFIG_ALIASES`.
const BUNFIG_EXACT_BASENAMES = new Set([
  'config',
  '.config',
  'pickier',
  '.pickier',
  'pickier.config',
  '.pickier.config',
  ...CONFIG_ALIASES.flatMap(a => [a, `.${a}`, `${a}.config`, `.${a}.config`, `pickier.${a}.config`, `.pickier.${a}.config`]),
])
const DIRECT_LOAD_EXTS = new Set(['.ts', '.js', '.mjs', '.cjs', '.mts', '.cts', '.json'])
// The package.json keys bunfig reads the config from.
const PACKAGE_KEYS = new Set(['pickier', ...CONFIG_ALIASES])

type FastConfigDiscovery =
  | { kind: 'none' }
  | { kind: 'file', path: string, isJson: boolean }
  | { kind: 'bunfig' }

function deepMergeConfig(base: any, over: any): any {
  if (over === undefined)
    return base
  if (over === null || typeof over !== 'object' || Array.isArray(over))
    return over
  if (base === null || typeof base !== 'object' || Array.isArray(base))
    return over
  const out: Record<string, any> = { ...base }
  for (const k of Object.keys(over)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype')
      continue
    out[k] = deepMergeConfig(base[k], over[k])
  }
  return out
}

/**
 * Inspect whether bunfig could find any configuration at all, and when there is
 * a single unambiguous local config file (no env overrides, no package.json
 * config block, no competing config files), return it for direct loading.
 *
 * bunfig pulls in `node:crypto` and Node streams and probes ~200 paths (~20ms
 * per CLI run). Fast-pathing the common single-file case preserves identical
 * merge semantics while avoiding bunfig startup overhead.
 */
function discoverConfigFast(cwd: string): FastConfigDiscovery {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('PICKIER_') && !RUNTIME_ENV.has(key))
      return { kind: 'bunfig' }
  }

  let pkgHasConfig = false
  try {
    const raw = readFileSync(join(cwd, 'package.json'), 'utf8')
    const pkg = JSON.parse(raw)
    if (pkg !== null && typeof pkg === 'object' && Object.keys(pkg).some(k => PACKAGE_KEYS.has(k)))
      pkgHasConfig = true
  }
  catch (err: any) {
    if (err?.code !== 'ENOENT')
      return { kind: 'bunfig' }
  }
  if (pkgHasConfig)
    return { kind: 'bunfig' }

  const home = homedir()
  const localDirs = [cwd, join(cwd, 'config'), join(cwd, '.config')]
  const homeDirs = [join(home, '.config', 'pickier'), join(home, '.config'), home]
  let singleMatch: { path: string, name: string, isLocal: boolean } | null = null

  for (let d = 0; d < localDirs.length + homeDirs.length; d++) {
    const isLocal = d < localDirs.length
    const dir = isLocal ? localDirs[d] : homeDirs[d - localDirs.length]
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    }
    catch {
      continue
    }
    for (const e of entries) {
      if (e.isDirectory())
        continue
      if (RE_CONFIG_FILE.test(e.name)) {
        if (singleMatch !== null)
          return { kind: 'bunfig' }
        singleMatch = { path: join(dir, e.name), name: e.name, isLocal }
      }
    }
  }

  if (singleMatch === null)
    return { kind: 'none' }

  if (!singleMatch.isLocal)
    return { kind: 'bunfig' }

  const dotIdx = singleMatch.name.lastIndexOf('.')
  if (dotIdx <= 0)
    return { kind: 'bunfig' }
  const stem = singleMatch.name.slice(0, dotIdx)
  const ext = singleMatch.name.slice(dotIdx).toLowerCase()
  if (!BUNFIG_EXACT_BASENAMES.has(stem) || !DIRECT_LOAD_EXTS.has(ext))
    return { kind: 'bunfig' }

  return { kind: 'file', path: singleMatch.path, isJson: ext === '.json' }
}

// Lazy-loaded config cached per working directory (enables bun --compile and multi-cwd hosts)
const _configByCwd = new Map<string, PickierConfig>()

/** Clear the cached auto-discovered config (used when switching directories or reloading config). */
export function resetConfigCache(cwd?: string): void {
  if (cwd !== undefined)
    _configByCwd.delete(cwd)
  else
    _configByCwd.clear()
}

export async function getConfig(): Promise<PickierConfig> {
  const cwd = process.cwd()
  const cached = _configByCwd.get(cwd)
  if (cached)
    return cached

  let resolved: PickierConfig | null = null
  const found = discoverConfigFast(cwd)
  if (found.kind === 'none') {
    resolved = defaultConfig
  }
  else if (found.kind === 'file') {
    try {
      let raw: unknown
      if (found.isJson) {
        raw = JSON.parse(readFileSync(found.path, 'utf8'))
      }
      else {
        const mod = await import(pathToFileURL(found.path).href)
        raw = mod?.default ?? mod
      }
      if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
        resolved = deepMergeConfig(defaultConfig, raw) as PickierConfig
      }
    }
    catch {
      // Fall through to bunfig on any unexpected direct-load issue
    }
  }
  if (!resolved) {
    const { loadConfig } = await import('bunfig')
    resolved = await loadConfig({
      name: 'pickier',
      alias: [...CONFIG_ALIASES],
      defaultConfig,
    })
  }
  _configByCwd.set(cwd, resolved)
  return resolved
}

// For backwards compatibility - synchronous access with default fallback
export const config: PickierConfig = defaultConfig
