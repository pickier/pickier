import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { noUnusedVarsRule } from '../../src/rules/general/no-unused-vars'

const context = { filePath: 'pbf.ts', options: {}, config: defaultConfig }

describe('no-unused-vars reads a one-line body that shifts or compares', () => {
  const bodies = [
    'export function zz(n: number): number { return (n << 1) ^ (n >> 31) }',
    'export function cmd(id: number, count: number): number { return (id & 0x7) | (count << 3) }',
    'export function shift(n: number) { return n << 2 }',
    'export function less(a: number, b: number): boolean { return a < b }',
    'export function wrap(items: number[]): Map<string, number> { return new Map(items.map(i => [String(i << 1), i])) }',
  ]
  for (const source of bodies) {
    it(`keeps the parameters of ${source.slice(16, source.indexOf('('))}`, () => {
      expect(noUnusedVarsRule.check(`${source}\n`, context)).toEqual([])
      expect(noUnusedVarsRule.fix!(`${source}\n`, context)).toBe(`${source}\n`)
    })
  }

  it('still reports a parameter the shifting body does not use', () => {
    const issues = noUnusedVarsRule.check('export function cmd(id: number, count: number): number { return id << 3 }\n', context)
    expect(issues).toHaveLength(1)
    expect(issues[0]?.message).toContain("'count'")
  })

  it('still reads a generic return type before the body', () => {
    const source = 'export function pair(a: number, b: number): Promise<{ a: number, b: number }> { return Promise.resolve({ a, b }) }\n'
    expect(noUnusedVarsRule.check(source, context)).toEqual([])
  })
})
