import { describe, expect, it } from 'bun:test'
import { noUnusedVarsRule } from '../../src/rules/general/no-unused-vars'

const ctx = { filePath: 'types.ts', options: {} } as Parameters<typeof noUnusedVarsRule.check>[1]
const unusedParams = (code: string) => noUnusedVarsRule.check(code, ctx).filter(i => i.message.includes('(function parameter)'))

describe('no-unused-vars: constructor types', () => {
  it('does not report parameter names in a constructor type', () => {
    expect(unusedParams('export type ControllerClass = new (...args: any[]) => Record<string, any>\n')).toEqual([])
    expect(unusedParams('export type Maker = abstract new (name: string, size: number) => object\n')).toEqual([])
    expect(unusedParams('function register(make: new (value: string) => object) {\n  return make\n}\n')).toEqual([])
  })

  it('still reports an unused parameter of a real function', () => {
    expect(unusedParams('export const f = (used: number, unused: number) => used\n').map(i => i.message)).toEqual([expect.stringContaining('\'unused\'')])
  })
})
