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
    expect(fixed).toContain('disabled\n>')
    expect(fixed).toContain('checked\n')
    expect(fixed).toContain('required\n')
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
})
