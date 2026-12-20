import * as vscode from 'vscode'
import { getPickierConfig, getWorkspaceRootForDocument } from './config'

function applyFormattingOptions(config: any, options?: vscode.FormattingOptions): any {
  if (!options)
    return config
  const baseFormat = config?.format || {}
  return {
    ...config,
    format: {
      ...baseFormat,
      indent: baseFormat.indent ?? options.tabSize,
      indentStyle: baseFormat.indentStyle ?? (options.insertSpaces ? 'spaces' : 'tabs'),
    },
  }
}

function preserveRangeIndentationAndEol(original: string, formatted: string): string {
  // Trim trailing newline added by formatCode when original range had no trailing newline
  const hadTrailingNewline = original.endsWith('\n')
  let result = formatted
  if (!hadTrailingNewline && result.endsWith('\n')) {
    result = result.replace(/\r?\n$/, '')
  }

  // Re-apply minimum non-empty base indentation of the original range if formatCode stripped it
  const origLines = original.split(/\r?\n/)
  const nonEmptyOrig = origLines.filter(l => l.trim().length > 0)
  if (nonEmptyOrig.length > 0) {
    const minIndent = nonEmptyOrig.reduce((min, l) => {
      const m = l.match(/^[ \t]*/)?.[0] || ''
      return min === null || m.length < min.length ? m : min
    }, null as string | null) || ''

    if (minIndent.length > 0) {
      const eol = original.includes('\r\n') ? '\r\n' : '\n'
      const fmtLines = result.split(/\r?\n/)
      const fmtNonEmpty = fmtLines.filter(l => l.trim().length > 0)
      const fmtMinLen = fmtNonEmpty.reduce((min, l) => {
        const len = (l.match(/^[ \t]*/)?.[0] || '').length
        return Math.min(min, len)
      }, Number.POSITIVE_INFINITY)
      if (fmtMinLen === 0) {
        result = fmtLines.map(l => (l.trim().length > 0 ? `${minIndent}${l}` : l)).join(eol)
      }
    }
  }

  return result
}

export class PickierFormattingProvider implements vscode.DocumentFormattingEditProvider, vscode.DocumentRangeFormattingEditProvider, vscode.OnTypeFormattingEditProvider {
  async provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken,
  ): Promise<vscode.TextEdit[]> {
    const extConfig = vscode.workspace.getConfiguration('pickier')
    if (!extConfig.get('enable', true) || token.isCancellationRequested) {
      return []
    }

    try {
      const workspaceRoot = getWorkspaceRootForDocument(document)
      const baseConfig = await getPickierConfig(workspaceRoot)
      const config = applyFormattingOptions(baseConfig, options)
      const { formatCode } = await import('pickier')
      const text = document.getText()
      const formatted = formatCode(text, config, document.fileName)

      if (formatted === text) {
        return []
      }

      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(text.length),
      )

      return [vscode.TextEdit.replace(fullRange, formatted)]
    }
    catch (error) {
      console.error('Pickier formatting error:', error)
      return []
    }
  }

  async provideDocumentRangeFormattingEdits(
    document: vscode.TextDocument,
    range: vscode.Range,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken,
  ): Promise<vscode.TextEdit[]> {
    const extConfig = vscode.workspace.getConfiguration('pickier')
    if (!extConfig.get('enable', true) || token.isCancellationRequested) {
      return []
    }

    try {
      const workspaceRoot = getWorkspaceRootForDocument(document)
      const baseConfig = await getPickierConfig(workspaceRoot)
      const config = applyFormattingOptions(baseConfig, options)
      const { formatCode } = await import('pickier')
      const text = document.getText(range)
      const rawFormatted = formatCode(text, config, document.fileName)
      const formatted = preserveRangeIndentationAndEol(text, rawFormatted)

      if (formatted === text) {
        return []
      }

      return [vscode.TextEdit.replace(range, formatted)]
    }
    catch (error) {
      console.error('Pickier range formatting error:', error)
      return []
    }
  }

  async provideOnTypeFormattingEdits(
    _document: vscode.TextDocument,
    _position: vscode.Position,
    _ch: string,
    _options: vscode.FormattingOptions,
    _token: vscode.CancellationToken,
  ): Promise<vscode.TextEdit[]> {
    return []
  }
}
