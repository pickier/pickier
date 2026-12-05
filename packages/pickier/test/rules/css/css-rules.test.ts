import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText } from '../../../src/linter'

describe('CSS linting plugin (css/*)', () => {
  it('css/color-hex-case flags uppercase hex and fixes idempotently without touching ID selectors or url()', async () => {
    const css = [
      '#HeaderMain {',
      '  color: #FF00AA;',
      '  background: url("img.svg#GradA") #ABC;',
      '  border-color: #123456;',
      '}',
      '',
    ].join('\n')

    const issues = await lintText(css, defaultConfig, 'app.css')
    const hexIssues = issues.filter(i => i.ruleId === 'css/color-hex-case')
    expect(hexIssues.length).toBe(2)

    const fixed = fixText(css, defaultConfig, 'app.css')
    expect(fixed).toContain('#HeaderMain {')
    expect(fixed).toContain('color: #ff00aa;')
    expect(fixed).toContain('background: url("img.svg#GradA") #abc;')
    expect(fixText(fixed, defaultConfig, 'app.css')).toBe(fixed)
  })

  it('css/zero-unit flags and fixes redundant length units while preserving calc(), custom properties, and 0%', async () => {
    const css = [
      '.box {',
      '  --gap: 0px;',
      '  margin: 0px 10px 0rem 0em;',
      '  width: calc(100% - 0px);',
      '  opacity: 0;',
      '  height: 0%;',
      '  line-height: 0.5rem;',
      '}',
      '',
    ].join('\n')

    const issues = await lintText(css, defaultConfig, 'app.css')
    const zeroIssues = issues.filter(i => i.ruleId === 'css/zero-unit')
    expect(zeroIssues.length).toBe(3)

    const fixed = fixText(css, defaultConfig, 'app.css')
    expect(fixed).toContain('--gap: 0px;')
    expect(fixed).toContain('margin: 0 10px 0 0;')
    expect(fixed).toContain('width: calc(100% - 0px);')
    expect(fixed).toContain('height: 0%;')
    expect(fixed).toContain('line-height: 0.5rem;')
    expect(fixText(fixed, defaultConfig, 'app.css')).toBe(fixed)
  })

  it('css/no-invalid-hex catches malformed hex codes and ignores valid 3/4/6/8-digit colors', async () => {
    const css = [
      '.bad {',
      '  color: #12;',
      '  background: #12345;',
      '  border-color: #ggg;',
      '  outline-color: #fff8;',
      '  fill: #11223344;',
      '}',
      '',
    ].join('\n')

    const issues = await lintText(css, defaultConfig, 'bad.css')
    const invalid = issues.filter(i => i.ruleId === 'css/no-invalid-hex')
    expect(invalid.length).toBe(3)
    expect(invalid.map(i => i.line)).toEqual([2, 3, 4])
  })

  it('css/no-empty-blocks flags empty rules but allows blocks containing comments', async () => {
    const css = [
      '.empty {}',
      '.commented {',
      '  /* intentionally empty */',
      '}',
      '',
    ].join('\n')

    const issues = await lintText(css, defaultConfig, 'blocks.css')
    const empty = issues.filter(i => i.ruleId === 'css/no-empty-blocks')
    expect(empty.length).toBe(1)
    expect(empty[0].line).toBe(1)
  })

  it('css/no-duplicate-properties flags duplicates while allowing modern progressive fallbacks', async () => {
    const css = [
      '.card {',
      '  padding: 8px;',
      '  padding: 12px;',
      '  height: 100vh;',
      '  height: 100dvh;',
      '  color: #000;',
      '  color: oklch(0.2 0 0);',
      '}',
      '',
    ].join('\n')

    const issues = await lintText(css, defaultConfig, 'props.css')
    const dups = issues.filter(i => i.ruleId === 'css/no-duplicate-properties')
    expect(dups.length).toBe(1)
    expect(dups[0].line).toBe(3)
  })

  it('css/no-duplicate-selectors flags repeated selectors in the same scope but allows @media overrides', async () => {
    const css = [
      '.btn { color: red; }',
      '.btn { font-weight: bold; }',
      '@media (min-width: 768px) {',
      '  .btn { padding: 1rem; }',
      '}',
      '',
    ].join('\n')

    const issues = await lintText(css, defaultConfig, 'selectors.css')
    const dups = issues.filter(i => i.ruleId === 'css/no-duplicate-selectors')
    expect(dups.length).toBe(1)
    expect(dups[0].line).toBe(2)
  })

  it('css/no-important is opt-in and flags !important when enabled', async () => {
    const css = '.override { color: red !important; }\n'
    expect((await lintText(css, defaultConfig, 'imp.css')).filter(i => i.ruleId === 'css/no-important')).toHaveLength(0)

    const strictCfg = {
      ...defaultConfig,
      pluginRules: { ...defaultConfig.pluginRules, 'css/no-important': 'warn' as const },
    }
    const issues = await lintText(css, strictCfg, 'imp.css')
    expect(issues.filter(i => i.ruleId === 'css/no-important')).toHaveLength(1)
  })

  it('css/no-trailing-spaces detects and removes trailing whitespace', async () => {
    const css = '.a { color: red; }   \n'
    const issues = await lintText(css, defaultConfig, 'ws.css')
    expect(issues.some(i => i.ruleId === 'css/no-trailing-spaces')).toBe(true)
    expect(fixText(css, defaultConfig, 'ws.css')).toBe('.a { color: red; }\n')
  })
})
