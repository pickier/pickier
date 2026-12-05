import type { PickierPlugin } from '../types'
import { cssPlugin } from './css'
import { eslintPlugin } from './eslint'
import { generalPlugin } from './general'
import { jsonPlugin } from './json'
import { lockfilePlugin } from './lockfile'
import { markdownPlugin } from './markdown'
import { nodePlugin } from './node'
import { perfectionistPlugin } from './perfectionist'
import { publintPlugin } from './publint'
import { pickierPlugin } from './pickier'
import { qualityPlugin } from './quality'
import { regexpPlugin } from './regexp'
import { securityPlugin } from './security'
import { shellPlugin } from './shell'
import { spellPlugin } from './spell'
import { stxPlugin } from './stx'
import { stylePlugin } from './style'
import { tsPlugin } from './ts'
import { unusedImportsPlugin } from './unused-imports'
import { yamlPlugin } from './yaml'

export function getAllPlugins(): PickierPlugin[] {
  return [
    eslintPlugin, // Legacy eslint/ prefix for backward compatibility
    generalPlugin, // New general/ prefix for error detection rules
    qualityPlugin, // New quality/ prefix for best practices & code quality
    pickierPlugin, // pickier/ prefix for pickier-specific rules
    stylePlugin, // style/ prefix for style rules
    regexpPlugin, // regexp/ prefix for regex rules
    tsPlugin, // ts/ prefix for TypeScript rules
    markdownPlugin, // markdown/ prefix for markdown rules
    shellPlugin, // shell/ prefix for shell script rules
    stxPlugin, // stx/ prefix for STX template & component rules
    cssPlugin, // css/ prefix for CSS stylesheet rules
    jsonPlugin, // json/ prefix for JSON & JSONC validation rules
    yamlPlugin, // yaml/ prefix for YAML validation rules
    securityPlugin, // security/ prefix for opt-in security & secret hygiene rules
    spellPlugin, // spell/ prefix for spell-check rules (requires ts-spell-check)
    nodePlugin, // node/ prefix for Node.js-specific rules
    lockfilePlugin, // lockfile/ prefix for lockfile security rules
    publintPlugin, // publint/ prefix for package.json validation rules
    unusedImportsPlugin, // unused-imports/ prefix for compatibility
    perfectionistPlugin, // perfectionist/ prefix for compatibility
  ]
}
