import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText } from '../../../src/linter'

describe('STX HTML hygiene, a11y, security & shorthand rules', () => {
  it('stx/prefer-shorthand-boolean-attribute flags and fixes verbose boolean attributes while preserving components and false', async () => {
    const src = [
      '<button type="button" disabled="true">Save</button>',
      '<input type="checkbox" checked="checked" required="" />',
      '<MyToggle open="true" />',
      '<button type="button" :disabled="isBusy">Go</button>',
      '',
    ].join('\n')

    const issues = await lintText(src, defaultConfig, 'Form.stx')
    const boolIssues = issues.filter(i => i.ruleId === 'stx/prefer-shorthand-boolean-attribute')
    expect(boolIssues.length).toBe(3)

    const fixed = fixText(src, defaultConfig, 'Form.stx')
    expect(fixed).toContain('<button type="button" disabled>')
    expect(fixed).toContain('checked')
    expect(fixed).toContain('required')
    expect(fixed).toContain('open="true"')
    expect(fixed).toContain(':disabled="isBusy"')
    expect(fixText(fixed, defaultConfig, 'Form.stx')).toBe(fixed)
  })

  it('stx/no-script-url catches javascript: and vbscript: URLs', async () => {
    const src = [
      '<a href="javascript:void(0)">Bad</a>',
      '<a href="  JavaScript:alert(1)">Also bad</a>',
      '<a href="/dashboard">Good</a>',
      '',
    ].join('\n')

    const issues = await lintText(src, defaultConfig, 'Nav.stx')
    const scriptUrlIssues = issues.filter(i => i.ruleId === 'stx/no-script-url')
    expect(scriptUrlIssues.length).toBe(2)
    expect(scriptUrlIssues.map(i => i.line)).toEqual([1, 2])
  })

  it('stx/no-deprecated-html-tags flags obsolete tags while allowing PascalCase components', async () => {
    const src = [
      '<center><font color="red">Old</font></center>',
      '<Font weight="bold">Modern Component</Font>',
      '',
    ].join('\n')

    const issues = await lintText(src, defaultConfig, 'Legacy.stx')
    const dep = issues.filter(i => i.ruleId === 'stx/no-deprecated-html-tags')
    expect(dep.length).toBe(2)
  })

  it('stx/require-iframe-title flags iframes missing accessible title', async () => {
    const src = [
      '<iframe src="https://example.com"></iframe>',
      '<iframe src="https://example.com" title="Preview"></iframe>',
      '<iframe src="https://example.com" :title="frameTitle"></iframe>',
      '<iframe src="https://example.com" aria-hidden="true"></iframe>',
      '',
    ].join('\n')

    const issues = await lintText(src, defaultConfig, 'Embed.stx')
    const iframeIssues = issues.filter(i => i.ruleId === 'stx/require-iframe-title')
    expect(iframeIssues.length).toBe(1)
    expect(iframeIssues[0].line).toBe(1)
  })

  it('stx/no-redundant-roles flags and removes redundant ARIA roles while keeping ul role="list"', async () => {
    const src = [
      '<button type="button" role="button">Click</button>',
      '<nav role="navigation"><a href="/">Home</a></nav>',
      '<ul role="list"><li>Item</li></ul>',
      '',
    ].join('\n')

    const issues = await lintText(src, defaultConfig, 'Roles.stx')
    const roleIssues = issues.filter(i => i.ruleId === 'stx/no-redundant-roles')
    expect(roleIssues.length).toBe(2)

    const fixed = fixText(src, defaultConfig, 'Roles.stx')
    expect(fixed).not.toContain('role="button"')
    expect(fixed).not.toContain('role="navigation"')
    expect(fixed).toContain('role="list"')
    expect(fixText(fixed, defaultConfig, 'Roles.stx')).toBe(fixed)
  })

  it('stx/no-void-element-children flags invalid closing tags on void HTML elements', async () => {
    const src = [
      '<img src="/a.png" alt="a"></img>',
      '<br></br>',
      '<img src="/b.png" alt="b" />',
      '',
    ].join('\n')

    const issues = await lintText(src, defaultConfig, 'Void.stx')
    const voidIssues = issues.filter(i => i.ruleId === 'stx/no-void-element-children')
    expect(voidIssues.length).toBe(2)
  })

  it('stx/no-empty-heading flags empty headings while allowing text, interpolations, children, and aria-label', async () => {
    const src = [
      '<h1></h1>',
      '<h2>  <!-- comment only --> </h2>',
      '<h3>{{ title }}</h3>',
      '<h4><span>Child</span></h4>',
      '<h5 aria-label="Section"></h5>',
      '<h6 x-text="heading"></h6>',
      '',
    ].join('\n')

    const issues = await lintText(src, defaultConfig, 'Headings.stx')
    const headingIssues = issues.filter(i => i.ruleId === 'stx/no-empty-heading')
    expect(headingIssues.length).toBe(2)
    expect(headingIssues.map(i => i.line)).toEqual([1, 2])
  })

  it('stx/require-lang-on-html flags <html> without lang and accepts static/dynamic lang', async () => {
    expect((await lintText('<html><body>Hi</body></html>\n', defaultConfig, 'Layout.stx')).some(i => i.ruleId === 'stx/require-lang-on-html')).toBe(true)
    expect((await lintText('<html lang="en"><body>Hi</body></html>\n', defaultConfig, 'Layout.stx')).some(i => i.ruleId === 'stx/require-lang-on-html')).toBe(false)
    expect((await lintText('<html :lang="locale"><body>Hi</body></html>\n', defaultConfig, 'Layout.stx')).some(i => i.ruleId === 'stx/require-lang-on-html')).toBe(false)
  })

  it('stx/no-accesskey and stx/no-obsolete-attributes flag deprecated/a11y attributes on HTML tags', async () => {
    const src = '<table cellpadding="4" bgcolor="#fff"><tr valign="top"><td accesskey="s">Hi</td></tr></table>\n'
    const issues = await lintText(src, defaultConfig, 'Table.stx')
    expect(issues.filter(i => i.ruleId === 'stx/no-obsolete-attributes').length).toBe(3)
    expect(issues.filter(i => i.ruleId === 'stx/no-accesskey').length).toBe(1)
  })

  it('stx/no-duplicate-meta flags repeated meta names while allowing repeatable og:image and media-scoped theme-color', async () => {
    const src = [
      '<meta name="description" content="First" />',
      '<meta name="description" content="Second" />',
      '<meta property="og:image" content="/a.png" />',
      '<meta property="og:image" content="/b.png" />',
      '<meta name="theme-color" content="#000" media="(prefers-color-scheme: dark)" />',
      '<meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)" />',
      '',
    ].join('\n')
    const issues = await lintText(src, defaultConfig, 'Head.stx')
    const dupMeta = issues.filter(i => i.ruleId === 'stx/no-duplicate-meta')
    expect(dupMeta.length).toBe(1)
    expect(dupMeta[0].line).toBe(2)
  })

  it('stx/prefer-loading-lazy is opt-in and auto-fixes images without loading or fetchpriority="high"', async () => {
    const cfg = {
      ...defaultConfig,
      pluginRules: { ...defaultConfig.pluginRules, 'stx/prefer-loading-lazy': 'warn' as const },
    }
    const src = [
      '<img src="/photo.jpg" alt="Photo" />',
      '<img src="/hero.jpg" alt="Hero" fetchpriority="high" />',
      '',
    ].join('\n')
    const issues = await lintText(src, cfg, 'Gallery.stx')
    expect(issues.filter(i => i.ruleId === 'stx/prefer-loading-lazy').length).toBe(1)
    const fixed = fixText(src, cfg, 'Gallery.stx')
    expect(fixed).toContain('loading="lazy"')
    expect(fixText(fixed, cfg, 'Gallery.stx')).toBe(fixed)
  })
})
