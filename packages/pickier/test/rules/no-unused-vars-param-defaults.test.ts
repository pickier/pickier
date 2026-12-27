import { expect, test } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { noUnusedVarsRule } from '../../src/rules/general/no-unused-vars'

const context = { filePath: 'params.ts', options: {}, config: defaultConfig }
const unused = (source: string): string[] =>
  noUnusedVarsRule.check(source, context).map(issue => /'([^']+)'/.exec(issue.message)![1]!)

test('a default inside a destructured parameter is a value, not a parameter', () => {
  for (const source of [
    'export async function teamWith(roles: string[], { terms = true } = {}): Promise<number> {\n  return roles.length + (terms ? 1 : 0)\n}',
    'export function f({ a = \'x\', b = 2 } = {}, [c = false] = []): string {\n  return `${a}${b}${c}`\n}',
    'export function g({ list = [1, 2], map = new Map<string, number>() } = {}): number {\n  return list.length + map.size\n}',
    'export const h = ({ when = Date.now(), label = \'a,b\' } = {}) => `${when}${label}`',
  ]) expect(unused(source)).toEqual([])
})

test('the parameters after a default are still checked', () => {
  expect(unused('export function g(a = new Map<string, number>(), b: number, { c = \'x,y\' } = {}): number {\n  return a.size + c.length\n}')).toEqual(['b'])
  expect(unused('export const h = (x = 1, y = (2 > 1 ? 3 : 4), z = [1, 2]) => x + y')).toEqual(['z'])
  expect(unused('export function k({ used = 1, unused = 2 } = {}): number {\n  return used\n}')).toEqual(['unused'])
})

test('comparisons and arrows in a default do not end it early', () => {
  expect(unused('export function m(limit = 10, check = (n: number) => n >= 0, rest = 0): boolean {\n  return check(rest + limit)\n}')).toEqual([])
})

test('a function type after a default does not swallow the next parameter\'s type', () => {
  expect(unused('export function t(db: number, mode: \'a\' | \'b\' = \'a\', before?: (i: number) => void, tally?: Record<string, number>): number {\n  before?.(1)\n  return db + (mode ? 1 : 0) + (tally ? 1 : 0)\n}')).toEqual([])
  expect(unused('export function u(fn: (x: number) => string, map?: Map<string, number>): number {\n  return map?.size ?? fn(1).length\n}')).toEqual([])
})

test('a property key in a destructured parameter is not a name', () => {
  for (const source of [
    'export const a = ({ wait = sleep, on: { retry = sleep } }) => wait + retry',
    'export function b({ size: width, \'data-id\': id }: { \'size\': number, \'data-id\': string }): string {\n  return id + width\n}',
    'export function c([{ row: [first] }]: Row[], next: { row: number }): number {\n  return first + next.row\n}',
  ]) expect(unused(source)).toEqual([])
  expect(unused('export const d = ({ used: { a, b } }) => a')).toEqual(['b'])
  expect(unused('export function e({ size: width }: { size: number }): number {\n  return 1\n}')).toEqual(['width'])
})
