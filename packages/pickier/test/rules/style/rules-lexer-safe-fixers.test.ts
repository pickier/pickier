import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { arrowParensRule } from '../../../src/rules/style/arrow-parens'
import { computedPropertySpacingRule } from '../../../src/rules/style/computed-property-spacing'
import { restSpreadSpacingRule } from '../../../src/rules/style/rest-spread-spacing'
import { templateCurlySpacingRule } from '../../../src/rules/style/template-curly-spacing'
import { wrapIifeRule } from '../../../src/rules/style/wrap-iife'

const ctx = { filePath: 'sample.ts', config: defaultConfig }

describe('lexer-safe style fixers (syntax rules)', () => {
  it('style/rest-spread-spacing preserves ellipsis in strings and comments', () => {
    const input = [
      '// wait... please',
      'const msg = \'Loading... please wait\'',
      'const copy = [... items, ... obj]',
      '',
    ].join('\n')
    expect(restSpreadSpacingRule.fix!(input, ctx)).toBe([
      '// wait... please',
      'const msg = \'Loading... please wait\'',
      'const copy = [...items, ...obj]',
      '',
    ].join('\n'))
  })

  it('style/arrow-parens preserves arrows in strings and comments', () => {
    const input = [
      '// x => x + 1',
      'const doc = \'use item => item.id\'',
      'const fn = x => x + 1',
      '',
    ].join('\n')
    expect(arrowParensRule.fix!(input, ctx)).toBe([
      '// x => x + 1',
      'const doc = \'use item => item.id\'',
      'const fn = (x) => x + 1',
      '',
    ].join('\n'))
  })

  it('style/computed-property-spacing handles string keys and one-sided spaces without corrupting strings or comments', () => {
    const input = [
      '// obj[ key ]',
      'const doc = \'obj[ key ]\'',
      'const a = obj[ key ]',
      'const b = obj[ \'foo\' ]',
      'const c = obj[key ]',
      'const d = obj[ key]',
      '',
    ].join('\n')
    expect(computedPropertySpacingRule.fix!(input, ctx)).toBe([
      '// obj[ key ]',
      'const doc = \'obj[ key ]\'',
      'const a = obj[key]',
      'const b = obj[\'foo\']',
      'const c = obj[key]',
      'const d = obj[key]',
      '',
    ].join('\n'))
  })

  it('style/template-curly-spacing fixes real template interpolations without touching strings, comments, or escaped sequences', () => {
    const input = [
      '// \x24{ foo }',
      'const literal = \'\x24{ bar }\'',
      'const escaped = `\\\x24{ baz }`',
      'const real = `hello \x24{ name } and \x24{ { a: 1 } } and \x24{ x} and \x24{y }`',
      '',
    ].join('\n')
    expect(templateCurlySpacingRule.fix!(input, ctx)).toBe([
      '// \x24{ foo }',
      'const literal = \'\x24{ bar }\'',
      'const escaped = `\\\x24{ baz }`',
      'const real = `hello \x24{name} and \x24{{ a: 1 }} and \x24{x} and \x24{y}`',
      '',
    ].join('\n'))
  })

  it('style/wrap-iife ignores and preserves IIFE snippets in comments and strings', () => {
    const input = [
      '// = function() { return 1 }()',
      'const doc = \'= function() { return 1 }()\'',
      'const val = function() { return 1 }()',
      '',
    ].join('\n')
    const issues = wrapIifeRule.check(input, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0].line).toBe(3)
    expect(wrapIifeRule.fix!(input, ctx)).toBe([
      '// = function() { return 1 }()',
      'const doc = \'= function() { return 1 }()\'',
      'const val = (function() { return 1 })()',
      '',
    ].join('\n'))
  })
})
