import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../src/config'
import { lintNative, nativeBinary, nativeRequest } from '../../src/native'
import { noUnusedVarsRule } from '../../src/rules/general/no-unused-vars'

const context = { filePath: 'regex.ts', options: {}, config: defaultConfig }
const name = (message: string): string => /'([^']+)'/.exec(message)![1]!

// Each source and the names it really leaves unused.
const cases: Array<[string, string[]]> = [
  // The commas in a pattern are not more declarators: `t` and `p` were reported.
  [[
    'export function argon(hash: string): number {',
    '  const match = /^m=(\\d+),t=(\\d+),p=(\\d+)$/.exec(hash)',
    '  return Number(match?.[1])',
    '}',
  ].join('\n'), []],
  // Nor is a bracket in a pattern code: `(` left the depth at 1, so `unused`
  // was never split off and never checked.
  [[
    'export function opens(text: string): boolean {',
    '  const open = /\\(/, unused = 1',
    '  return open.test(text)',
    '}',
  ].join('\n'), ['unused']],
  [[
    'export function listed(text: string): boolean {',
    '  const separator = /[,;]\\s*/gi, other = 2',
    '  return separator.test(text)',
    '}',
  ].join('\n'), ['other']],
  // A division is not a pattern: the comma after it still splits.
  [[
    'export function ratio(total: number, count: number): number {',
    '  const share = total / count, spare = 2',
    '  return share',
    '}',
  ].join('\n'), ['spare']],
]

test('a regex literal in a declaration is one value', () => {
  for (const [source, expected] of cases)
    expect([source, noUnusedVarsRule.check(source, context).map(issue => name(issue.message))]).toEqual([source, expected])
})

test.skipIf(!nativeBinary())('the native engine reads it the same way', () => {
  const directory = mkdtempSync(join(tmpdir(), 'pickier-regex-declarators-'))
  try {
    const files = cases.map(([source], i) => {
      const file = join(directory, `case-${i}.ts`)
      writeFileSync(file, `${source}\n`)
      return file
    })
    const results = lintNative(files, nativeRequest(defaultConfig).request, nativeBinary()!)
    expect(results).not.toBeNull()
    const unused = results!.map(issues => (issues ?? []).filter(issue => issue.ruleId.endsWith('no-unused-vars')).map(issue => name(issue.message)))
    expect(unused).toEqual(cases.map(([, expected]) => expected))
  }
  finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
