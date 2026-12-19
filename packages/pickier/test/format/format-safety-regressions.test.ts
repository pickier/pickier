import { describe, expect, it } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../src/config'
import { formatCode, formatImports } from '../../src/format'
import { formatSarif } from '../../src/formatter'
import { runUnified } from '../../src/run'
import pkg from '../../package.json'

describe('formatter safety and corruption regressions', () => {
  it('preserves scientific notation, numeric literal generics, and formats chained operators idempotently in one pass', () => {
    const src = [
      'const a = 1e-5',
      'const b = 1e+10',
      'const c = 2.5E-3',
      'type V = Vec<3>',
      'const sum = x+y+z',
      'const diff = x-y-z',
      'const prod = x*y*z',
      'const quot = x/y/z',
      'const cmp = i<10',
      '',
    ].join('\n')

    const pass1 = formatCode(src, defaultConfig, 'math.ts')
    const pass2 = formatCode(pass1, defaultConfig, 'math.ts')
    expect(pass1).toBe(pass2)
    expect(pass1).toContain('const a = 1e-5')
    expect(pass1).toContain('const b = 1e+10')
    expect(pass1).toContain('const c = 2.5E-3')
    expect(pass1).toContain('type V = Vec<3>')
    expect(pass1).toContain('const sum = x + y + z')
    expect(pass1).toContain('const diff = x - y - z')
    expect(pass1).toContain('const prod = x * y * z')
    expect(pass1).toContain('const quot = x / y / z')
    expect(pass1).toContain('const cmp = i < 10')
  })

  it('keeps package.json bundledDependencies as a sorted array rather than an object', () => {
    const raw = JSON.stringify({
      name: 'demo',
      bundledDependencies: ['pkg-z', 'pkg-a'],
      dependencies: { b: '^1.0.0', a: '^1.0.0' },
    }, null, 2)

    const formatted = formatCode(raw, defaultConfig, 'package.json')
    const parsed = JSON.parse(formatted)
    expect(Array.isArray(parsed.bundledDependencies)).toBe(true)
    expect(parsed.bundledDependencies).toEqual(['pkg-a', 'pkg-z'])
    expect(Object.keys(parsed.dependencies)).toEqual(['a', 'b'])
  })

  it('does not corrupt nested CSS pseudo-class selectors or inline block comment brace depth', () => {
    const css = [
      '/* header */ .card {',
      '  a:hover,',
      '  a:focus {',
      '    color:red;',
      '  }',
      '}',
      '',
    ].join('\n')

    const formatted = formatCode(css, defaultConfig, 'styles.css')
    expect(formatted).toContain('a:hover,')
    expect(formatted).toContain('a:focus {')
    expect(formatted).toContain('color: red;')
  })

  it('never emits hard tabs when formatting YAML with indentStyle tabs', () => {
    const cfg = {
      ...defaultConfig,
      format: { ...defaultConfig.format, indentStyle: 'tabs' as const, indent: 2 },
    }
    const yaml = 'a:\n  b: 1\n'
    const formatted = formatCode(yaml, cfg, 'config.yaml')
    expect(formatted).not.toContain('\t')
  })

  it('protects multi-line template text after mid-line interpolation close and nested template quotes', () => {
    const src = [
      'const s = `hello ${',
      '  foo',
      '} world-here "quoted"`',
      'const nested = `${`inner`} "outer"`',
      'const re = /\\/\\*foo\\*\\//',
      'const after = "convert"',
      '',
    ].join('\n')

    const formatted = formatCode(src, defaultConfig, 'tmpl.ts')
    expect(formatted).toContain('} world-here "quoted"`')
    expect(formatted).toContain('`${`inner`} "outer"`')
    expect(formatted).toContain('const after = \'convert\'')
  })

  it('preserves import attributes, commented import types, side-effect order, $ identifiers, directives, and dedupes value imports', () => {
    const withAttr = 'import \'./a.css\' with { type: \'css\' }\nexport const x = 1\n'
    expect(formatImports(withAttr)).toBe(withAttr)

    const commentedType = 'import type {\n  Foo, // note\n  Bar,\n} from \'./t\'\nexport const x: Foo = 1 as any\n'
    expect(formatImports(commentedType)).toBe(commentedType)

    const sideEffects = 'import \'./polyfill\'\nimport \'./app\'\n\nexport const x = 1\n'
    expect(formatImports(sideEffects)).toBe(sideEffects)

    const dupValue = 'import { a } from \'./x\'\nimport { a, b } from \'./x\'\nexport const y = [a, b]\n'
    expect(formatImports(dupValue)).toContain('import { a, b } from \'./x\'')
    expect(formatImports(dupValue)).not.toContain('a, a')

    const dollarIdent = 'import { $ } from \'bun\'\nexport const run = $\n'
    expect(formatImports(dollarIdent)).toContain('import { $ } from \'bun\'')

    const directive = '\'use client\'\nimport { b } from \'./b\'\nimport { a } from \'./a\'\nexport const x = [a, b]\n'
    const formattedDirective = formatImports(directive)
    expect(formattedDirective.startsWith('\'use client\'\n')).toBe(true)
    expect(formattedDirective.indexOf('./a')).toBeLessThan(formattedDirective.indexOf('./b'))
  })

  it('does not overwrite binary or ignored files on the single-file format fast path', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-fast-path-'))
    try {
      const binFile = join(dir, 'logo.png')
      const original = '\x89PNG\r\n\x1A\nraw   '
      writeFileSync(binFile, original, 'utf8')
      const code = await runUnified([binFile], { mode: 'format', write: true })
      expect(code).toBe(0)
      expect(readFileSync(binFile, 'utf8')).toBe(original)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('uses current package version by default in formatSarif', () => {
    const sarif = JSON.parse(formatSarif([]))
    expect(sarif.runs[0].tool.driver.version).toBe(pkg.version)
  })
})
