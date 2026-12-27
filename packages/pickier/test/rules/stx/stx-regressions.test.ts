import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { parseStx } from '../../../src/rules/stx/_parser'
import { mustacheInterpolationSpacingRule } from '../../../src/rules/stx/template-formatting'
import { noInlineDomAccessRule } from '../../../src/rules/stx/reactivity'
import { noUnusedScriptImportsRule, scriptQuotesRule } from '../../../src/rules/stx/script-blocks'

const ctx = { filePath: 'page.stx', config: defaultConfig }

describe('STX parser & script rule regressions', () => {
  it('a template comment is not output, and nothing inside it is read as markup', () => {
    const src = '{{-- The reader\'s {{ name }} goes in <b>bold --}}\n<p>{{ name }}</p>\n'
    const parsed = parseStx(src)
    expect(parsed.mustaches.map(mustache => mustache.inner)).toEqual([' name '])
    expect(parsed.tokens.filter(token => token.kind === 'open').map(token => token.tagName)).toEqual(['p'])
    expect(mustacheInterpolationSpacingRule.fix!(src, ctx)).toBe(src)
  })

  it('HTML quoted attributes do not treat trailing backslash as quote escape', () => {
    const parsed = parseStx('<input placeholder="C:\\" /><div id="ok">hi</div>')
    const div = parsed.tokens.find(t => t.tagName === 'div')
    expect(div).toBeDefined()
    expect(div?.attributes.find(a => a.name === 'id')?.value).toBe('ok')
  })

  it('stx/no-inline-dom-access preserves trailing inline comments outside replacement', () => {
    const src = '<script>\ndocument.title = \'Home\' // set page title\n</script>\n'
    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toContain('useHead({ title: \'Home\' })')
    expect(fixed).toContain('// set page title')
    expect(fixed).not.toContain('// set page title })')
  })

  it('stx/script-quotes preserves regex literals containing quotes', () => {
    const src = '<script>\nconst re = /"[^"]*"/g\nconst s = "hello"\n</script>\n'
    const fixed = scriptQuotesRule.fix!(src, ctx)
    expect(fixed).toContain('const re = /"[^"]*"/g')
    expect(fixed).toContain('const s = \'hello\'')
  })

  it('stx/no-unused-script-imports keeps $-prefixed imports and cross-script usages', () => {
    const src = [
      '<script>',
      'import { $state, helper } from \'stx\'',
      'const count = $state(0)',
      '</script>',
      '<script>',
      'console.log(helper(count))',
      '</script>',
      '<div>{{ count }}</div>',
      '',
    ].join('\n')
    expect(noUnusedScriptImportsRule.check(src, ctx)).toEqual([])
    expect(noUnusedScriptImportsRule.fix!(src, ctx)).toBe(src)
  })
})
