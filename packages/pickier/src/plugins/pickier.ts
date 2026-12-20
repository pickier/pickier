import type { PickierPlugin } from '../types'
// Import rules
import { noHandrolledMigrationsRule } from '../rules/general/no-handrolled-migrations'
import { noInlineRouteHandlersRule } from '../rules/general/no-inline-route-handlers'
import { noUnusedVarsRule } from '../rules/general/no-unused-vars'
import { preferConstRule } from '../rules/general/prefer-const'
import { preferTemplate } from '../rules/general/prefer-template'
import { stacksRouteHygieneRule } from '../rules/general/stacks-route-hygiene'
import { firstRule } from '../rules/imports/first'
import { importDedupeRule } from '../rules/imports/import-dedupe'
import { noUnusedImportsRule } from '../rules/imports/no-unused-imports'
import { namedRule } from '../rules/imports/named'
import { noCycleRule } from '../rules/imports/no-cycle'
import { noDuplicateImportsRule } from '../rules/imports/no-duplicate-imports'
import { noImportDistRule } from '../rules/imports/no-import-dist'
import { noImportNodeModulesByPathRule } from '../rules/imports/no-import-node-modules-by-path'
import { noUnresolvedRule } from '../rules/imports/no-unresolved'
import { sortExportsRule } from '../rules/sort/exports'
import { sortHeritageClausesRule } from '../rules/sort/heritage-clauses'
import { sortImportsRule } from '../rules/sort/imports'
import { sortKeysRule } from '../rules/sort/keys'
import { sortNamedImportsRule } from '../rules/sort/named-imports'
import { sortObjectsRule } from '../rules/sort/objects'
import { topLevelFunctionRule } from '../rules/style/top-level-function'
import { sortTailwindClassesRule } from '../rules/sort/tailwind-classes'
import { noMarginSpacedComponentsRule } from '../rules/stx/no-margin-spaced-components'
import { codeOnly, notMarkdown, stxOnly } from './utils'

export const pickierPlugin: PickierPlugin = {
  name: 'pickier',
  rules: {
    // Sort rules
    'sort-exports': codeOnly(sortExportsRule),
    'sort-objects': codeOnly(sortObjectsRule),
    'sort-imports': codeOnly(sortImportsRule),
    'sort-named-imports': codeOnly(sortNamedImportsRule),
    'sort-heritage-clauses': codeOnly(sortHeritageClausesRule),
    'sort-keys': codeOnly(sortKeysRule),

    // Import rules
    'import-dedupe': codeOnly(importDedupeRule),
    'no-unused-imports': codeOnly(noUnusedImportsRule),
    'import-first': codeOnly(firstRule),
    'import-named': codeOnly(namedRule),
    'import-no-cycle': codeOnly(noCycleRule),
    'import-no-unresolved': codeOnly(noUnresolvedRule),
    'no-import-dist': codeOnly(noImportDistRule),
    'no-import-node-modules-by-path': codeOnly(noImportNodeModulesByPathRule),
    'no-duplicate-imports': codeOnly(noDuplicateImportsRule),

    // Style rules
    'top-level-function': codeOnly(topLevelFunctionRule),

    // Tailwind
    // Class lists in Markdown are examples in the prose, often deliberately unsorted
    'sort-tailwind-classes': notMarkdown(sortTailwindClassesRule),

    // stx
    // A component's wrapper takes no box, so a sibling margin never reaches it
    'no-margin-spaced-components': stxOnly(noMarginSpacedComponentsRule),

    // Stacks / model-driven migrations & route hygiene
    'no-handrolled-migrations': noHandrolledMigrationsRule,
    'no-inline-route-handlers': codeOnly(noInlineRouteHandlersRule),
    'stacks-route-hygiene': codeOnly(stacksRouteHygieneRule),

    // General rules (also registered in general plugin for backward compat)
    'prefer-const': codeOnly(preferConstRule),
    'prefer-template': codeOnly(preferTemplate),
    'no-unused-vars': codeOnly(noUnusedVarsRule),
  },
}
