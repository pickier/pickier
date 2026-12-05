import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { arrayBracketSpacingRule } from '../../../src/rules/style/array-bracket-spacing'
import { arrowParensRule } from '../../../src/rules/style/arrow-parens'
import { blockSpacingRule } from '../../../src/rules/style/block-spacing'
import { commaSpacingRule } from '../../../src/rules/style/comma-spacing'
import { computedPropertySpacingRule } from '../../../src/rules/style/computed-property-spacing'
import { keywordSpacingRule } from '../../../src/rules/style/keyword-spacing'
import { objectCurlySpacingRule } from '../../../src/rules/style/object-curly-spacing'
import { restSpreadSpacingRule } from '../../../src/rules/style/rest-spread-spacing'
import { semiSpacingRule } from '../../../src/rules/style/semi-spacing'
import { spaceBeforeBlocksRule } from '../../../src/rules/style/space-before-blocks'
import { spaceBeforeFunctionParenRule } from '../../../src/rules/style/space-before-function-paren'
import { spaceInParensRule } from '../../../src/rules/style/space-in-parens'
import { spaceInfixOpsRule } from '../../../src/rules/style/space-infix-ops'
import { spaceUnaryOpsRule } from '../../../src/rules/style/space-unary-ops'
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

describe('lexer-safe style fixers (spacing rules)', () => {
  it('style/comma-spacing preserves CSV strings, comments, and regex quantifiers', () => {
    const input = [
      '// a,b,c',
      'const csv = \'a,b,c\'',
      'const re = /a{1,3}/',
      'const arr = [1 ,2,3]',
      'fn(\'a\',\'b\')',
      '',
    ].join('\n')
    expect(commaSpacingRule.fix!(input, ctx)).toBe([
      '// a,b,c',
      'const csv = \'a,b,c\'',
      'const re = /a{1,3}/',
      'const arr = [1, 2, 3]',
      'fn(\'a\', \'b\')',
      '',
    ].join('\n'))
  })

  it('style/semi-spacing preserves strings, HTML entities, and comments', () => {
    const input = [
      '// a;b',
      'const html = \'a&amp;b;c\'',
      'for (let i = 0 ;i < 10;i++) {}',
      '',
    ].join('\n')
    expect(semiSpacingRule.fix!(input, ctx)).toBe([
      '// a;b',
      'const html = \'a&amp;b;c\'',
      'for (let i = 0; i < 10; i++) {}',
      '',
    ].join('\n'))
  })

  it('style/space-in-parens preserves strings, comments, and multiline parens', () => {
    const input = [
      '// fn( a )',
      'const msg = \'hello ( world )\'',
      'const res = fn( \'hi\', a )',
      'const multi = (\n  a\n)',
      '',
    ].join('\n')
    expect(spaceInParensRule.fix!(input, ctx)).toBe([
      '// fn( a )',
      'const msg = \'hello ( world )\'',
      'const res = fn(\'hi\', a)',
      'const multi = (\n  a\n)',
      '',
    ].join('\n'))
  })

  it('style/array-bracket-spacing preserves strings, comments, regexes, and multiline arrays', () => {
    const input = [
      '// [ 1, 2 ]',
      'const text = \'[ foo ]\'',
      'const re = /[ a ]/',
      'const list = [ \'x\', \'y\' ]',
      'const multi = [\n  1,\n]',
      '',
    ].join('\n')
    expect(arrayBracketSpacingRule.fix!(input, ctx)).toBe([
      '// [ 1, 2 ]',
      'const text = \'[ foo ]\'',
      'const re = /[ a ]/',
      'const list = [\'x\', \'y\']',
      'const multi = [\n  1,\n]',
      '',
    ].join('\n'))
  })

  it('style/space-infix-ops preserves strings, URLs, comments, regexes, and compound assignment operators', () => {
    const input = [
      '// a&&b &&= c',
      'const url = \'https://example.com?a=1&&b=2||c=3\'',
      'const re = /a*=b/',
      'let x = a&&b||c??d',
      'x&&=1',
      'x||=2',
      'x??=3',
      'x**=4',
      'x>>>=1',
      'const kept = y &&= z',
      '',
    ].join('\n')
    expect(spaceInfixOpsRule.fix!(input, ctx)).toBe([
      '// a&&b &&= c',
      'const url = \'https://example.com?a=1&&b=2||c=3\'',
      'const re = /a*=b/',
      'let x = a && b || c ?? d',
      'x &&= 1',
      'x ||= 2',
      'x ??= 3',
      'x **= 4',
      'x >>>= 1',
      'const kept = y &&= z',
      '',
    ].join('\n'))
  })

  it('style/object-curly-spacing preserves template interpolations, strings, comments, and regex quantifiers', () => {
    const input = [
      '// {a: 1}',
      'const txt = \'{a:1}\'',
      'const re = /a{1,3}/',
      'const tpl = `hello \x24{name} and \x24{{a: 1}}`',
      'const obj = {a: \'x\'}',
      '',
    ].join('\n')
    expect(objectCurlySpacingRule.fix!(input, ctx)).toBe([
      '// {a: 1}',
      'const txt = \'{a:1}\'',
      'const re = /a{1,3}/',
      'const tpl = `hello \x24{name} and \x24{{ a: 1 }}`',
      'const obj = { a: \'x\' }',
      '',
    ].join('\n'))
  })

  it('style/block-spacing preserves strings, comments, and regex quantifiers', () => {
    const input = [
      '// {return 1}',
      'const msg = \'Hello {name}\'',
      'const re = /a{1,3}/',
      'function f() {return 1}',
      '',
    ].join('\n')
    expect(blockSpacingRule.fix!(input, ctx)).toBe([
      '// {return 1}',
      'const msg = \'Hello {name}\'',
      'const re = /a{1,3}/',
      'function f() { return 1 }',
      '',
    ].join('\n'))
  })

  it('style/keyword-spacing preserves strings, comments, and regexes', () => {
    const input = [
      '// if(x) {}else {}',
      'const msg = \'for(let i=0)\'',
      'if(ok) {}else {}',
      '',
    ].join('\n')
    expect(keywordSpacingRule.fix!(input, ctx)).toBe([
      '// if(x) {}else {}',
      'const msg = \'for(let i=0)\'',
      'if (ok) {} else {}',
      '',
    ].join('\n'))
  })

  it('style/space-before-blocks preserves strings, comments, and regex quantifiers', () => {
    const input = [
      '// if (a){}',
      'const tpl = \'foo{bar}\'',
      'const re = /a{1,3}/',
      'if (a){ return 1 }',
      '',
    ].join('\n')
    expect(spaceBeforeBlocksRule.fix!(input, ctx)).toBe([
      '// if (a){}',
      'const tpl = \'foo{bar}\'',
      'const re = /a{1,3}/',
      'if (a) { return 1 }',
      '',
    ].join('\n'))
  })

  it('style/space-before-function-paren preserves strings and comments', () => {
    const input = [
      '// function() {}',
      'const doc = \'function foo () {}\'',
      'const fn = function() { return 1 }',
      'function bar () { return 2 }',
      '',
    ].join('\n')
    expect(spaceBeforeFunctionParenRule.fix!(input, ctx)).toBe([
      '// function() {}',
      'const doc = \'function foo () {}\'',
      'const fn = function () { return 1 }',
      'function bar() { return 2 }',
      '',
    ].join('\n'))
  })

  it('style/space-unary-ops preserves punctuation in strings/comments and new.target', () => {
    const input = [
      '// Warning! Do not edit',
      'const greeting = \'Hello! World ~ foo\'',
      'const t = typeof(x)',
      'const neg = ! flag',
      'const bit = ~ mask',
      'const tgt = new.target',
      '',
    ].join('\n')
    expect(spaceUnaryOpsRule.fix!(input, ctx)).toBe([
      '// Warning! Do not edit',
      'const greeting = \'Hello! World ~ foo\'',
      'const t = typeof (x)',
      'const neg = !flag',
      'const bit = ~mask',
      'const tgt = new.target',
      '',
    ].join('\n'))
  })
})
