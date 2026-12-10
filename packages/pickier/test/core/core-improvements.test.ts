import type { PickierConfig } from '../../src/types'
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../src/config'
import { formatCode } from '../../src/format'
import { lintText, runLintProgrammatic } from '../../src/linter'
import { sortTailwindClassesRule } from '../../src/rules/sort/tailwind-classes'

describe('core Pickier improvements', () => {
  test('HTML comment disable directives suppress rules across .stx files', async () => {
    const src = `<!-- pickier-disable-next-line stx/max-attributes-per-line -->
<HQCoachingStatus :if="show" :portal="portal" />
`
    const issues = await lintText(src, defaultConfig, '/test/view.stx')
    expect(issues.filter(i => i.ruleId === 'stx/max-attributes-per-line')).toHaveLength(0)

    const rangeSrc = `<!-- pickier-disable stx/require-for-key -->
<li :for="x in items"></li>
<!-- pickier-enable stx/require-for-key -->
<li :for="y in items"></li>
`
    const rangeIssues = (await lintText(rangeSrc, defaultConfig, '/test/view.stx')).filter(i => i.ruleId === 'stx/require-for-key')
    expect(rangeIssues).toHaveLength(1)
    expect(rangeIssues[0]!.line).toBe(4)
  })

  test('runLintProgrammatic with --fix still reports remaining unfixable plugin issues', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-fix-rescan-'))
    try {
      const file = join(dir, 'comp.stx')
      // Has a fixable issue (max-attributes-per-line: four attributes on one
      // line, over the default limit of three) AND an unfixable error
      // (require-for-key)
      writeFileSync(file, '<li :for="x in list" class="item" id="row" title="Row"></li>\n', 'utf8')
      const res = await runLintProgrammatic([file], { fix: true, reporter: 'json' })
      // The file WAS fixed for max-attributes-per-line
      expect(readFileSync(file, 'utf8')).toContain('  title="Row"\n')
      // AND the unfixable stx/require-for-key error is still accurately reported!
      expect(res.issues.some(i => i.ruleId === 'stx/require-for-key')).toBe(true)
      expect(res.exitCode).toBe(1)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('sort-tailwind-classes matches :class, x-class, x-bind:class and custom tailwind config', () => {
    const src = '<div :class="text-sm flex p-4" x-class="p-2 block" wrapperClass="text-lg flex"></div>\n'
    const cfg: PickierConfig = {
      ...defaultConfig,
      tailwind: {
        enabled: true,
        attributes: ['wrapperClass'],
        callees: ['myTw'],
      },
    }
    const ctx = { filePath: '/test/a.stx', config: cfg }
    const issues = sortTailwindClassesRule.check(src, ctx)
    expect(issues).toHaveLength(3)

    const fixed = sortTailwindClassesRule.fix!(src, ctx)
    expect(fixed).toBe('<div :class="flex p-4 text-sm" x-class="block p-2" wrapperClass="flex text-lg"></div>\n')

    const tsSrc = 'const cls = myTw("text-sm flex p-4")\n'
    expect(sortTailwindClassesRule.fix!(tsSrc, { filePath: '/test/a.ts', config: cfg })).toBe('const cls = myTw("flex p-4 text-sm")\n')
  })

  test('formatCode formats .mts, .mjs, .cts, .cjs files as code', () => {
    const src = 'const x="hello"\n'
    for (const ext of ['.mts', '.mjs', '.cts', '.cjs']) {
      expect(formatCode(src, defaultConfig, `/test/file${ext}`)).toBe("const x = 'hello'\n")
    }
  })

  test('HTML comments in .stx files do not trigger built-in no-console or no-debugger rules', async () => {
    const src = `<!--
console.log('debug')
debugger
-->
<!-- console.log('inline') -->
<div>Hello</div>
`
    const issues = await lintText(src, defaultConfig, '/test/view.stx')
    expect(issues.filter(i => i.ruleId === 'no-console' || i.ruleId === 'no-debugger')).toHaveLength(0)
  })

  test('file-scoped plugin rules are not shadowed by style rules of the same bare name', async () => {
    const cfg: PickierConfig = {
      ...defaultConfig,
      pluginRules: {
        ...defaultConfig.pluginRules,
        'style/no-multi-spaces': 'warn',
        'stx/no-multi-spaces': 'warn',
      },
    }
    const issues = await lintText('<div  class="a"></div>\n', cfg, '/test/view.stx')
    expect(issues.some(i => i.ruleId === 'stx/no-multi-spaces')).toBe(true)
  })
})
