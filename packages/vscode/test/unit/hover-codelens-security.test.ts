import { beforeEach, describe, expect, it, mock } from 'bun:test'
import { createTextDocument, createVscodeMock } from '../utils/vscode-mock'

describe('VS Code hover, CodeLens, security & URL helpers', () => {
  let vscodeMock: any

  beforeEach(() => {
    vscodeMock = createVscodeMock()
    mock.module('vscode', () => vscodeMock)
  })

  it('hover escapes markdown/HTML and scopes isTrusted to pickier commands', async () => {
    const { PickierHoverProvider } = await import('../../src/hover')
    const collection = vscodeMock.languages.createDiagnosticCollection('pickier')
    const doc = createTextDocument('const a = 1', '/test.ts', 'typescript')
    const diag = new vscodeMock.Diagnostic(
      new vscodeMock.Range(new vscodeMock.Position(0, 0), new vscodeMock.Position(0, 5)),
      'Bad <img src=x onerror=alert(1)> [click](command:evil)',
      vscodeMock.DiagnosticSeverity.Error,
    )
    diag.source = 'pickier'
    diag.code = 'no-console'
    collection.set(doc.uri, [diag])

    const provider = new PickierHoverProvider(collection)
    const hover = await provider.provideHover(doc, new vscodeMock.Position(0, 2), new vscodeMock.CancellationTokenSource().token)

    expect(hover).toBeDefined()
    const md = hover!.contents[0] as any
    expect(md.supportHtml).toBe(false)
    expect(md.isTrusted).toEqual({
      enabledCommands: ['pickier.showRuleDocumentation', 'pickier.disableRule'],
    })
    expect(md.value).toContain('\\<img')
    expect(md.value).toContain('\\[click\\]\\(command:evil\\)')
    expect(md.value).not.toContain('Auto-fix available')
  })

  it('codelens respects pickier.enable and exposes onDidChangeCodeLenses refresh', async () => {
    const { PickierCodeLensProvider } = await import('../../src/codelens')
    const collection = vscodeMock.languages.createDiagnosticCollection('pickier')
    const doc = createTextDocument('const x = 1', '/test.ts', 'typescript')
    const provider = new PickierCodeLensProvider(collection)

    let fired = 0
    provider.onDidChangeCodeLenses?.(() => { fired++ })
    provider.refresh()
    expect(fired).toBe(1)

    const lenses = await provider.provideCodeLenses(doc, new vscodeMock.CancellationTokenSource().token)
    expect(lenses.length).toBeGreaterThan(0)

    // When extension is disabled, return empty lenses
    vscodeMock.workspace.getConfiguration = mock(() => ({
      get: (key: string, def: any) => (key === 'enable' ? false : def),
    }))
    const disabledLenses = await provider.provideCodeLenses(doc, new vscodeMock.CancellationTokenSource().token)
    expect(disabledLenses).toEqual([])
    provider.dispose()
  })

  it('buildRuleDocumentationUrl validates scheme and handles multi-part rule IDs', async () => {
    const { buildRuleDocumentationUrl } = await import('../../src/extension')

    expect(buildRuleDocumentationUrl('node/prefer-global/buffer', 'https://pickier.dev'))
      .toBe('https://pickier.dev/rules/node-prefer-global-buffer')
    expect(buildRuleDocumentationUrl(undefined, 'https://pickier.dev'))
      .toBe('https://pickier.dev/rules')
    expect(buildRuleDocumentationUrl('quotes', 'javascript:alert(1)'))
      .toBeNull()
    expect(buildRuleDocumentationUrl('quotes', 'file:///etc/passwd'))
      .toBeNull()
  })
})
