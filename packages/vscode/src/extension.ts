import * as vscode from 'vscode'
import { PickierCodeLensProvider } from './codelens'
import { organizeImports, restartExtension, showOutputChannel } from './commands'
import { clearConfigCache, disposeConfigWatcher, getPickierConfig, getWorkspaceRootForDocument, watchConfigFile } from './config'
import { lintPathsToDiagnostics, PickierDiagnosticProvider } from './diagnostics'
import { PickierFormattingProvider } from './formatter'
import { PickierHoverProvider } from './hover'
import { PickierStatusBar } from './status-bar'

export const SUPPORTED_LANGUAGES: readonly string[] = [
  'typescript',
  'typescriptreact',
  'javascript',
  'javascriptreact',
  'json',
  'jsonc',
  'html',
  'css',
  'markdown',
  'yaml',
  'shellscript',
  'stx',
]

let diagnosticCollection: vscode.DiagnosticCollection
let statusBarItem: PickierStatusBar
let outputChannel: vscode.OutputChannel
let codeLensProviderInstance: PickierCodeLensProvider | null = null
const changeDebounceTimers = new Map<string, NodeJS.Timeout>()
const lintTokenSources = new Map<string, vscode.CancellationTokenSource>()

function resetLintToken(document: vscode.TextDocument): vscode.CancellationToken {
  const key = document.uri.toString()
  const existing = lintTokenSources.get(key)
  if (existing) {
    existing.cancel()
    existing.dispose()
  }
  const cts = new vscode.CancellationTokenSource()
  lintTokenSources.set(key, cts)
  return cts.token
}

function cleanupDocumentState(document: vscode.TextDocument): void {
  const key = document.uri.toString()
  const timer = changeDebounceTimers.get(key)
  if (timer) {
    clearTimeout(timer)
    changeDebounceTimers.delete(key)
  }
  const existing = lintTokenSources.get(key)
  if (existing) {
    existing.cancel()
    existing.dispose()
    lintTokenSources.delete(key)
  }
  diagnosticCollection?.delete(document.uri)
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // Create output channel
  outputChannel = vscode.window.createOutputChannel('Pickier')
  outputChannel.appendLine('Pickier extension activated')

  // Create diagnostic collection
  diagnosticCollection = vscode.languages.createDiagnosticCollection('pickier')

  // Create status bar
  statusBarItem = new PickierStatusBar()

  // Register formatter provider
  const formattingProvider = new PickierFormattingProvider()

  SUPPORTED_LANGUAGES.forEach((language) => {
    context.subscriptions.push(
      vscode.languages.registerDocumentFormattingEditProvider(language, formattingProvider),
      vscode.languages.registerDocumentRangeFormattingEditProvider(language, formattingProvider),
    )
  })

  // Register code actions provider (dynamic import to avoid circular dependency)
  const { PickierCodeActionProvider } = await import('./code-actions')
  const codeActionProvider = new PickierCodeActionProvider()
  SUPPORTED_LANGUAGES.forEach((language) => {
    context.subscriptions.push(
      vscode.languages.registerCodeActionsProvider(
        language,
        codeActionProvider,
        {
          providedCodeActionKinds: PickierCodeActionProvider.providedCodeActionKinds,
        },
      ),
    )
  })

  // Register CodeLens provider
  const codeLensProvider = new PickierCodeLensProvider(diagnosticCollection)
  codeLensProviderInstance = codeLensProvider
  SUPPORTED_LANGUAGES.forEach((language) => {
    context.subscriptions.push(
      vscode.languages.registerCodeLensProvider(language, codeLensProvider),
    )
  })

  // Register diagnostic provider (wired to refresh CodeLens on update)
  const diagnosticProvider = new PickierDiagnosticProvider(
    diagnosticCollection,
    outputChannel,
    () => codeLensProvider.refresh(),
  )

  // Register hover provider
  const hoverProvider = new PickierHoverProvider(diagnosticCollection)
  SUPPORTED_LANGUAGES.forEach((language) => {
    context.subscriptions.push(
      vscode.languages.registerHoverProvider(language, hoverProvider),
    )
  })

  // Watch config files across all workspace folders (multi-root support)
  const workspaceFolders = vscode.workspace.workspaceFolders
  if (workspaceFolders && workspaceFolders.length > 0) {
    for (const folder of workspaceFolders) {
      const watcher = watchConfigFile(folder.uri.fsPath, async () => {
        outputChannel.appendLine(`Config file changed in ${folder.uri.fsPath}, reloading...`)
        clearConfigCache(folder.uri.fsPath)

        // Re-lint all open documents
        for (const editor of vscode.window.visibleTextEditors) {
          if (SUPPORTED_LANGUAGES.includes(editor.document.languageId)) {
            const token = resetLintToken(editor.document)
            await diagnosticProvider.provideDiagnostics(editor.document, token)
          }
        }
      })
      context.subscriptions.push(watcher)
    }
  }

  // Register commands
  const { applyFix, fixAllInDocument } = await import('./code-actions')
  context.subscriptions.push(
    vscode.commands.registerCommand('pickier.format', () => formatDocument()),
    vscode.commands.registerCommand('pickier.formatSelection', () => formatSelection()),
    vscode.commands.registerCommand('pickier.lint', () => lintDocument()),
    vscode.commands.registerCommand('pickier.lintWorkspace', () => lintWorkspace()),
    vscode.commands.registerCommand('pickier.organizeImports', () => organizeImports()),
    vscode.commands.registerCommand('pickier.fixAll', async (document?: vscode.TextDocument) => {
      const doc = document || vscode.window.activeTextEditor?.document
      if (doc) {
        await fixAllInDocument(doc)
      }
    }),
    vscode.commands.registerCommand('pickier.applyFix', async (document: vscode.TextDocument, diagnostic: vscode.Diagnostic) => {
      await applyFix(document, diagnostic)
    }),
    vscode.commands.registerCommand('pickier.showRuleDocumentation', (ruleId?: string) => showRuleDocumentation(ruleId)),
    vscode.commands.registerCommand('pickier.disableRule', (ruleId?: string) => disableRule(ruleId)),
    vscode.commands.registerCommand('pickier.showOutputChannel', () => showOutputChannel(outputChannel)),
    vscode.commands.registerCommand('pickier.restartExtension', () => restartExtension()),
    diagnosticCollection,
    statusBarItem,
    outputChannel,
    codeLensProvider,
  )

  // Register event listeners
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(async (document) => {
      const config = vscode.workspace.getConfiguration('pickier')

      if (!SUPPORTED_LANGUAGES.includes(document.languageId)) {
        return
      }

      statusBarItem.showWorking()

      try {
        if (config.get('lintOnSave', true)) {
          const token = resetLintToken(document)
          await diagnosticProvider.provideDiagnostics(document, token)
        }
      }
      finally {
        statusBarItem.hideWorking()
        statusBarItem.update(document, diagnosticCollection)
      }
    }),

    vscode.workspace.onDidChangeTextDocument(async (event) => {
      if (!event.contentChanges || event.contentChanges.length === 0)
        return
      const doc = event.document
      if (doc.languageId && SUPPORTED_LANGUAGES.includes(doc.languageId)) {
        const key = doc.uri.toString()
        const existing = changeDebounceTimers.get(key)
        if (existing)
          clearTimeout(existing)

        const timer = setTimeout(async () => {
          changeDebounceTimers.delete(key)
          const config = vscode.workspace.getConfiguration('pickier')
          if (config.get('lintOnChange', true)) {
            statusBarItem.showWorking()
            try {
              const token = resetLintToken(doc)
              await diagnosticProvider.provideDiagnostics(doc, token)
            }
            finally {
              statusBarItem.hideWorking()
              statusBarItem.update(doc, diagnosticCollection)
            }
          }
        }, 500)

        changeDebounceTimers.set(key, timer)
      }
    }),

    vscode.workspace.onDidOpenTextDocument(async (document) => {
      if (SUPPORTED_LANGUAGES.includes(document.languageId)) {
        statusBarItem.showWorking()
        try {
          const token = resetLintToken(document)
          await diagnosticProvider.provideDiagnostics(document, token)
        }
        finally {
          statusBarItem.hideWorking()
          statusBarItem.update(document, diagnosticCollection)
        }
      }
    }),

    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor && SUPPORTED_LANGUAGES.includes(editor.document.languageId)) {
        statusBarItem.update(editor.document, diagnosticCollection)
      }
    }),
  )

  if (typeof vscode.workspace.onDidCloseTextDocument === 'function') {
    context.subscriptions.push(
      vscode.workspace.onDidCloseTextDocument((document) => {
        cleanupDocumentState(document)
      }),
    )
  }

  // Initialize for currently open documents
  if (vscode.window.activeTextEditor) {
    const document = vscode.window.activeTextEditor.document
    if (SUPPORTED_LANGUAGES.includes(document.languageId)) {
      statusBarItem.update(document, diagnosticCollection)
      const token = resetLintToken(document)
      await diagnosticProvider.provideDiagnostics(document, token)
    }
  }
}

export function deactivate(): void {
  // Clear all pending debounce timers
  for (const [, timer] of changeDebounceTimers) {
    clearTimeout(timer)
  }
  changeDebounceTimers.clear()

  if (diagnosticCollection) {
    diagnosticCollection.dispose()
  }
  if (statusBarItem) {
    statusBarItem.dispose()
  }
  if (outputChannel) {
    outputChannel.dispose()
  }
  if (codeLensProviderInstance) {
    codeLensProviderInstance.dispose()
    codeLensProviderInstance = null
  }
  // Cancel and dispose all outstanding lint tokens
  for (const [, cts] of lintTokenSources) {
    cts.cancel()
    cts.dispose()
  }
  lintTokenSources.clear()

  // Dispose config watchers
  disposeConfigWatcher()

  // Clear config cache
  clearConfigCache()
}

async function formatDocument() {
  const editor = vscode.window.activeTextEditor
  if (!editor) {
    vscode.window.showWarningMessage('No active editor found')
    return
  }

  await formatDocumentInternal(editor.document)
}

async function formatSelection() {
  const editor = vscode.window.activeTextEditor
  if (!editor) {
    vscode.window.showWarningMessage('No active editor found')
    return
  }

  const selection = editor.selection
  if (selection.isEmpty) {
    vscode.window.showWarningMessage('No text selected')
    return
  }

  const document = editor.document
  const selectedText = document.getText(selection)

  statusBarItem.showWorking()

  try {
    const workspaceRoot = getWorkspaceRootForDocument(document)
    const config = await getPickierConfig(workspaceRoot)
    const { formatCode } = await import('pickier')
    const formatted = formatCode(selectedText, config, document.fileName)

    if (formatted !== selectedText) {
      await editor.edit((editBuilder) => {
        editBuilder.replace(selection, formatted)
      })
    }
  }
  catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    vscode.window.showErrorMessage(`Failed to format selection: ${errorMessage}`)
    outputChannel.appendLine(`Format error: ${errorMessage}`)
  }
  finally {
    statusBarItem.hideWorking()
    statusBarItem.update(document, diagnosticCollection)
  }
}

async function formatDocumentInternal(document: vscode.TextDocument) {
  const editor = vscode.window.visibleTextEditors.find(e => e.document === document)
  if (!editor)
    return

  try {
    const workspaceRoot = getWorkspaceRootForDocument(document)
    const config = await getPickierConfig(workspaceRoot)
    const { formatCode } = await import('pickier')
    const text = document.getText()
    const formatted = formatCode(text, config, document.fileName)

    if (formatted !== text) {
      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(text.length),
      )

      await editor.edit((editBuilder) => {
        editBuilder.replace(fullRange, formatted)
      })
    }
  }
  catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    vscode.window.showErrorMessage(`Failed to format document: ${errorMessage}`)
    outputChannel.appendLine(`Format error: ${errorMessage}`)
  }
}

async function lintDocument() {
  const editor = vscode.window.activeTextEditor
  if (!editor) {
    vscode.window.showWarningMessage('No active editor found')
    return
  }

  statusBarItem.showWorking()

  try {
    const diagnosticProvider = new PickierDiagnosticProvider(
      diagnosticCollection,
      outputChannel,
      () => codeLensProviderInstance?.refresh(),
    )
    const token = resetLintToken(editor.document)
    await diagnosticProvider.provideDiagnostics(editor.document, token)
  }
  finally {
    statusBarItem.hideWorking()
    statusBarItem.update(editor.document, diagnosticCollection)
  }
}

async function lintWorkspace() {
  const workspaceFolders = vscode.workspace.workspaceFolders
  if (!workspaceFolders || workspaceFolders.length === 0) {
    vscode.window.showWarningMessage('No workspace folder found')
    return
  }

  const roots = workspaceFolders.map(folder => folder.uri.fsPath)

  try {
    // Lint all workspace folders and populate Problems across files
    const diagnosticsMap = await lintPathsToDiagnostics(roots, outputChannel)
    for (const [filePath, diags] of Object.entries(diagnosticsMap)) {
      const uri = vscode.Uri.file(filePath)
      diagnosticCollection.set(uri, diags)
    }
    codeLensProviderInstance?.refresh()

    const totalIssues = Object.values(diagnosticsMap).reduce((n, arr) => n + arr.length, 0)
    const msg = totalIssues === 0
      ? 'Workspace linting completed with no issues'
      : `Workspace linting found ${totalIssues} issue(s)`
    vscode.window.showInformationMessage(msg)

    const config = vscode.workspace.getConfiguration('pickier')
    if (config.get('showOutputChannel', false))
      outputChannel.show()
  }
  catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    vscode.window.showErrorMessage(`Failed to lint workspace: ${errorMessage}`)
    outputChannel.appendLine(`Workspace lint error: ${errorMessage}`)
  }
}

export function buildRuleDocumentationUrl(ruleId: string | undefined, rawBaseUrl: string): string | null {
  let baseUrl: string
  try {
    const parsed = new URL(rawBaseUrl)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      return null
    baseUrl = rawBaseUrl.replace(/\/+$/, '')
  }
  catch {
    return null
  }

  if (!ruleId || !ruleId.trim())
    return `${baseUrl}/rules`

  // Preserve multi-segment rule names after the first plugin prefix (e.g. `node/prefer-global/buffer`)
  const slashIdx = ruleId.indexOf('/')
  const prefix = slashIdx !== -1 ? ruleId.slice(0, slashIdx) : ''
  const ruleName = slashIdx !== -1 ? ruleId.slice(slashIdx + 1) : ruleId

  const builtInRules = ['quotes', 'indent', 'no-debugger', 'no-console', 'no-template-curly-in-string', 'no-cond-assign']
  if (builtInRules.includes(ruleName))
    return `${baseUrl}/rules/${ruleName}`
  if (prefix === 'pickier')
    return ruleName.startsWith('sort-') ? `${baseUrl}/rules/pickier-${ruleName}` : `${baseUrl}/rules/${ruleName}`
  if (prefix)
    return `${baseUrl}/rules/${prefix}-${ruleName.replace(/\//g, '-')}`
  return `${baseUrl}/rules`
}

function showRuleDocumentation(ruleId?: string) {
  const config = vscode.workspace.getConfiguration('pickier')
  const rawBaseUrl = config.get<string>('documentation.baseUrl', 'https://pickier.dev')
  const url = buildRuleDocumentationUrl(ruleId, rawBaseUrl)
  if (!url) {
    vscode.window.showWarningMessage(`Pickier: Invalid documentation base URL "${rawBaseUrl}" (must be http:// or https://).`)
    return
  }
  vscode.env.openExternal(vscode.Uri.parse(url))
}

function disableRule(ruleId?: string) {
  if (!ruleId || !ruleId.trim()) {
    vscode.window.showInformationMessage('Select a Pickier diagnostic to disable a specific rule, or edit pluginRules in pickier.config.ts.')
    return
  }
  const message = `To disable ${ruleId}, add this to your pickier.config.ts:\n\npluginRules: {\n  '${ruleId}': 'off'\n}`
  vscode.window.showInformationMessage(message, 'Copy Config')
    ?.then((selection) => {
      if (selection === 'Copy Config') {
        vscode.env.clipboard.writeText(`'${ruleId}': 'off'`)
        vscode.window.showInformationMessage('Config copied to clipboard')
      }
    })
}
