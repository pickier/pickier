import type { PickierPlugin } from '../types'
import {
  attributeQuotesRule,
  attributesOrderRule,
  firstAttributeLinebreakRule,
  htmlClosingBracketNewlineRule,
  htmlClosingBracketSpacingRule,
  noMultiSpacesRule,
  noSpacesAroundEqualSignsInAttributeRule,
} from '../rules/stx/attribute-formatting'
import {
  componentNameCasingRule,
  noDuplicateAttributesRule,
  noEmptyBlockRule,
  noLoneTemplateRule,
  noTextareaMustacheRule,
  noUseIfWithForRule,
  requireForKeyRule,
} from '../rules/stx/component-rules'
import { maxAttributesPerLineRule } from '../rules/stx/max-attributes-per-line'
import {
  noUnusedScriptImportsRule,
  scriptImportsRule,
  scriptPreferConstRule,
} from '../rules/stx/script-blocks'
import {
  elementNewlineRule,
  htmlCommentContentSpacingRule,
  htmlIndentRule,
  htmlSelfClosingRule,
  mustacheInterpolationSpacingRule,
  paddingLineBetweenBlocksRule,
} from '../rules/stx/template-formatting'
import { stxOnly } from './utils'

/**
 * STX template and component linting plugin (`stx/*`).
 *
 * Order matters for `--fix`: structural rules (`padding-line-between-blocks`,
 * `element-newline`, attribute normalization, `max-attributes-per-line`) run
 * BEFORE `html-indent` so multi-pass fixing converges cleanly in a single run.
 */
export const stxPlugin: PickierPlugin = {
  name: 'stx',
  rules: {
    // Structural & layout rules
    'padding-line-between-blocks': stxOnly(paddingLineBetweenBlocksRule),
    'element-newline': stxOnly(elementNewlineRule),

    // Attribute formatting & ordering
    'no-spaces-around-equal-signs-in-attribute': stxOnly(noSpacesAroundEqualSignsInAttributeRule),
    'no-multi-spaces': stxOnly(noMultiSpacesRule),
    'attribute-quotes': stxOnly(attributeQuotesRule),
    'attributes-order': stxOnly(attributesOrderRule),
    'max-attributes-per-line': stxOnly(maxAttributesPerLineRule),
    'first-attribute-linebreak': stxOnly(firstAttributeLinebreakRule),
    'html-closing-bracket-newline': stxOnly(htmlClosingBracketNewlineRule),
    'html-closing-bracket-spacing': stxOnly(htmlClosingBracketSpacingRule),
    'html-self-closing': stxOnly(htmlSelfClosingRule),
    'mustache-interpolation-spacing': stxOnly(mustacheInterpolationSpacingRule),
    'html-comment-content-spacing': stxOnly(htmlCommentContentSpacingRule),
    'html-indent': stxOnly(htmlIndentRule),

    // Component correctness & directive safety
    'require-for-key': stxOnly(requireForKeyRule),
    'no-duplicate-attributes': stxOnly(noDuplicateAttributesRule),
    'no-use-if-with-for': stxOnly(noUseIfWithForRule),
    'no-empty-block': stxOnly(noEmptyBlockRule),
    'component-name-casing': stxOnly(componentNameCasingRule),
    'no-lone-template': stxOnly(noLoneTemplateRule),
    'no-textarea-mustache': stxOnly(noTextareaMustacheRule),

    // Embedded <script> block rules
    'script-prefer-const': stxOnly(scriptPreferConstRule),
    'script-imports': stxOnly(scriptImportsRule),
    'no-unused-script-imports': stxOnly(noUnusedScriptImportsRule),
  },
}
