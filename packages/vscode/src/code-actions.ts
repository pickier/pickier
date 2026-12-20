import * as vscode from 'vscode'
import { getPickierConfig, getWorkspaceRootForDocument } from './config'

const FIXABLE_BUILT_IN_RULES = new Set([
  'noDebugger',
  'no-debugger',
  'quotes',
  'indent',
])

let cachedFixableRuleIds: Set<string> | null = null

async function getFixableRuleIds(): Promise<Set<string>> {
  if (cachedFixableRuleIds)
    return cachedFixableRuleIds
  const ids = new Set<string>(FIXABLE_BUILT_IN_RULES)
  try {
    const pickier: any = await import('pickier')
    if (typeof pickier.getAllPlugins === 'function') {
      for (const plugin of pickier.getAllPlugins()) {
        for (const [ruleName, rule] of Object.entries<any>(plugin.rules || {})) {
          if (typeof rule?.fix === 'function') {
            ids.add(`${plugin.name}/${ruleName}`)
            ids.add(ruleName)
          }
        }
      }
    }
  }
  catch {
    // Fallback to built-ins + common patterns
  }
  cachedFixableRuleIds = ids
  return ids
}

function getSourceFixAllPickierKind(): vscode.CodeActionKind {
  const base = vscode.CodeActionKind.SourceFixAll
  return typeof base?.append === 'function' ? base.append('pickier') : base
}

function formatDisableLineComment(languageId: string, ruleId: string, indent: string): string | null {
  switch (languageId) {
    case 'markdown':
    case 'html':
    case 'stx':
      return `${indent}<!-- eslint-disable-next-line ${ruleId} -->\n`
    case 'shellscript':
    case 'yaml':
      return `${indent}# eslint-disable-next-line ${ruleId}\n`
    case 'css':
      return `${indent}/* eslint-disable-next-line ${ruleId} */\n`
    case 'json':
      return null
    default:
      return `${indent}// eslint-disable-next-line ${ruleId}\n`
  }
}

function formatDisableFileComment(languageId: string, ruleId: string): string | null {
  switch (languageId) {
    case 'markdown':
    case 'html':
    case 'stx':
      return `<!-- eslint-disable ${ruleId} -->\n`
    case 'shellscript':
    case 'yaml':
      return `# eslint-disable ${ruleId}\n`
    case 'json':
      return null
    default:
      return `/* eslint-disable ${ruleId} */\n`
  }
}

async function runFixText(text: string, cfg: any, filePath: string): Promise<string> {
  const pickier: any = await import('pickier')
  let out = text
  if (typeof pickier.fixText === 'function')
    out = await pickier.fixText(out, cfg, filePath)
  if (typeof pickier.formatCode === 'function')
    out = pickier.formatCode(out, cfg, filePath)
  return out
}

export class PickierCodeActionProvider implements vscode.CodeActionProvider {
  public static readonly providedCodeActionKinds: readonly vscode.CodeActionKind[] = [
    vscode.CodeActionKind.QuickFix,
    vscode.CodeActionKind.SourceFixAll,
    getSourceFixAllPickierKind(),
  ]

  async provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.CodeAction[] | undefined> {
    const config = vscode.workspace.getConfiguration('pickier')

    if (!config.get('enable', true) || !config.get('codeActions.enable', true)) {
      return undefined
    }

    if (token.isCancellationRequested) {
      return []
    }

    const actions: vscode.CodeAction[] = []

    // Handle "Fix All" code action (including editor.codeActionsOnSave)
    if (context.only?.contains(vscode.CodeActionKind.SourceFixAll)) {
      const fixAllAction = await this.createFixAllAction(document, token)
      if (fixAllAction) {
        actions.push(fixAllAction)
      }
      return actions
    }

    // Handle specific diagnostics (quick fixes)
    for (const diagnostic of context.diagnostics) {
      if (token.isCancellationRequested)
        break
      if (diagnostic.source !== 'pickier') {
        continue
      }

      // Add fix action
      const fixAction = await this.createFixAction(document, diagnostic, token)
      if (fixAction) {
        actions.push(fixAction)
      }

      // Add "Disable rule for this line" action
      const disableLineAction = this.createDisableRuleForLineAction(document, diagnostic, range)
      if (disableLineAction) {
        actions.push(disableLineAction)
      }

      // Add "Disable rule for entire file" action
      const disableFileAction = this.createDisableRuleForFileAction(document, diagnostic)
      if (disableFileAction) {
        actions.push(disableFileAction)
      }

      // Add "Show rule documentation" action
      const docsAction = this.createShowRuleDocsAction(diagnostic)
      if (docsAction) {
        actions.push(docsAction)
      }
    }

    return actions
  }

  private async createFixAllAction(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
  ): Promise<vscode.CodeAction | undefined> {
    if (token.isCancellationRequested)
      return undefined

    const action = new vscode.CodeAction(
      'Fix all auto-fixable Pickier issues',
      getSourceFixAllPickierKind(),
    )

    try {
      const workspaceRoot = getWorkspaceRootForDocument(document)
      const cfg = await getPickierConfig(workspaceRoot)
      const text = document.getText()
      const fixed = await runFixText(text, cfg, document.fileName)
      if (token.isCancellationRequested)
        return undefined

      if (fixed !== text) {
        const edit = new vscode.WorkspaceEdit()
        const fullRange = new vscode.Range(
          document.positionAt(0),
          document.positionAt(text.length),
        )
        edit.replace(document.uri, fullRange, fixed)
        action.edit = edit
      }
    }
    catch {
      action.command = {
        title: 'Fix all auto-fixable issues',
        command: 'pickier.fixAll',
        arguments: [document],
      }
    }

    action.isPreferred = false
    return action
  }

  private async createFixAction(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    token: vscode.CancellationToken,
  ): Promise<vscode.CodeAction | undefined> {
    if (token.isCancellationRequested) {
      return undefined
    }

    const ruleId = diagnostic.code?.toString()
    if (!ruleId) {
      return undefined
    }

    try {
      const hasFix = await this.checkIfRuleHasFix(ruleId)
      if (!hasFix) {
        return undefined
      }

      const action = new vscode.CodeAction(
        `Fix: ${diagnostic.message}`,
        vscode.CodeActionKind.QuickFix,
      )

      action.diagnostics = [diagnostic]
      action.isPreferred = true

      // Execute the fix
      action.command = {
        title: 'Fix issue',
        command: 'pickier.applyFix',
        arguments: [document, diagnostic],
      }

      return action
    }
    catch (error) {
      console.error('Error creating fix action:', error)
      return undefined
    }
  }

  private async checkIfRuleHasFix(ruleId: string): Promise<boolean> {
    const fixableIds = await getFixableRuleIds()
    if (fixableIds.has(ruleId))
      return true
    const bare = ruleId.includes('/') ? ruleId.slice(ruleId.indexOf('/') + 1) : ruleId
    if (fixableIds.has(bare))
      return true
    const fixablePatterns = ['sort-', 'prefer-', 'import-dedupe', 'organize']
    return fixablePatterns.some(pattern => ruleId.includes(pattern))
  }

  private createDisableRuleForLineAction(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    _range: vscode.Range | vscode.Selection,
  ): vscode.CodeAction | undefined {
    const ruleId = diagnostic.code?.toString()
    if (!ruleId) {
      return undefined
    }

    const line = diagnostic.range.start.line
    const lineText = document.lineAt(line).text
    const indent = lineText.match(/^\s*/)?.[0] || ''
    const comment = formatDisableLineComment(document.languageId, ruleId, indent)
    if (!comment)
      return undefined

    const action = new vscode.CodeAction(
      `Disable ${ruleId} for this line`,
      vscode.CodeActionKind.QuickFix,
    )

    action.diagnostics = [diagnostic]

    const edit = new vscode.WorkspaceEdit()
    edit.insert(document.uri, new vscode.Position(line, 0), comment)

    action.edit = edit
    action.isPreferred = false

    return action
  }

  private createDisableRuleForFileAction(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
  ): vscode.CodeAction | undefined {
    const ruleId = diagnostic.code?.toString()
    if (!ruleId) {
      return undefined
    }

    const comment = formatDisableFileComment(document.languageId, ruleId)
    if (!comment)
      return undefined

    const action = new vscode.CodeAction(
      `Disable ${ruleId} for entire file`,
      vscode.CodeActionKind.QuickFix,
    )

    action.diagnostics = [diagnostic]

    // Preserve leading shebang on line 0 (`#!/usr/bin/env ...`)
    const firstLine = document.lineCount > 0 ? document.lineAt(0).text : ''
    const insertLine = firstLine.startsWith('#!') ? 1 : 0

    const edit = new vscode.WorkspaceEdit()
    edit.insert(document.uri, new vscode.Position(insertLine, 0), comment)

    action.edit = edit
    action.isPreferred = false

    return action
  }

  private createShowRuleDocsAction(
    diagnostic: vscode.Diagnostic,
  ): vscode.CodeAction | undefined {
    const ruleId = diagnostic.code?.toString()
    if (!ruleId) {
      return undefined
    }

    const action = new vscode.CodeAction(
      `📖 View documentation for ${ruleId}`,
      vscode.CodeActionKind.QuickFix,
    )

    action.diagnostics = [diagnostic]
    action.command = {
      title: 'Show Rule Documentation',
      command: 'pickier.showRuleDocumentation',
      arguments: [ruleId],
    }
    action.isPreferred = false

    return action
  }
}

export async function applyFix(
  document: vscode.TextDocument,
  _diagnostic: vscode.Diagnostic,
): Promise<void> {
  try {
    const workspaceRoot = getWorkspaceRootForDocument(document)
    const cfg = await getPickierConfig(workspaceRoot)

    const text = document.getText()
    const fixed = await runFixText(text, cfg, document.fileName)

    if (fixed !== text) {
      const edit = new vscode.WorkspaceEdit()
      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(text.length),
      )
      edit.replace(document.uri, fullRange, fixed)
      await vscode.workspace.applyEdit(edit)
    }
  }
  catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    vscode.window.showErrorMessage(`Failed to apply fix: ${errorMessage}`)
  }
}

export async function fixAllInDocument(document: vscode.TextDocument): Promise<void> {
  try {
    const workspaceRoot = getWorkspaceRootForDocument(document)
    const cfg = await getPickierConfig(workspaceRoot)

    const text = document.getText()
    const fixed = await runFixText(text, cfg, document.fileName)

    if (fixed !== text) {
      const edit = new vscode.WorkspaceEdit()
      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(text.length),
      )
      edit.replace(document.uri, fullRange, fixed)
      await vscode.workspace.applyEdit(edit)

      vscode.window.showInformationMessage('Pickier: All auto-fixable issues fixed')
    }
    else {
      vscode.window.showInformationMessage('Pickier: No fixable issues found')
    }
  }
  catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    vscode.window.showErrorMessage(`Failed to fix all issues: ${errorMessage}`)
  }
}
