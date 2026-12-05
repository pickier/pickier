import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { useIsNaNRule } from '../../../src/rules/general/use-isnan'
import { noAlertRule } from '../../../src/rules/quality/no-alert'
import { noCallerRule } from '../../../src/rules/quality/no-caller'
import { noEvalRule } from '../../../src/rules/quality/no-eval'
import { noNewWrappersRule } from '../../../src/rules/quality/no-new-wrappers'
import { noProtoRule } from '../../../src/rules/quality/no-proto'
import { noWithRule } from '../../../src/rules/quality/no-with'

const ctx = { filePath: 'sample.ts', config: defaultConfig }

describe('lexer-safe quality rules (no-new-wrappers, no-proto, use-isnan)', () => {
  it('eslint/no-new-wrappers ignores and preserves strings and block comments', () => {
    const input = [
      '/* new String("ignored") */',
      'const doc = \'avoid new Number(1)\'',
      'const s = new String(\'hi\')',
      'const b = new Boolean(true)',
      '',
    ].join('\n')
    const issues = noNewWrappersRule.check(input, ctx)
    expect(issues).toHaveLength(2)
    expect(issues.map(i => i.line)).toEqual([3, 4])

    const fixed = noNewWrappersRule.fix!(input, ctx)
    expect(fixed).toBe([
      '/* new String("ignored") */',
      'const doc = \'avoid new Number(1)\'',
      'const s = String(\'hi\')',
      'const b = Boolean(true)',
      '',
    ].join('\n'))
    expect(noNewWrappersRule.check(fixed, ctx)).toHaveLength(0)
  })

  it('eslint/no-proto ignores and preserves __proto__ in strings and comments', () => {
    const input = [
      '// obj.__proto__',
      'const key = \'obj.__proto__\'',
      'const p = obj.__proto__',
      '',
    ].join('\n')
    const issues = noProtoRule.check(input, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0].line).toBe(3)

    const fixed = noProtoRule.fix!(input, ctx)
    expect(fixed).toBe([
      '// obj.__proto__',
      'const key = \'obj.__proto__\'',
      'const p = Object.getPrototypeOf(obj)',
      '',
    ].join('\n'))
    expect(noProtoRule.check(fixed, ctx)).toHaveLength(0)
  })

  it('eslint/use-isnan ignores and preserves NaN comparisons in strings and comments', () => {
    const input = [
      '// x === NaN',
      'const doc = \'never write x != NaN\'',
      'if (a === NaN || NaN !== b) {}',
      '',
    ].join('\n')
    const issues = useIsNaNRule.check(input, ctx)
    expect(issues).toHaveLength(2)
    expect(issues.every(i => i.line === 3)).toBe(true)

    const fixed = useIsNaNRule.fix!(input, ctx)
    expect(fixed).toBe([
      '// x === NaN',
      'const doc = \'never write x != NaN\'',
      'if (isNaN(a) || !isNaN(b)) {}',
      '',
    ].join('\n'))
    expect(useIsNaNRule.check(fixed, ctx)).toHaveLength(0)
  })

  it('eslint/no-alert, no-eval, no-with, and no-caller ignore strings and block comments', () => {
    const alertSrc = '/* alert(1) */\nconst s = \'confirm(2)\'\nprompt(\'name\')\n'
    expect(noAlertRule.check(alertSrc, ctx)).toHaveLength(1)
    expect(noAlertRule.check(alertSrc, ctx)[0].line).toBe(3)

    const evalSrc = '/* eval(x) */\nconst s = \'eval(y)\'\neval(code)\n'
    expect(noEvalRule.check(evalSrc, ctx)).toHaveLength(1)
    expect(noEvalRule.check(evalSrc, ctx)[0].line).toBe(3)

    const withSrc = '/* with (a) {} */\nconst s = \'with (b) {}\'\nwith (obj) {}\n'
    expect(noWithRule.check(withSrc, ctx)).toHaveLength(1)
    expect(noWithRule.check(withSrc, ctx)[0].line).toBe(3)

    const callerSrc = '/* arguments.caller */\nconst s = \'arguments.callee\'\nconst fn = arguments.callee\n'
    expect(noCallerRule.check(callerSrc, ctx)).toHaveLength(1)
    expect(noCallerRule.check(callerSrc, ctx)[0].line).toBe(3)
  })
})
