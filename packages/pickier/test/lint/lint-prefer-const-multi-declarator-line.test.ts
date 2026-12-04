import { describe, expect, it } from 'bun:test'
import { preferConstRule as rule } from '../../src/rules/general/prefer-const'

/**
 * A line that declares several names and then reassigns the first:
 *
 *   let map = {}, blocks = {}; try { map = JSON.parse(a); blocks = JSON.parse(b) } catch {}
 *
 * splits into `map = {}` and `blocks = {}; try { map = … } catch {}`. The
 * same-line check only read the declarator's own part, and the whole-file
 * search leaves the declaration line out, so `map` read as never reassigned.
 * Found in the stacks technical-diagrams explainer.
 */
function reported(source: string): string[] {
  return rule.check(source, { filePath: 'input.ts' } as never).map(issue => issue.message)
}

function fix(source: string): string {
  return rule.fix!(source, { filePath: 'input.ts' } as never) as string
}

describe('prefer-const: a later declarator on the same line reassigns an earlier one', () => {
  const source = 'export function read(a: string, b: string) {\n  let map = {}, blocks = {}; try { map = JSON.parse(a); blocks = JSON.parse(b) } catch {}\n  return [map, blocks]\n}\n'

  it('is not reported', () => {
    expect(reported(source)).toEqual([])
  })

  it('is not rewritten by --fix', () => {
    expect(fix(source)).toBe(source)
  })

  it('still reports the declarator nothing reassigns', () => {
    const one = 'export function read(a: string) {\n  let map = {}, blocks = {}; try { map = JSON.parse(a) } catch {}\n  return [map, blocks]\n}\n'
    expect(reported(one)).toEqual([`'blocks' is never reassigned. Use 'const' instead`])
  })
})
