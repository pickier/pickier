/* eslint-disable no-console */
import type { LintOptions } from '../../../src/types'
import { afterEach, describe, expect, it } from 'bun:test'
import { runLint } from '../../../src/linter'
import { cleanupTempFiles, createConfigWithMarkdownRules, createTempFile } from './test-helpers'

afterEach(() => cleanupTempFiles())

describe('MD037 - no-space-in-emphasis', () => {
  it('should flag spaces inside emphasis markers', async () => {
    const content = `** text with spaces **
`
    const tempPath = createTempFile(content)
    const configPath = createConfigWithMarkdownRules({ 'markdown/no-space-in-emphasis': 'error' })
    const options: LintOptions = { reporter: 'json', config: configPath }

    const originalLog = console.log
    let output = ''
    console.log = (msg: string) => { output += msg }

    try {
      await runLint([tempPath], options)
      console.log = originalLog

      const result = JSON.parse(output)
      expect(result.issues.length).toBeGreaterThan(0)
      expect(result.issues[0].ruleId).toBe('markdown/no-space-in-emphasis')
    }
    finally {
      console.log = originalLog
    }
  })

  it('ignores emphasis-like content inside a nested fenced block', async () => {
    const { noSpaceInEmphasisRule } = await import('../../../src/rules/markdown/no-space-in-emphasis')
    const md = { filePath: 'a.md', config: {} as any }
    const doc = '~~~\n```\n** hi **\n```\n~~~\n'
    expect(noSpaceInEmphasisRule.check(doc, md)).toHaveLength(0)
    expect(noSpaceInEmphasisRule.fix!(doc, md)).toBe(doc)
  })

  it('pairs markers in order, so text between two spans is never a span', async () => {
    const { noSpaceInEmphasisRule } = await import('../../../src/rules/markdown/no-space-in-emphasis')
    const md = { filePath: 'a.md', config: {} as any }
    const clean = [
      '| **M (recommended)** | `m7g.xlarge` | **$119.14** | Launch set **plus every country** |',
      'Use **caddy (v2)** or **nginx**.',
      'A **bold** word, `** not emphasis **` in code, and \\** escaped **.',
      'Python names like snake__case__ stay, and **`code`** is fine.',
      '***both*** is left alone.',
    ].join('\n')
    expect(noSpaceInEmphasisRule.check(clean, md)).toEqual([])
    expect(noSpaceInEmphasisRule.fix!(clean, md)).toBe(clean)
  })

  it('flags and trims spaces inside a span, keeping the spans around it', async () => {
    const { noSpaceInEmphasisRule } = await import('../../../src/rules/markdown/no-space-in-emphasis')
    const md = { filePath: 'a.md', config: {} as any }
    const doc = '**ok (x)** then ** spaced ** and __ under__ and **fine**'
    expect(noSpaceInEmphasisRule.check(doc, md).map(issue => issue.column)).toEqual([17, 34])
    expect(noSpaceInEmphasisRule.fix!(doc, md)).toBe('**ok (x)** then **spaced** and __under__ and **fine**')
  })
})

describe('MD038 - no-space-in-code', () => {
  it('should flag spaces inside code spans', async () => {
    const content = `\` code with spaces \`
`
    const tempPath = createTempFile(content)
    const configPath = createConfigWithMarkdownRules({ 'markdown/no-space-in-code': 'error' })
    const options: LintOptions = { reporter: 'json', config: configPath }

    const originalLog = console.log
    let output = ''
    console.log = (msg: string) => { output += msg }

    try {
      await runLint([tempPath], options)
      console.log = originalLog

      const result = JSON.parse(output)
      expect(result.issues.length).toBeGreaterThan(0)
      expect(result.issues[0].ruleId).toBe('markdown/no-space-in-code')
    }
    finally {
      console.log = originalLog
    }
  })
})

describe('MD049 - emphasis-style', () => {
  it('should flag inconsistent emphasis styles', async () => {
    const content = `*asterisk emphasis* and _underscore emphasis_
`
    const tempPath = createTempFile(content)
    const configPath = createConfigWithMarkdownRules({ 'markdown/emphasis-style': ['error', { style: 'consistent' }] })
    const options: LintOptions = { reporter: 'json', config: configPath }

    const originalLog = console.log
    let output = ''
    console.log = (msg: string) => { output += msg }

    try {
      await runLint([tempPath], options)
      console.log = originalLog

      const result = JSON.parse(output)
      expect(result.issues.length).toBeGreaterThan(0)
      expect(result.issues[0].ruleId).toBe('markdown/emphasis-style')
    }
    finally {
      console.log = originalLog
    }
  })

  it('should not flag underscores inside a fence containing fence-like content', async () => {
    // The ```js line is CONTENT of the tilde fence — it must not flip
    // fence tracking and expose _snake_case_ identifiers to the rule
    const content = '~~~\n```js\nconst _internal_var_ = 1\n```\n~~~\n'
    const tempPath = createTempFile(content)
    const configPath = createConfigWithMarkdownRules({ 'markdown/emphasis-style': ['error', { style: 'asterisk' }] })
    const options: LintOptions = { reporter: 'json', config: configPath }

    const originalLog = console.log
    let output = ''
    console.log = (msg: string) => { output += msg }

    try {
      await runLint([tempPath], options)
      console.log = originalLog

      const result = JSON.parse(output)
      expect(result.issues).toHaveLength(0)
    }
    finally {
      console.log = originalLog
    }
  })
})

describe('MD050 - strong-style', () => {
  it('should flag inconsistent strong styles', async () => {
    const content = `**asterisk strong** and __underscore strong__
`
    const tempPath = createTempFile(content)
    const configPath = createConfigWithMarkdownRules({ 'markdown/strong-style': ['error', { style: 'consistent' }] })
    const options: LintOptions = { reporter: 'json', config: configPath }

    const originalLog = console.log
    let output = ''
    console.log = (msg: string) => { output += msg }

    try {
      await runLint([tempPath], options)
      console.log = originalLog

      const result = JSON.parse(output)
      expect(result.issues.length).toBeGreaterThan(0)
      expect(result.issues[0].ruleId).toBe('markdown/strong-style')
    }
    finally {
      console.log = originalLog
    }
  })
})

describe('MD049 - emphasis-style flanking', () => {
  async function issuesFor(content: string): Promise<Array<{ ruleId: string }>> {
    const tempPath = createTempFile(content)
    const configPath = createConfigWithMarkdownRules({ 'markdown/emphasis-style': 'error' })
    const options: LintOptions = { reporter: 'json', config: configPath }

    const originalLog = console.log
    let output = ''
    console.log = (msg: string) => { output += msg }
    try {
      await runLint([tempPath], options)
    }
    finally {
      console.log = originalLog
    }
    return JSON.parse(output).issues
  }

  it('does not read whitespace-flanked asterisks as emphasis', async () => {
    // Two globs on one line are not an emphasised span between them. Reading
    // them as one made the document "asterisk style", so its real underscore
    // emphasis was then reported as inconsistent.
    const issues = await issuesFor('- rebrand VP* design-system class prefix to BP* _(by Chris)_\n')

    expect(issues.filter(issue => issue.ruleId === 'markdown/emphasis-style')).toEqual([])
  })

  it('still reports genuinely mixed emphasis styles', async () => {
    const issues = await issuesFor('This has *real emphasis* and _underscore emphasis_ mixed.\n')

    expect(issues.some(issue => issue.ruleId === 'markdown/emphasis-style')).toBe(true)
  })

  it('still recognises ordinary asterisk emphasis', async () => {
    const issues = await issuesFor('A line with *emphasis* and another *span here*.\n\nAnd _underscore_ after.\n')

    expect(issues.some(issue => issue.ruleId === 'markdown/emphasis-style')).toBe(true)
  })
})
