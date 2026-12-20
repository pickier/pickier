import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { noCondAssignRule } from '../../src/rules/general/no-cond-assign'
import { noDupeKeysRule } from '../../src/rules/general/no-dupe-keys'
import { noIrregularWhitespaceRule } from '../../src/rules/general/no-irregular-whitespace'
import { noSparseArraysRule } from '../../src/rules/general/no-sparse-arrays'
import { noUnsafeNegationRule } from '../../src/rules/general/no-unsafe-negation'
import { preferObjectSpreadRule } from '../../src/rules/general/prefer-object-spread'
import { noExtraBooleanCastRule } from '../../src/rules/quality/no-extra-boolean-cast'
import { noLonelyIfRule } from '../../src/rules/quality/no-lonely-if'
import { noProtoRule } from '../../src/rules/quality/no-proto'
import { noReturnAssignRule } from '../../src/rules/quality/no-return-assign'
import { noUselessConcatRule } from '../../src/rules/quality/no-useless-concat'
import { noUselessEscapeRule } from '../../src/rules/quality/no-useless-escape'
import { noUselessRenameRule } from '../../src/rules/quality/no-useless-rename'
import { noUselessReturnRule } from '../../src/rules/quality/no-useless-return'
import { noVarRule } from '../../src/rules/quality/no-var'
import { commaDangleRule } from '../../src/rules/style/comma-dangle'
import { commaStyleRule } from '../../src/rules/style/comma-style'
import { functionCallSpacingRule } from '../../src/rules/style/function-call-spacing'
import { ifNewlineRule } from '../../src/rules/style/if-newline'
import { keySpacingRule } from '../../src/rules/style/key-spacing'
import { keywordSpacingRule } from '../../src/rules/style/keyword-spacing'
import { newParensRule } from '../../src/rules/style/new-parens'
import { noFloatingDecimalRule } from '../../src/rules/style/no-floating-decimal'
import { noMultiSpaces } from '../../src/rules/style/no-multi-spaces'
import { operatorLinebreakRule } from '../../src/rules/style/operator-linebreak'
import { spaceUnaryOpsRule } from '../../src/rules/style/space-unary-ops'
import { templateTagSpacingRule } from '../../src/rules/style/template-tag-spacing'
import { memberDelimiterStyleRule } from '../../src/rules/ts/member-delimiter-style'
import { arrayTypeRule, consistentTypeImportsRule, preferAsConstRule } from '../../src/rules/ts/modern-ts-rules'
import { noExplicitAnyRule } from '../../src/rules/ts/no-explicit-any'
import { preferNullishCoalescingRule } from '../../src/rules/ts/prefer-nullish-coalescing'
import { preferOptionalChainRule } from '../../src/rules/ts/prefer-optional-chain'
import { typeAnnotationSpacingRule } from '../../src/rules/ts/type-annotation-spacing'
import { typeGenericSpacingRule } from '../../src/rules/ts/type-generic-spacing'
import { typeNamedTupleSpacingRule } from '../../src/rules/ts/type-named-tuple-spacing'

const ctx = { filePath: 'test.ts', config: defaultConfig }

describe('opt-in rule fixers and checks safety regressions', () => {
  it('general/quality fixers produce valid syntax and preserve semantics', () => {
    expect(noUnsafeNegationRule.fix!('if (!x in obj) {}\n', ctx)).toBe('if (!(x in obj)) {}\n')
    expect(noUselessEscapeRule.fix!('const re = /\\//g\nconst t = `\\${x}`\n', ctx)).toBe('const re = /\\//g\nconst t = `\\${x}`\n')
    expect(noUselessReturnRule.check('function f(x: boolean) {\n  if (x) {\n    return\n  }\n  work()\n}\n', ctx)).toEqual([])
    expect(noDupeKeysRule.fix).toBeUndefined()
    expect(noSparseArraysRule.fix!('const [, b, , d] = arr\n', ctx)).toBe('const [, b, , d] = arr\n')
    expect(preferObjectSpreadRule.fix!('const x = Object.assign({}, fn(1, 2))\n', ctx)).toBe('const x = {...fn(1, 2)}\n')
    expect(noIrregularWhitespaceRule.fix!('\uFEFFconst s = "a\u00A0b"\n', ctx)).toBe('const s = "a\u00A0b"\n')
    expect(noExtraBooleanCastRule.fix!('const b = !!val\nconst c = !Boolean(a || b)\n', ctx)).toBe('const b = !!val\nconst c = !(a || b)\n')
    expect(noUselessRenameRule.fix!('interface Foo { string: string }\n', ctx)).toBe('interface Foo { string: string }\n')
    expect(noProtoRule.fix!('obj.__proto__ = p\n', ctx)).toBe('obj.__proto__ = p\n')
    expect(noVarRule.fix!('obj.var = 1\n', ctx)).toBe('obj.var = 1\n')
    expect(noUselessConcatRule.fix!('const x = \'1\' + \'2\' * 3\n', ctx)).toBe('const x = \'1\' + \'2\' * 3\n')
    expect(noLonelyIfRule.fix).toBeUndefined()
    expect(noCondAssignRule.check('if (arr.some(x => x > 1)) {}\n', ctx)).toEqual([])
    expect(noReturnAssignRule.check('const f = () => { return x => x + 1 }\n', ctx)).toEqual([])
  })

  it('TypeScript opt-in fixers preserve runtime code, strings, and expressions', () => {
    expect(consistentTypeImportsRule.check('import { Foo } from \'./foo\'\nconsole.log(Foo)\n', ctx)).toEqual([])
    expect(consistentTypeImportsRule.check('import { Base } from \'./base\'\nclass Sub extends Base {}\n', ctx)).toEqual([])
    expect(arrayTypeRule.fix!('class MyList extends Array<string> {}\n', ctx)).toBe('class MyList extends Array<string> {}\n')
    expect(preferAsConstRule.fix!('const msg = "use \'foo\' as \'foo\'"\n', ctx)).toBe('const msg = "use \'foo\' as \'foo\'"\n')
    expect(typeGenericSpacingRule.fix!('if (a < b && c > d) {}\n', ctx)).toBe('if (a < b && c > d) {}\n')
    expect(typeNamedTupleSpacingRule.fix!('const urls = [\'https://example.com\']\n', ctx)).toBe('const urls = [\'https://example.com\']\n')
    expect(preferNullishCoalescingRule.fix!('if (a || b) {}\nconst x = a || b && c\n', ctx)).toBe('if (a || b) {}\nconst x = a || b && c\n')
    expect(preferOptionalChainRule.fix!('const x = !a && a.b\na && a.b = 1\n', ctx)).toBe('const x = !a && a.b\na && a.b = 1\n')
    expect(noExplicitAnyRule.fix!('const o = { a: any }\nconst s = "type: any"\n', ctx)).toBe('const o = { a: any }\nconst s = "type: any"\n')
    expect(memberDelimiterStyleRule.fix!('const type = {\n  a: 1,\n  b: 2,\n}\n', ctx)).toBe('const type = {\n  a: 1,\n  b: 2,\n}\n')
    expect(typeAnnotationSpacingRule.fix!('const s = \'Note: Failed\'\nconst x = cond ? a:B\n', ctx)).toBe('const s = \'Note: Failed\'\nconst x = cond ? a:B\n')
  })

  it('style opt-in fixers never corrupt blocks, operators, calls, regexes, or TS syntax', () => {
    const blockCode = 'function f() {\n  const x = 1\n}\n'
    expect(commaDangleRule.fix!(blockCode, ctx)).toBe(blockCode)
    expect(operatorLinebreakRule.fix!('i++\nj()\n', ctx)).toBe('i++\nj()\n')
    expect(ifNewlineRule.fix!('if (foo(a)) {\n  bar()\n}\n', ctx)).toBe('if (foo(a)) {\n  bar()\n}\n')
    expect(functionCallSpacingRule.fix!('const x = y as (A | B)\n', ctx)).toBe('const x = y as (A | B)\n')
    expect(spaceUnaryOpsRule.fix!('const x = foo! as string\nmap.delete(k)\n', ctx)).toBe('const x = foo! as string\nmap.delete(k)\n')
    expect(noFloatingDecimalRule.fix!('const id = user1.$id\n', ctx)).toBe('const id = user1.$id\n')
    expect(templateTagSpacingRule.fix!('const x = y as `foo`\n', ctx)).toBe('const x = y as `foo`\n')
    expect(newParensRule.fix!('const m = new Map<string, Array<number>>()\n', ctx)).toBe('const m = new Map<string, Array<number>>()\n')
    expect(keywordSpacingRule.fix!('promise.catch(fn)\n', ctx)).toBe('promise.catch(fn)\n')
    expect(noMultiSpaces.fix!('const re = /foo  bar/\n', ctx)).toBe('const re = /foo  bar/\n')
    expect(commaStyleRule.fix!('const a = [\n  1 // comment\n  , 2\n]\n', ctx)).toBe('const a = [\n  1, // comment\n  2\n]\n')
    expect(keySpacingRule.fix!('// https://example.com\nconst u = `https://example.com`\n', ctx)).toBe('// https://example.com\nconst u = `https://example.com`\n')
  })
})
