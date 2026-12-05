import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { preferGlobalBuffer } from '../../../src/rules/node/prefer-global-buffer'
import { preferGlobalProcess } from '../../../src/rules/node/prefer-global-process'
import { ifNewlineRule } from '../../../src/rules/style/if-newline'

const ctx = { filePath: 'app.ts', config: defaultConfig }

describe('node/prefer-global and style/if-newline auto-fixers', () => {
  it('node/prefer-global/buffer removes solo Buffer imports and preserves sibling imports', () => {
    const solo = 'import { Buffer } from \'node:buffer\'\nexport const buf = Buffer.from(\'hi\')\n'
    const soloFixed = preferGlobalBuffer.fix!(solo, ctx)
    expect(soloFixed).toBe('export const buf = Buffer.from(\'hi\')\n')
    expect(preferGlobalBuffer.check(soloFixed, ctx)).toHaveLength(0)

    const mixed = 'import { Buffer, constants } from \'node:buffer\'\nexport { constants }\n'
    const mixedFixed = preferGlobalBuffer.fix!(mixed, ctx)
    expect(mixedFixed).toBe('import { constants } from \'node:buffer\'\nexport { constants }\n')
    expect(preferGlobalBuffer.check(mixedFixed, ctx)).toHaveLength(0)
  })

  it('node/prefer-global/process removes direct process import and require lines', () => {
    const esm = 'import process from \'node:process\'\nexport const cwd = process.cwd()\n'
    const esmFixed = preferGlobalProcess.fix!(esm, ctx)
    expect(esmFixed).toBe('export const cwd = process.cwd()\n')
    expect(preferGlobalProcess.check(esmFixed, ctx)).toHaveLength(0)

    const cjs = 'const process = require(\'process\')\nexport const pid = process.pid\n'
    const cjsFixed = preferGlobalProcess.fix!(cjs, ctx)
    expect(cjsFixed).toBe('export const pid = process.pid\n')
    expect(preferGlobalProcess.check(cjsFixed, ctx)).toHaveLength(0)
  })

  it('style/if-newline splits single-line braceless if statements onto the next line with configured indent', () => {
    const src = 'function check(x: boolean) {\n  if (x) return 1\n  if (!x) {\n    return 0\n  }\n}\n'
    const fixed = ifNewlineRule.fix!(src, ctx)
    expect(fixed).toBe('function check(x: boolean) {\n  if (x)\n    return 1\n  if (!x) {\n    return 0\n  }\n}\n')
    expect(ifNewlineRule.check(fixed, ctx)).toHaveLength(0)
    expect(ifNewlineRule.fix!(fixed, ctx)).toBe(fixed)
  })
})
