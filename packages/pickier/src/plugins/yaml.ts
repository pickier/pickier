import type { PickierPlugin, RuleModule } from '../types'
import {
  validYamlRule,
  yamlNoDuplicateKeysRule,
  yamlNoTabsRule,
  yamlNoTrailingSpacesRule,
} from '../rules/yaml'

const YAML_EXT_RE = /\.ya?ml$/i

function yamlOnly(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content, ctx) => YAML_EXT_RE.test(ctx.filePath) ? rule.check(content, ctx) : [],
    fix: rule.fix ? (content, ctx) => YAML_EXT_RE.test(ctx.filePath) ? rule.fix!(content, ctx) : content : undefined,
  }
}

export const yamlPlugin: PickierPlugin = {
  name: 'yaml',
  rules: {
    'no-tabs': yamlOnly(yamlNoTabsRule),
    'no-trailing-spaces': yamlOnly(yamlNoTrailingSpacesRule),
    'no-duplicate-keys': yamlOnly(yamlNoDuplicateKeysRule),
    'valid-yaml': yamlOnly(validYamlRule),
  },
}
