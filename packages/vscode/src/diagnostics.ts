import * as vscode from 'vscode'
import { getPickierConfig, getWorkspaceRootForDocument } from './config'

interface LintResult {
  errors: number
  warnings: number
  issues: Array<{
    filePath: string
    line: number
    column: number
    ruleId: string
    message: string
    severity: 'warning' | 'error'
    help?: string
  }>
}

// Bridge: VS Code CancellationToken -> AbortSignal (with disposable listener cleanup)
function tokenToAbortSignal(token: vscode.CancellationToken): { signal: AbortSignal, dispose: () => void } {
  const controller = new AbortController()
  if (token.isCancellationRequested) {
    controller.abort()
    return { signal: controller.signal, dispose: () => {} }
  }
  const disposable = token.onCancellationRequested(() => controller.abort())
  return {
    signal: controller.signal,
    dispose: () => disposable?.dispose(),
  }
}

export class PickierDiagnosticProvider {
  constructor(
    private diagnosticCollection: vscode.DiagnosticCollection,
    private outputChannel: vscode.OutputChannel,
    private onDiagnosticsUpdated?: () => void,
  ) {}

  async provideDiagnostics(document: vscode.TextDocument, token?: vscode.CancellationToken): Promise<void> {
    const config = vscode.workspace.getConfiguration('pickier')
    if (!config.get('enable', true)) {
      this.diagnosticCollection.delete(document.uri)
      this.onDiagnosticsUpdated?.()
      return
    }

    try {
      if (token?.isCancellationRequested)
        return

      const diagnostics = await this.lintDocument(document, token)

      if (token?.isCancellationRequested)
        return

      this.diagnosticCollection.set(document.uri, diagnostics)
      this.onDiagnosticsUpdated?.()
    }
    catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      this.outputChannel.appendLine(`Lint error for ${document.fileName}: ${errorMessage}`)
    }
  }

  private async lintDocument(document: vscode.TextDocument, token?: vscode.CancellationToken): Promise<vscode.Diagnostic[]> {
    const documentText = document.getText()
    const mod: any = await import('pickier')

    let cfg: any
    try {
      const workspaceRoot = getWorkspaceRootForDocument(document)
      cfg = workspaceRoot ? await getPickierConfig(workspaceRoot) : mod.defaultConfig
    }
    catch {
      cfg = mod.defaultConfig
    }

    if (typeof mod.lintText !== 'function') {
      this.outputChannel.appendLine('Pickier lintText API is unavailable.')
      return []
    }

    const abortBridge = token ? tokenToAbortSignal(token) : undefined
    try {
      const issues = await mod.lintText(documentText, cfg, document.fileName, abortBridge?.signal)
      if (token?.isCancellationRequested)
        return []
      return issues.map((issue: LintResult['issues'][number]) => convertIssueToDiagnostic(issue, documentText, document.uri))
    }
    finally {
      abortBridge?.dispose()
    }
  }
}

// Helper: convert a single issue to a VS Code diagnostic
function convertIssueToDiagnostic(issue: LintResult['issues'][number], documentText?: string, documentUri?: vscode.Uri): vscode.Diagnostic {
  const line = Math.max(0, issue.line - 1)
  const column = Math.max(0, issue.column - 1)

  // Try to create a better range that underlines the problematic token/word
  let range: vscode.Range
  if (documentText) {
    const lines = documentText.split(/\r?\n/)
    if (line < lines.length) {
      const lineText = lines[line]
      const startCol = column

      // Find the end of the current word/token for better underlining
      let endCol = startCol + 1

      // Check if we're at a word character
      if (startCol < lineText.length && /\w/.test(lineText[startCol])) {
        // Extend to the end of the word
        while (endCol < lineText.length && /\w/.test(lineText[endCol])) {
          endCol++
        }
      }
      else {
        // For non-word characters, underline at least 3 characters or until end of line
        endCol = Math.min(startCol + 3, lineText.length)
      }

      range = new vscode.Range(
        new vscode.Position(line, startCol),
        new vscode.Position(line, endCol),
      )
    }
    else {
      // Fallback if line is out of bounds
      range = new vscode.Range(
        new vscode.Position(line, column),
        new vscode.Position(line, column + 1),
      )
    }
  }
  else {
    // Fallback when we don't have document text
    range = new vscode.Range(
      new vscode.Position(line, column),
      new vscode.Position(line, column + 1),
    )
  }

  const severity = issue.severity === 'error'
    ? vscode.DiagnosticSeverity.Error
    : vscode.DiagnosticSeverity.Warning
  const diagnostic = new vscode.Diagnostic(range, issue.message, severity)
  diagnostic.source = 'pickier'
  diagnostic.code = issue.ruleId

  // Add help text as related information (for hover and problems panel)
  if (issue.help && documentUri) {
    diagnostic.relatedInformation = [
      new vscode.DiagnosticRelatedInformation(
        new vscode.Location(documentUri, range),
        issue.help,
      ),
    ]
  }

  // Add tags for better visual feedback
  const tags: vscode.DiagnosticTag[] = []

  // Mark unused code with a fade-out effect
  if (issue.ruleId.includes('no-unused') || issue.ruleId.includes('unused')) {
    tags.push(vscode.DiagnosticTag.Unnecessary)
  }

  // Mark deprecated code
  if (issue.ruleId.includes('deprecated') || issue.message.toLowerCase().includes('deprecated')) {
    tags.push(vscode.DiagnosticTag.Deprecated)
  }

  if (tags.length > 0) {
    diagnostic.tags = tags
  }

  return diagnostic
}

// Exported helper: lint multiple file paths and map diagnostics by file
export async function lintPathsToDiagnostics(paths: string[], output: vscode.OutputChannel): Promise<Record<string, vscode.Diagnostic[]>> {
  const options = { reporter: 'json' as const, maxWarnings: -1 }
  try {
    const mod: any = await import('pickier')
    if (typeof mod.runLintProgrammatic === 'function') {
      const res = await mod.runLintProgrammatic(paths, options)
      const map: Record<string, vscode.Diagnostic[]> = {}
      for (const issue of res.issues) {
        const list = map[issue.filePath] || (map[issue.filePath] = [])
        const uri = vscode.Uri.file(issue.filePath)
        list.push(convertIssueToDiagnostic(issue, undefined, uri))
      }
      return map
    }
  }
  catch (e) {
    output.appendLine(`Programmatic workspace lint failed: ${(e as any)?.message || e}`)
  }

  return {}
}
