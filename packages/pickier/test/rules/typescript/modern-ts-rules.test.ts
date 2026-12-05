import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import {
  arrayTypeRule,
  consistentTypeImportsRule,
  noEmptyInterfaceRule,
  noNonNullAssertionRule,
  preferAsConstRule,
} from '../../../src/rules/ts/modern-ts-rules'

const ctx = { filePath: '/test/mod.ts', config: defaultConfig }

describe('modern TypeScript rules', () => {
  test('ts/no-non-null-assertion flags postfix ! while allowing !=, !==, unary !, and definite assignment !:', () => {
    const src = `const name = user!.name
const first = items[0]!
if (!ready && a !== b && c != d) {}
class Box { value!: string }
`
    const issues = noNonNullAssertionRule.check(src, ctx)
    expect(issues).toHaveLength(2)
    expect(issues.map(i => i.line)).toEqual([1, 2])
  })

  test('ts/no-empty-interface flags empty interface but allows extended interface', () => {
    const src = `interface Empty {}\ninterface Ext extends Base {}\ninterface Real { id: string }\n`
    const issues = noEmptyInterfaceRule.check(src, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.message).toContain('Empty')
  })

  test('ts/prefer-as-const detects and fixes redundant literal assertions', () => {
    const src = `const a = 'hello' as 'hello'\nconst b = 42 as 42\nconst c = 'ok' as string\n`
    expect(preferAsConstRule.check(src, ctx)).toHaveLength(2)
    const fixed = preferAsConstRule.fix!(src, ctx)
    expect(fixed).toBe(`const a = 'hello' as const\nconst b = 42 as const\nconst c = 'ok' as string\n`)
    expect(preferAsConstRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('ts/array-type converts Array<T> and ReadonlyArray<T> to T[] / readonly T[] while skipping new Array<T>()', () => {
    const src = `type Names = Array<string>\ntype Ids = ReadonlyArray<number>\nconst list = new Array<string>()\n`
    expect(arrayTypeRule.check(src, ctx)).toHaveLength(2)
    const fixed = arrayTypeRule.fix!(src, ctx)
    expect(fixed).toBe(`type Names = string[]\ntype Ids = readonly number[]\nconst list = new Array<string>()\n`)
    expect(arrayTypeRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('ts/consistent-type-imports converts type-only named imports and preserves runtime value imports', () => {
    const src = `import { User, Config } from './types'
import { createUser } from './users'

export function greet(u: User, cfg: Config): string {
  return createUser(u.name)
}
`
    expect(consistentTypeImportsRule.check(src, ctx)).toHaveLength(1)
    const fixed = consistentTypeImportsRule.fix!(src, ctx)
    expect(fixed).toContain(`import type { User, Config } from './types'`)
    expect(fixed).toContain(`import { createUser } from './users'`)
    expect(consistentTypeImportsRule.check(fixed, ctx)).toHaveLength(0)
  })
})
