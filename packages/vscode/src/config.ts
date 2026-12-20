import * as fs from 'node:fs'
import * as path from 'node:path'
import * as vscode from 'vscode'

const cachedConfigs = new Map<string, any>()
const configWatchers = new Map<string, vscode.FileSystemWatcher>()

export function getWorkspaceRootForDocument(document?: vscode.TextDocument): string | undefined {
  if (document && typeof vscode.workspace.getWorkspaceFolder === 'function') {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri)
    if (folder)
      return folder.uri.fsPath
  }
  const workspaceFolders = vscode.workspace.workspaceFolders
  if (workspaceFolders && workspaceFolders.length > 0)
    return workspaceFolders[0].uri.fsPath
  return undefined
}

export async function getPickierConfig(workspaceRoot?: string): Promise<any> {
  if (!workspaceRoot) {
    const workspaceFolders = vscode.workspace.workspaceFolders
    if (!workspaceFolders || workspaceFolders.length === 0) {
      throw new Error('No workspace folder found')
    }
    workspaceRoot = workspaceFolders[0].uri.fsPath
  }

  // Return cached config for this workspace root if available
  if (cachedConfigs.has(workspaceRoot)) {
    return cachedConfigs.get(workspaceRoot)
  }

  const pickierModule: any = await import('pickier')
  const { defaultConfig } = pickierModule

  // Never execute untrusted workspace JS/TS config files
  if (vscode.workspace.isTrusted === false) {
    cachedConfigs.set(workspaceRoot, defaultConfig)
    return defaultConfig
  }

  const config = vscode.workspace.getConfiguration('pickier')
  const configPath = config.get<string>('configPath', '')

  try {
    // If a specific config path is provided, try to load that exact file first
    if (configPath) {
      const fullConfigPath = path.resolve(workspaceRoot, configPath)
      try {
        if (typeof pickierModule.loadConfigFromPath === 'function' && fs.existsSync(fullConfigPath) && fs.statSync(fullConfigPath).isFile()) {
          const customConfig = await pickierModule.loadConfigFromPath(fullConfigPath)
          cachedConfigs.set(workspaceRoot, customConfig)
          return customConfig
        }
      }
      catch (error) {
        console.warn(`Failed to load config from ${fullConfigPath}:`, error)
      }
    }

    // Check if loadConfig is available (it's from bunfig package)
    let loadConfig: any
    try {
      const bunfigModule = await import('bunfig')
      loadConfig = bunfigModule.loadConfig
    }
    catch {
      cachedConfigs.set(workspaceRoot, defaultConfig)
      return defaultConfig
    }

    if (configPath) {
      const fullConfigPath = path.resolve(workspaceRoot, configPath)
      const isFile = fs.existsSync(fullConfigPath) && fs.statSync(fullConfigPath).isFile()
      const cwd = isFile ? path.dirname(fullConfigPath) : fullConfigPath
      try {
        const customConfig = await loadConfig({
          name: 'pickier',
          defaultConfig,
          cwd,
        })
        cachedConfigs.set(workspaceRoot, customConfig)
        return customConfig
      }
      catch (error) {
        console.warn(`Failed to load config from ${fullConfigPath}:`, error)
      }
    }

    // Try to load config from workspace root using bunfig
    const loadedConfig = await loadConfig({
      name: 'pickier',
      defaultConfig,
      cwd: workspaceRoot,
    })

    cachedConfigs.set(workspaceRoot, loadedConfig)
    return loadedConfig
  }
  catch (error) {
    console.error('Failed to load pickier config:', error)
    return defaultConfig
  }
}

export function clearConfigCache(workspaceRoot?: string): void {
  if (workspaceRoot)
    cachedConfigs.delete(workspaceRoot)
  else
    cachedConfigs.clear()
}

export function watchConfigFile(
  workspaceRoot: string,
  onChange: () => void,
): vscode.FileSystemWatcher {
  // Dispose existing watcher for this workspace root if any
  const existing = configWatchers.get(workspaceRoot)
  if (existing) {
    existing.dispose()
  }

  // Watch for config file changes (including .config/pickier.*)
  const configPatterns = [
    'pickier.config.{ts,js,mjs,cjs,json}',
    '.config/pickier.{ts,js,mjs,cjs,json}',
    '.pickierrc.{json,js,ts}',
    'package.json',
  ]

  const pattern = new vscode.RelativePattern(
    workspaceRoot,
    `{${configPatterns.join(',')}}`,
  )
  const watcher = vscode.workspace.createFileSystemWatcher(pattern)

  const handleChange = () => {
    clearConfigCache(workspaceRoot)
    onChange()
  }

  watcher.onDidChange(handleChange)
  watcher.onDidCreate(handleChange)
  watcher.onDidDelete(handleChange)

  configWatchers.set(workspaceRoot, watcher)
  return watcher
}

export function disposeConfigWatcher(): void {
  for (const [, watcher] of configWatchers) {
    watcher.dispose()
  }
  configWatchers.clear()
}
