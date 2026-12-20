import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { formatCode } from '../../src/format'
import { fixText } from '../../src/linter'
import { noUndefRule } from '../../src/rules/general/no-undef'
import { noLonelyIfRule } from '../../src/rules/quality/no-lonely-if'
import { noUselessEscapeRule } from '../../src/rules/quality/no-useless-escape'

const transpiler = new Bun.Transpiler({ loader: 'ts' })

const SAMPLES: Array<{ name: string, filePath: string, content: string, isTs?: boolean }> = [
  {
    name: 'TypeScript with imports, regex, scientific notation, and quotes',
    filePath: 'sample.ts',
    isTs: true,
    content: [
      'import { b, a } from "pkg"',
      'import { a as aDup } from "pkg"',
      'export const sci = 1e-5 + 2E+3',
      'export const re = /"hello"\\s+/g',
      'export function run(input: string): string {',
      '  let msg = "hello world"',
      '  if (input === "ok") {',
      '    return `${msg}: ${a} ${b} ${aDup}`',
      '  }',
      '  return re.test(input) ? msg : ""',
      '}',
      '',
    ].join('\n'),
  },
  {
    name: 'Markdown with frontmatter, fences, headings, and lists',
    filePath: 'README.md',
    content: [
      '---',
      'title: Demo',
      '---',
      '',
      '# Title   ',
      '',
      'Visit https://example.com for details.',
      '',
      '```ts',
      'const x = "keep inside fence";',
      '```',
      '',
      '1. First',
      '2. Second',
      '',
    ].join('\n'),
  },
  {
    name: 'Shell script with heredoc, operators, and brackets',
    filePath: 'deploy.sh',
    content: [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'if [ "$ENV" = "prod" ]; then',
      '  echo "deploying";',
      'fi',
      'cat <<\'EOF\'',
      'raw $VAR [ not rewritten ]',
      'EOF',
      '',
    ].join('\n'),
  },
  {
    name: 'STX component with client script and attributes',
    filePath: 'Card.stx',
    content: [
      '<script client>',
      'import { b, a } from "stx"',
      'const label = "Click"',
      'document.title = "Home" // keep comment',
      'console.log(a, b, label)',
      '</script>',
      '<div class="" placeholder="C:\\">',
      '  <p>Hello</p>   ',
      '</div>',
      '',
    ].join('\n'),
  },
  {
    name: 'JSON object',
    filePath: 'data.json',
    content: '{\n  "z": 1,\n  "a": [1, 2],\n}\n',
  },
  {
    name: 'YAML workflow',
    filePath: 'ci.yml',
    content: 'name: ci   \non:\n  push:\n    branches:\n      - main\n',
  },
  {
    name: 'CSS stylesheet with @property and zero units',
    filePath: 'styles.css',
    content: '@property --x { initial-value: 0px; }\n.box { margin: 0px; color: #AABBCC; }   \n',
  },
]

describe('fixer & formatter idempotency and syntax preservation', () => {
  for (const sample of SAMPLES) {
    it(`fixText and formatCode are idempotent on ${sample.name}`, () => {
      const fixed1 = fixText(sample.content, defaultConfig, sample.filePath)
      const fixed2 = fixText(fixed1, defaultConfig, sample.filePath)
      expect(fixed2).toBe(fixed1)

      const fmt1 = formatCode(fixed1, defaultConfig, sample.filePath)
      const fmt2 = formatCode(fmt1, defaultConfig, sample.filePath)
      expect(fmt2).toBe(fmt1)

      if (sample.isTs) {
        // Ensure fixed & formatted TS remains syntactically valid
        expect(() => transpiler.transformSync(fmt1)).not.toThrow()
      }
    })
  }
})

describe('previously untested rule coverage', () => {
  it('general/no-undef runs without throwing and returns LintIssue[]', () => {
    const issues = noUndefRule.check('const x = 1\nexport const y = x + 1\n', {
      filePath: 'a.ts',
      config: defaultConfig,
    })
    expect(Array.isArray(issues)).toBe(true)
  })

  it('quality/no-lonely-if detects lonely if inside else without corrupting via fake fix', () => {
    const code = 'if (a) {\n  foo()\n}\nelse {\n  if (b) {\n    bar()\n  }\n}\n'
    const issues = noLonelyIfRule.check(code, { filePath: 'a.ts', config: defaultConfig })
    expect(issues.length).toBe(1)
    expect(noLonelyIfRule.fix).toBeUndefined()
  })

  it('quality/no-useless-escape detects useless escapes in strings without corrupting regex literals', () => {
    const code = 'const s = "hello\\/world"\nconst re = /\\d+\\./\n'
    const issues = noUselessEscapeRule.check(code, { filePath: 'a.ts', config: defaultConfig })
    expect(issues.length).toBeGreaterThanOrEqual(1)
    const fixed = noUselessEscapeRule.fix!(code, { filePath: 'a.ts', config: defaultConfig })
    expect(fixed).toContain('const re = /\\d+\\./')
    expect(fixed).toContain('const s = "hello/world"')
  })
})
