import type { PickierPlugin, RuleModule } from '../types'
import {
  jsonNoCommentsRule,
  jsonNoDuplicateKeysRule,
  jsonNoTrailingCommaRule,
  jsonSortKeysRule,
  validJsonRule,
} from '../rules/json'

const JSON_EXT_RE = /\.jsonc?$/i

function jsonOnly(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content, ctx) => JSON_EXT_RE.test(ctx.filePath) ? rule.check(content, ctx) : [],
    fix: rule.fix ? (content, ctx) => JSON_EXT_RE.test(ctx.filePath) ? rule.fix!(content, ctx) : content : undefined,
  }
}

export const jsonPlugin: PickierPlugin = {
  name: 'json',
  rules: {
    'no-trailing-comma': jsonOnly(jsonNoTrailingCommaRule),
    'no-comments': jsonOnly(jsonNoCommentsRule),
    'no-duplicate-keys': jsonOnly(jsonNoDuplicateKeysRule),
    'valid-json': jsonOnly(validJsonRule),
    'sort-keys': jsonOnly(jsonSortKeysRule),
  },
}
