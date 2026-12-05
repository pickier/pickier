import type { RuleContext } from '../../../src/types'
import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import {
  noInlineDomAccessRule,
  scriptNoVarRule,
  scriptQuotesRule,
  scriptSortImportsRule,
} from '../../../src/rules/stx/script-blocks'
import {
  stxNoMultipleEmptyLinesRule,
  stxNoTrailingSpacesRule,
} from '../../../src/rules/stx/template-formatting'

const ctx: RuleContext = {
  filePath: '/test/Widget.stx',
  config: defaultConfig,
}

describe('stx embedded <script> quality & style rules', () => {
  test('script-sort-imports detects and fixes unsorted named imports', () => {
    const src = `<script client>\nimport { brandText, brandSubscriptionStatus } from './copy'\n</script>\n\n<p :text="brandText('hi')"></p>\n`
    const issues = scriptSortImportsRule.check(src, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.line).toBe(2)

    const fixed = scriptSortImportsRule.fix!(src, ctx)
    expect(fixed).toContain(`import { brandSubscriptionStatus, brandText } from './copy'`)
    expect(scriptSortImportsRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('script-no-var flags and fixes var declarations inside <script>', () => {
    const src = '<script client>\nvar x = 1\n</script>\n\n<p :text="x"></p>\n'
    expect(scriptNoVarRule.check(src, ctx)).toHaveLength(1)
    const fixed = scriptNoVarRule.fix!(src, ctx)
    expect(fixed).toContain('let x = 1')
    expect(scriptNoVarRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('script-quotes enforces single quotes inside <script> without touching HTML attributes', () => {
    const src = `<script client>\nconst label = "Hello"\nconst keep = "it's ok"\n</script>\n\n<div class="card" :text="label"></div>\n`
    const issues = scriptQuotesRule.check(src, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.line).toBe(2)

    const fixed = scriptQuotesRule.fix!(src, ctx)
    expect(fixed).toContain(`const label = 'Hello'`)
    expect(fixed).toContain(`const keep = "it's ok"`)
    expect(fixed).toContain(`<div class="card" :text="label"></div>`)
    expect(scriptQuotesRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('no-inline-dom-access flags document/window DOM calls in client scripts but skips server scripts', () => {
    const client = `<script client>\nconst el = document.getElementById('app')\nwindow.addEventListener('resize', () => {})\n</script>\n`
    expect(noInlineDomAccessRule.check(client, ctx)).toHaveLength(2)

    const server = `<script server>\nconst note = 'document.getElementById'\n</script>\n`
    expect(noInlineDomAccessRule.check(server, ctx)).toHaveLength(0)
  })
})

describe('stx template whitespace rules', () => {
  test('no-trailing-spaces flags and removes trailing spaces outside <pre>', () => {
    const src = '<div class="card">  \n  <pre>keep   \n  </pre>\n  <p>hi</p>   \n</div>\n'
    const issues = stxNoTrailingSpacesRule.check(src, ctx)
    expect(issues).toHaveLength(2)
    expect(issues.map(i => i.line)).toEqual([1, 4])

    const fixed = stxNoTrailingSpacesRule.fix!(src, ctx)
    expect(fixed).toBe('<div class="card">\n  <pre>keep   \n  </pre>\n  <p>hi</p>\n</div>\n')
    expect(stxNoTrailingSpacesRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('no-multiple-empty-lines collapses repeated blank lines outside <pre>', () => {
    const src = '<script>\nconst a = 1\n</script>\n\n\n\n<div :text="a"></div>\n'
    expect(stxNoMultipleEmptyLinesRule.check(src, ctx)).toHaveLength(1)
    const fixed = stxNoMultipleEmptyLinesRule.fix!(src, ctx)
    expect(fixed).toBe('<script>\nconst a = 1\n</script>\n\n<div :text="a"></div>\n')
    expect(stxNoMultipleEmptyLinesRule.check(fixed, ctx)).toHaveLength(0)
  })
})
