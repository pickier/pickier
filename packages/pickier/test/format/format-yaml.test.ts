import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { formatCode } from '../../src/format'

describe('formatCode for YAML (.yaml / .yml)', () => {
  it('converts leading tabs to spaces and formats commented YAML without stripping comments or blank lines', () => {
    const input = [
      '# CI workflow',
      'name: CI   ',
      'jobs:',
      '\tbuild:',
      '\t\truns-on: ubuntu-latest   ',
      '',
      '',
      '',
      '\t\tsteps:',
      '\t\t\t- name: Test',
      '',
    ].join('\n')

    const formatted = formatCode(input, defaultConfig, '.github/workflows/ci.yml')
    expect(formatted).toBe([
      '# CI workflow',
      'name: CI',
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-latest',
      '',
      '    steps:',
      '      - name: Test',
      '',
    ].join('\n'))
    expect(formatCode(formatted, defaultConfig, '.github/workflows/ci.yml')).toBe(formatted)
  })

  it('canonically formats simple comment-free tabbed YAML via Bun.YAML', () => {
    const input = 'name:  demo\njobs:\n\tbuild:\n\t\truns-on:  ubuntu-latest\n'
    const formatted = formatCode(input, defaultConfig, 'simple.yml')
    expect(formatted).toBe('name: demo\njobs:\n  build:\n    runs-on: ubuntu-latest\n')
    expect(formatCode(formatted, defaultConfig, 'simple.yml')).toBe(formatted)
  })

  it('preserves literal block scalars and quotes verbatim', () => {
    const input = [
      'name: "Keep Double Quotes"',
      'script: |',
      '  echo "hello"',
      '',
      '',
      '  echo "world"',
      '',
    ].join('\n')

    const formatted = formatCode(input, defaultConfig, 'config.yaml')
    expect(formatted).toContain('name: "Keep Double Quotes"')
    expect(formatted).toContain('  echo "hello"\n\n\n  echo "world"')
    expect(formatCode(formatted, defaultConfig, 'config.yaml')).toBe(formatted)
  })
})
