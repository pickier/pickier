import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { cssNoDuplicatePropertiesRule, cssNoImportantRule, cssZeroUnitRule } from '../../src/rules/css'
import { jsonNoDuplicateKeysRule, jsonNoTrailingCommaRule, jsonSortKeysRule } from '../../src/rules/json'
import { detectLockfileType, extractIntegrityType, extractPackageNameFromUrl, isLockfileContent, parseLockfile } from '../../src/rules/lockfile/parser'
import { validateHost } from '../../src/rules/lockfile/validate-host'
import { validateIntegrity } from '../../src/rules/lockfile/validate-integrity'
import { fieldInvalidValueType } from '../../src/rules/publint/field-invalid-value-type'
import { fileDoesNotExist } from '../../src/rules/publint/file-does-not-exist'
import { fileInvalidFormat } from '../../src/rules/publint/file-invalid-format'
import { getCodeFormat } from '../../src/rules/publint/utils'
import { validYamlRule, yamlNoDuplicateKeysRule, yamlNoTrailingSpacesRule } from '../../src/rules/yaml'

describe('domain plugin regressions (publint, lockfile, css, json, yaml)', () => {
  it('publint: flags missing root-level files and respects nested package.json type', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-publint-reg-'))
    try {
      const pkgPath = join(dir, 'package.json')
      const pkgJson = JSON.stringify({
        name: 'demo',
        version: '1.0.0',
        type: 'module',
        main: './missing.js',
        bin: ['not-an-array'],
      }, null, 2)
      writeFileSync(pkgPath, pkgJson)

      const missingIssues = fileDoesNotExist.check(pkgJson, { filePath: pkgPath, config: defaultConfig })
      expect(missingIssues.length).toBe(1)
      expect(missingIssues[0]!.message).toContain('./missing.js')

      const typeIssues = fieldInvalidValueType.check(pkgJson, { filePath: pkgPath, config: defaultConfig })
      expect(typeIssues.length).toBe(1)
      expect(typeIssues[0]!.message).toContain('array')

      // Nested dist/cjs/package.json overrides "type": "commonjs"
      mkdirSync(join(dir, 'dist', 'cjs'), { recursive: true })
      writeFileSync(join(dir, 'dist', 'cjs', 'package.json'), JSON.stringify({ type: 'commonjs' }))
      writeFileSync(join(dir, 'dist', 'cjs', 'index.js'), 'module.exports = { ok: true }\n')

      const dualPkg = JSON.stringify({
        name: 'demo',
        version: '1.0.0',
        type: 'module',
        exports: { '.': { require: './dist/cjs/index.js' } },
      }, null, 2)
      writeFileSync(pkgPath, dualPkg)
      expect(fileInvalidFormat.check(dualPkg, { filePath: pkgPath, config: defaultConfig })).toEqual([])
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('publint: getCodeFormat handles URLs in strings, export class, and escaped module.exports', () => {
    expect(getCodeFormat('const u = "https://example.com"; export class Foo {}')).toBe('ESM')
    expect(getCodeFormat('const moduleXexports = 1')).toBe('unknown')
  })

  it('lockfile: parses JSONC bun.lock, Windows paths, nested npm deps, CRLF yarn.lock, and flags weak/bad hashes', () => {
    expect(detectLockfileType('C:\\repo\\bun.lock')).toBe('bun')

    const bunLock = `{
  "lockfileVersion": 1,
  "packages": {
    "lodash": ["lodash@4.17.21", "https://REGISTRY.NPMJS.ORG/lodash/-/lodash-4.17.21.tgz", {}, "sha512-abc",],
  },
}`
    expect(isLockfileContent(bunLock, 'bun.lock')).toBe(true)
    const parsedBun = parseLockfile(bunLock, 'bun.lock')
    expect(parsedBun?.packages.get('lodash')?.name).toBe('lodash')
    // Case-insensitive host match
    expect(validateHost.check(bunLock, { filePath: 'bun.lock', config: defaultConfig })).toEqual([])

    const npmLock = JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': { name: 'root' },
        'node_modules/a/node_modules/@scope/b': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/@scope%2fb/-/b-1.0.0.tgz',
          integrity: 'md5-deadbeef',
        },
      },
    })
    const parsedNpm = parseLockfile(npmLock, 'package-lock.json')
    expect(parsedNpm?.packages.get('node_modules/a/node_modules/@scope/b')?.name).toBe('@scope/b')
    expect(extractPackageNameFromUrl('https://registry.npmjs.org/@scope%2fb/-/b-1.0.0.tgz')).toBe('@scope/b')
    expect(extractIntegrityType('MD5-abc')).toBe('md5')

    const intIssues = validateIntegrity.check(npmLock, { filePath: 'package-lock.json', config: defaultConfig })
    expect(intIssues.length).toBe(1)

    const crlfYarn = '# yarn lockfile v1\r\n\r\nlodash@^4.17.21:\r\n  version "4.17.21"\r\n  resolved "https://registry.yarnpkg.com/lodash/-/lodash-4.17.21.tgz"\r\n  integrity sha512-ok\r\n'
    expect(parseLockfile(crlfYarn, 'yarn.lock')?.packages.size).toBe(1)
  })

  it('css: handles calc() closing, @property zero-unit, ! important spacing, and @font-face fallbacks', () => {
    const css = [
      '@property --x { syntax: "<length>"; initial-value: 0px; inherits: false; }',
      '@font-face { font-family: A; src: url(a.eot); src: url(a.woff2); }',
      '.a { transform: calc(10px) translateX(0px); color: red ! important; }',
    ].join('\n')
    const ctx = { filePath: 'app.css', config: defaultConfig }

    const zeroIssues = cssZeroUnitRule.check(css, ctx)
    expect(zeroIssues.length).toBe(1)
    expect(zeroIssues[0]!.line).toBe(3)

    expect(cssNoDuplicatePropertiesRule.check(css, ctx)).toEqual([])

    const impIssues = cssNoImportantRule.check(css, ctx)
    expect(impIssues.length).toBe(1)
  })

  it('json: skips comments before colons/braces and sorts keys deterministically preserving CRLF & tabs', () => {
    const dupJsonc = '{\n  "a" /* c */ : 1,\n  "a": 2\n}\n'
    expect(jsonNoDuplicateKeysRule.check(dupJsonc, { filePath: 'a.jsonc', config: defaultConfig }).length).toBe(1)

    const trailingJson = '{\n  "a": 1, /* trailing */\n}\n'
    expect(jsonNoTrailingCommaRule.check(trailingJson, { filePath: 'a.json', config: defaultConfig }).length).toBe(1)

    const unsorted = '{\r\n\t"z": 1,\r\n\t"a": 2\r\n}\r\n'
    const tabConfig = { ...defaultConfig, format: { ...defaultConfig.format, indentStyle: 'tabs' as const } }
    const fixed = jsonSortKeysRule.fix!(unsorted, { filePath: 'a.json', config: tabConfig })
    expect(fixed).toBe('{\r\n\t"a": 2,\r\n\t"z": 1\r\n}\r\n')
  })

  it('yaml: handles CRLF trailing spaces, block scalars in sequences, and GitHub Actions ${{ }}', () => {
    const crlfYaml = 'name: test   \r\non: push\r\n'
    const tsIssues = yamlNoTrailingSpacesRule.check(crlfYaml, { filePath: 'ci.yml', config: defaultConfig })
    expect(tsIssues.length).toBe(1)
    expect(yamlNoTrailingSpacesRule.fix!(crlfYaml, { filePath: 'ci.yml', config: defaultConfig })).toBe('name: test\r\non: push\r\n')

    const seqBlock = 'steps:\n  - run: |2-\n      echo hi\n    name: a\n    name: b\n'
    const dupIssues = yamlNoDuplicateKeysRule.check(seqBlock, { filePath: 'ci.yml', config: defaultConfig })
    expect(dupIssues.length).toBe(1)

    const brokenGha = 'name: ci\njobs:\n  build:\n    if: ${{ github.ref == "refs/heads/main" }}\n    steps: [unclosed\n'
    const yamlIssues = validYamlRule.check(brokenGha, { filePath: '.github/workflows/ci.yml', config: defaultConfig })
    expect(yamlIssues.length).toBe(1)
  })
})
