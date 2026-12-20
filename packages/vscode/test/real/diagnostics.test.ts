import { describe, expect, it, mock } from 'bun:test'
import { createVscodeMock } from '../utils/vscode-mock'
import { useRealPickier } from '../utils/real-pickier'

// Set up mocks BEFORE importing from source
mock.module('vscode', () => createVscodeMock())

// Bunfig mock should return the defaultConfig passed to it
mock.module('bunfig', () => ({
  loadConfig: async (opts: any) => {
    // Return the defaultConfig as-is (simulating successful config load)
    return opts.defaultConfig || {}
  },
}))

// This file exercises the real linter, not a stub of it.
useRealPickier()

describe('PickierDiagnosticProvider', () => {
  // Use module-level mocks - no need to override in beforeEach

  it('provides diagnostics via programmatic lintText', async () => {
    const vscode = await import('vscode')
    const { PickierDiagnosticProvider } = await import('../../src/diagnostics')
    const output = vscode.window.createOutputChannel('Pickier')
    const coll = vscode.languages.createDiagnosticCollection('pickier')
    ;(coll.set as any).mockClear()
    const provider = new PickierDiagnosticProvider(coll, output)

    // Use real pickier to lint code - we're testing the integration, not pickier itself
    const code = `const x = "test"; const y = 'another'`

    const doc = {
      getText: () => code,
      fileName: '/workspace/test.ts',
      languageId: 'typescript',
      uri: { fsPath: '/workspace/test.ts', toString: () => 'file:///workspace/test.ts' },
    } as any

    await provider.provideDiagnostics(doc)

    // set should be called directly without pre-clearing (prevents diagnostic squiggle flicker)
    expect(coll.set).toHaveBeenCalled()

    // NOTE: We've verified pickier works correctly with real code in separate direct tests.
    // Here we're just testing that our VSCode provider integrates with pickier properly.
  })

  it('provides no diagnostics for clean code', async () => {
    const vscode = await import('vscode')
    const { PickierDiagnosticProvider } = await import('../../src/diagnostics')
    const { lintText } = await import('pickier')
    const { defaultConfig } = await import('pickier')
    const output = vscode.window.createOutputChannel('Pickier')
    const coll = vscode.languages.createDiagnosticCollection('pickier')
    ;(coll.set as any).mockClear()
    const provider = new PickierDiagnosticProvider(coll, output)

    // Clean code with no errors. Exported, because two unused `const`s are
    // two `pickier/no-unused-vars` issues and this asserts there are none.
    const code = `export const x = 1
export const y = 2
`

    const doc = {
      getText: () => code,
      fileName: '/workspace/clean.ts',
      languageId: 'typescript',
      uri: { fsPath: '/workspace/clean.ts', toString: () => 'file:///workspace/clean.ts' },
    } as any

    // Verify pickier detects no errors
    const issues = await lintText(code, defaultConfig, '/workspace/clean.ts')
    expect(issues.length).toBe(0)

    await provider.provideDiagnostics(doc)

    // set should be called with empty diagnostics for clean code
    expect(coll.set).toHaveBeenCalled()
  })

  it('respects cancellation', async () => {
    // Use module-level mock - lintText will be fast enough for this test
    const vscode = await import('vscode')
    const { PickierDiagnosticProvider } = await import('../../src/diagnostics')
    const output = vscode.window.createOutputChannel('Pickier')
    const coll = vscode.languages.createDiagnosticCollection('pickier')
    ;(coll.set as any).mockClear()
    const provider = new PickierDiagnosticProvider(coll, output)

    const cts = new vscode.CancellationTokenSource()
    const doc = { getText: () => 'code', fileName: '/workspace/a.ts', languageId: 'typescript', uri: { fsPath: '/workspace/a.ts', toString: () => 'file:///workspace/a.ts' } } as any
    const p = provider.provideDiagnostics(doc, cts.token)
    cts.cancel()
    await p
    // Cancelled lint must not publish stale diagnostics
    expect(coll.set).not.toHaveBeenCalled()
  })
})

describe('lintPathsToDiagnostics', () => {
  it('exports lintPathsToDiagnostics function', async () => {
    // This test verifies the function exists and can be imported
    // Detailed functionality is already tested via PickierDiagnosticProvider tests above
    // which use the same underlying linting logic
    const { lintPathsToDiagnostics } = await import('../../src/diagnostics')
    expect(typeof lintPathsToDiagnostics).toBe('function')
  })
})
