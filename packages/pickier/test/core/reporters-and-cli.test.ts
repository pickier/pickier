import type { LintIssue } from '../../src/types'
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatGitHub, formatSarif, formatSummary } from '../../src/formatter'
import { runLintProgrammatic } from '../../src/linter'

const sampleIssues: LintIssue[] = [
  {
    filePath: join(process.cwd(), 'src/Card.stx'),
    line: 5,
    column: 3,
    ruleId: 'stx/max-attributes-per-line',
    message: `':portal' should be on a new line`,
    severity: 'warning',
  },
  {
    filePath: join(process.cwd(), 'src/Card.stx'),
    line: 8,
    column: 1,
    ruleId: 'stx/require-for-key',
    message: `Elements with ':for' must specify ':key'`,
    severity: 'error',
  },
  {
    filePath: join(process.cwd(), 'src/Card.stx'),
    line: 12,
    column: 4,
    ruleId: 'stx/max-attributes-per-line',
    message: `'class' should be on a new line`,
    severity: 'warning',
  },
]

describe('reporters (github, sarif, summary)', () => {
  test('formatGitHub emits valid GitHub Actions workflow annotations', () => {
    const out = formatGitHub(sampleIssues)
    const lines = out.split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toBe(`::warning file=src/Card.stx,line=5,col=3,title=stx/max-attributes-per-line::':portal' should be on a new line`)
    expect(lines[1]).toBe(`::error file=src/Card.stx,line=8,col=1,title=stx/require-for-key::Elements with ':for' must specify ':key'`)
  })

  test('formatSarif emits valid SARIF 2.1.0 JSON', () => {
    const parsed = JSON.parse(formatSarif(sampleIssues, '0.1.102'))
    expect(parsed.version).toBe('2.1.0')
    expect(parsed.runs[0].tool.driver.name).toBe('pickier')
    expect(parsed.runs[0].tool.driver.rules.map((r: any) => r.id)).toEqual(['stx/max-attributes-per-line', 'stx/require-for-key'])
    expect(parsed.runs[0].results).toHaveLength(3)
    expect(parsed.runs[0].results[1].level).toBe('error')
    expect(parsed.runs[0].results[1].locations[0].physicalLocation.artifactLocation.uri).toBe('src/Card.stx')
  })

  test('formatSummary groups issues by rule sorted by frequency', () => {
    const out = formatSummary(sampleIssues)
    expect(out).toContain('stx/max-attributes-per-line')
    expect(out).toContain('stx/require-for-key')
    // max-attributes-per-line (2) comes before require-for-key (1)
    expect(out.indexOf('stx/max-attributes-per-line')).toBeLessThan(out.indexOf('stx/require-for-key'))
  })
})

describe('--quiet and --stdin CLI support', () => {
  test('quiet option filters out warnings and keeps only errors', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pickier-quiet-'))
    try {
      const file = join(dir, 'view.stx')
      // Has both a warning (max-attributes-per-line: four attributes on one
      // line, over the default limit of three) and an error (require-for-key)
      writeFileSync(file, '<li :for="x in items" class="row" id="r" title="Row"></li>\n', 'utf8')
      const full = await runLintProgrammatic([file], { reporter: 'json' })
      expect(full.warnings).toBeGreaterThan(0)
      expect(full.errors).toBeGreaterThan(0)

      const quiet = await runLintProgrammatic([file], { reporter: 'json', quiet: true })
      expect(quiet.warnings).toBe(0)
      expect(quiet.errors).toBeGreaterThan(0)
      expect(quiet.issues.every(i => i.severity === 'error')).toBe(true)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('CLI --stdin --format formats STX from stdin and writes to stdout', async () => {
    const cliPath = join(import.meta.dir, '../../bin/cli.ts')
    const proc = Bun.spawn(['bun', cliPath, '--stdin', '--stdin-filename', 'Card.stx', '--format'], {
      stdin: new Blob(['<HQCoachingStatus :if="show" :portal="portal" :variant="v" id="x" />\n']),
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' },
    })
    const stdout = await new Response(proc.stdout).text()
    const code = await proc.exited
    expect(code).toBe(0)
    expect(stdout).toBe('<HQCoachingStatus\n  :if="show" :portal="portal" :variant="v"\n  id="x"\n/>\n')
  })

  test('CLI --stdin --reporter github reports annotations for stdin input', async () => {
    const cliPath = join(import.meta.dir, '../../bin/cli.ts')
    const proc = Bun.spawn(['bun', cliPath, '--stdin', '--stdin-filename', 'List.stx', '--reporter', 'github'], {
      stdin: new Blob(['<li :for="x in items"></li>\n']),
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, PICKIER_NO_AUTO_CONFIG: '1' },
    })
    const stdout = await new Response(proc.stdout).text()
    const code = await proc.exited
    expect(code).toBe(1)
    expect(stdout).toContain('::error file=List.stx,line=1,col=5,title=stx/require-for-key::')
  })
})
