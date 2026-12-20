export type RuleSeverity = 'off' | 'warn' | 'error'

export interface PickierRulesConfig {
  // linter rules (subset for now)
  noDebugger: RuleSeverity
  noConsole: RuleSeverity
  // Leading whitespace on code lines. On by default ('warn'), for every code
  // file including .css — so a config that lists only one plugin rule still
  // gets this one, and `--fix` still normalizes indentation.
  indent?: RuleSeverity
  // Quote style in code. On by default ('warn').
  quotes?: RuleSeverity
  // Style rules
  curly?: RuleSeverity
  // RegExp best practices
  noUnusedCapturingGroup?: RuleSeverity
  // Disallow assignments in conditional expressions
  noCondAssign?: RuleSeverity
  // Disallow template literal placeholder syntax in regular strings
  noTemplateCurlyInString?: RuleSeverity
}

export interface LintIssue {
  filePath: string
  line: number
  column: number
  ruleId: string
  message: string
  severity: 'warning' | 'error'
  help?: string
}

export type Extension = 'ts' | 'js' | 'mts' | 'mjs' | 'cts' | 'cjs' | 'html' | 'css' | 'json' | 'jsonc' | 'md' | 'yaml' | 'yml' | 'stx' | 'lock' | 'sh' | 'bash' | 'zsh' | 'sql'

export type Reporter = 'stylish' | 'json' | 'compact' | 'github' | 'sarif' | 'summary'

export interface PickierLintConfig {
  extensions: Extension[]
  reporter: Reporter
  cache: boolean
  /** Where the cache lives; `--cache-location` overrides it. */
  cacheLocation?: string
  maxWarnings: number
}

export interface PickierFormatConfig {
  // file extensions to format
  extensions: Extension[]
  // trim trailing whitespace
  trimTrailingWhitespace: boolean
  // maximum number of consecutive blank lines to keep
  maxConsecutiveBlankLines: number
  // final newline policy: 'one' ensures 1; 'two' ensures a blank line + final newline; 'none' ensures no trailing newline
  finalNewline: 'one' | 'two' | 'none'
  // indentation size in spaces per level (when indentStyle is 'spaces') or the visual width of a tab level (when 'tabs')
  indent: number
  // indentation style for code files (ts/js/tsx/jsx)
  indentStyle?: 'spaces' | 'tabs'
  // keep established code indentation while normalizing all other formatting
  preserveCodeIndentation?: boolean
  // preferred quote style for code files (ts/js/tsx/jsx). JSON is always kept as double quotes
  quotes: 'single' | 'double'
  // when true, remove stylistic semicolons at end of statements (for/for-in headers unaffected)
  semi: boolean
  // maximum number of attributes per line on STX/HTML elements & components (default: 3)
  maxAttributesPerLine?: number | {
    singleline?: number | { max?: number }
    multiline?: number | { max?: number }
    max?: number
  }
}

export interface PickierTailwindConfig {
  // Enable Tailwind class ordering rule (pickier/sort-tailwind-classes)
  enabled: boolean
  // Path to tailwind.config.js/ts relative to project root (for future use)
  configPath?: string
  // Additional utility function names to scan for class strings (e.g. ['myTw', 'styles'])
  callees?: string[]
  // Additional HTML attribute names to scan (e.g. ['wrapperClass', 'labelClass'])
  attributes?: string[]
}

export interface PickierConfig {
  verbose: boolean
  ignores: string[]
  lint: PickierLintConfig
  format: PickierFormatConfig
  rules: PickierRulesConfig
  // Tailwind CSS class ordering
  tailwind?: PickierTailwindConfig
  // Plugin system (optional)
  plugins?: Array<PickierPlugin | string>
  // Support both bare rule IDs (preferred) and legacy plugin-prefixed IDs
  pluginRules?: RulesConfigMap
}

// User-facing config type — all fields optional, merged with defaults at runtime
export type PickierOptions = Partial<{
  verbose: boolean
  ignores: string[]
  lint: Partial<PickierLintConfig>
  format: Partial<PickierFormatConfig>
  rules: Partial<PickierRulesConfig>
  tailwind: PickierTailwindConfig
  plugins: Array<PickierPlugin | string>
  pluginRules: RulesConfigMap
}>

// Plugin system types
export type RulesConfigMap = Record<string, RuleSeverity | [RuleSeverity, unknown]>

export interface RuleMeta {
  docs?: string
  recommended?: boolean
  wip?: boolean
  /**
   * This rule edits string CONTENT rather than JavaScript syntax, so its
   * fixes are welcome inside a template literal.
   *
   * A template literal in a source file is usually a program for something
   * else — a shell script, an injected `<script>`, markup — and a fixer that
   * rewrites JS syntax in there is editing another language's source behind
   * the author's back. Fixes landing in template bodies are reverted by
   * default for that reason; a rule that sorts class lists or tidies prose is
   * doing exactly what the author wants there, and sets this to opt out.
   */
  editsStringContent?: boolean
}

export interface RuleContext {
  filePath: string
  config: PickierConfig
  options?: unknown
  /** When true (e.g. `--dry-run`, `--diff`, or in-memory preview), fixers must not write side-effect files to disk. */
  dryRun?: boolean
}

export interface RuleModule {
  meta?: RuleMeta
  check: (content: string, context: RuleContext) => LintIssue[]
  // Optional fixer to automatically transform content.
  // If provided and the rule is enabled (not 'off'), the engine may call it when --fix is used.
  // The fixer should be idempotent and safe to run multiple times.
  fix?: (content: string, context: RuleContext) => string
}

export interface PickierPlugin {
  name: string
  rules: Record<string, RuleModule>
}

// CLI option types (centralized)
export interface LintScanCoverage {
  /** Total candidate files discovered before ignore and extension filtering. */
  discovered: number
  /** Number of files actually scanned/linted. */
  scanned: number
  /** Number of candidate files excluded by ignore rules (excluding node_modules). */
  ignored: number
  /** Number of candidate files excluded by the node_modules guard. */
  ignoredNodeModules: number
  /** Number of candidate files excluded because their extension is not configured. */
  wrongExtension: number
  /** Absolute paths of explicitly requested targets excluded by ignore rules. */
  ignoredExplicitTargets: string[]
  /** Absolute paths of files actually scanned. */
  scannedFiles: string[]
}

export interface LintRunResult {
  exitCode: number
  errors: number
  warnings: number
  issues: LintIssue[]
  coverage: LintScanCoverage
}

export interface LintOptions {
  fix?: boolean
  dryRun?: boolean
  /** Print unified diffs for proposed fixes/formatting without modifying files on disk. */
  diff?: boolean
  maxWarnings?: number
  quiet?: boolean
  /** Override individual rule severities from the CLI or API (e.g. `{ 'no-console': 'off' }`). */
  ruleOverrides?: Record<string, RuleSeverity>
  /** Report unused `disable-next-line` directives as warnings. */
  reportUnusedDisableDirectives?: boolean
  /** Collect and print per-rule execution timing breakdown. */
  timing?: boolean
  reporter?: Reporter
  /** Write formatted report output to a file path instead of stdout (auto-creates parent dirs). */
  outputFile?: string
  config?: string
  ignorePath?: string
  /** Bypass default and configured ignore patterns (e.g. **\/*.test.ts) while keeping ALWAYS_IGNORES directory safety. */
  noIgnore?: boolean
  ext?: string
  cache?: boolean
  /** Where the cache lives (default `.pickiercache` in the working directory). */
  cacheLocation?: string
  verbose?: boolean
  /** @internal Fast path: skip scanning/plugin checks, only apply fixers */
  _formatOnly?: boolean
  /**
   * @internal Plan ids of the rules the native engine ran on these files:
   * lint them with only the remaining plugin rules, each issue tagged with
   * its rule's plan position (see mergeIssues in native.ts).
   */
  _nativeRules?: string[]
}

export interface FormatOptions {
  write?: boolean
  check?: boolean
  /** Print unified diffs for proposed formatting changes without modifying files on disk. */
  diff?: boolean
  config?: string
  ignorePath?: string
  /** Bypass default and configured ignore patterns while keeping ALWAYS_IGNORES directory safety. */
  noIgnore?: boolean
  ext?: string
  verbose?: boolean
}
