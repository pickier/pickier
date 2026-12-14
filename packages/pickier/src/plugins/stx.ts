import type { PickierPlugin } from '../types'
import {
  noAriaHiddenOnFocusableRule,
  noDuplicateClassRule,
  noDuplicateIdRule,
  noStaticInlineStylesRule,
  noTargetBlankRule,
  noUnclosedTagsRule,
  noUnsafeRawHtmlRule,
  noUselessMustachesRule,
  preferButtonTypeRule,
  requireImgAltRule,
} from '../rules/stx/a11y-security'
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
import {
  consistentDirectiveStyleRule,
  noAutofocusRule,
  noDupeElseIfRule,
  noEmptyAttributeRule,
  noNestedInteractiveRule,
  noPositiveTabindexRule,
  validElseRule,
} from '../rules/stx/directives-and-a11y'
import {
  noAccesskeyRule,
  noDeprecatedHtmlTagsRule,
  noDuplicateMetaRule,
  noEmptyHeadingRule,
  noObsoleteAttributesRule,
  noRedundantRolesRule,
  noScriptUrlRule,
  noVoidElementChildrenRule,
  preferLoadingLazyRule,
  preferShorthandBooleanAttributeRule,
  requireIframeTitleRule,
  requireLangOnHtmlRule,
} from '../rules/stx/html-hygiene'
import { maxAttributesPerLineRule } from '../rules/stx/max-attributes-per-line'
import {
  noInlineDomAccessRule,
  noUnusedScriptImportsRule,
  scriptImportsRule,
  scriptNoVarRule,
  scriptPreferConstRule,
  scriptQuotesRule,
  scriptSortImportsRule,
} from '../rules/stx/script-blocks'
import {
  elementNewlineRule,
  htmlCommentContentSpacingRule,
  htmlIndentRule,
  htmlSelfClosingRule,
  mustacheInterpolationSpacingRule,
  paddingLineBetweenBlocksRule,
  stxNoMultipleEmptyLinesRule,
  stxNoTrailingSpacesRule,
} from '../rules/stx/template-formatting'
import { stxOnly, stxOrHtmlOnly } from './utils'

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
    'max-attributes-per-line': stxOrHtmlOnly(maxAttributesPerLineRule),
    'first-attribute-linebreak': stxOnly(firstAttributeLinebreakRule),
    'html-closing-bracket-newline': stxOnly(htmlClosingBracketNewlineRule),
    'html-closing-bracket-spacing': stxOnly(htmlClosingBracketSpacingRule),
    'html-self-closing': stxOnly(htmlSelfClosingRule),
    'mustache-interpolation-spacing': stxOnly(mustacheInterpolationSpacingRule),
    'no-useless-mustaches': stxOnly(noUselessMustachesRule),
    'no-duplicate-class': stxOnly(noDuplicateClassRule),
    'no-empty-attribute': stxOnly(noEmptyAttributeRule),
    'prefer-shorthand-boolean-attribute': stxOnly(preferShorthandBooleanAttributeRule),
    'consistent-directive-style': stxOnly(consistentDirectiveStyleRule),
    'html-comment-content-spacing': stxOnly(htmlCommentContentSpacingRule),
    'no-trailing-spaces': stxOnly(stxNoTrailingSpacesRule),
    'no-multiple-empty-lines': stxOnly(stxNoMultipleEmptyLinesRule),
    'html-indent': stxOnly(htmlIndentRule),

    // Component correctness, a11y & security
    'require-for-key': stxOnly(requireForKeyRule),
    'no-duplicate-attributes': stxOnly(noDuplicateAttributesRule),
    'no-duplicate-id': stxOnly(noDuplicateIdRule),
    'no-unclosed-tags': stxOnly(noUnclosedTagsRule),
    'no-use-if-with-for': stxOnly(noUseIfWithForRule),
    'no-empty-block': stxOnly(noEmptyBlockRule),
    'component-name-casing': stxOnly(componentNameCasingRule),
    'no-lone-template': stxOnly(noLoneTemplateRule),
    'no-textarea-mustache': stxOnly(noTextareaMustacheRule),
    'prefer-button-type': stxOnly(preferButtonTypeRule),
    'no-target-blank': stxOnly(noTargetBlankRule),
    'require-img-alt': stxOnly(requireImgAltRule),
    'no-aria-hidden-on-focusable': stxOnly(noAriaHiddenOnFocusableRule),
    'no-nested-interactive': stxOnly(noNestedInteractiveRule),
    'no-positive-tabindex': stxOnly(noPositiveTabindexRule),
    'no-script-url': stxOnly(noScriptUrlRule),
    'no-deprecated-html-tags': stxOnly(noDeprecatedHtmlTagsRule),
    'require-iframe-title': stxOnly(requireIframeTitleRule),
    'no-redundant-roles': stxOnly(noRedundantRolesRule),
    'no-void-element-children': stxOnly(noVoidElementChildrenRule),
    'no-empty-heading': stxOnly(noEmptyHeadingRule),
    'require-lang-on-html': stxOnly(requireLangOnHtmlRule),
    'no-accesskey': stxOnly(noAccesskeyRule),
    'no-obsolete-attributes': stxOnly(noObsoleteAttributesRule),
    'no-duplicate-meta': stxOnly(noDuplicateMetaRule),
    'prefer-loading-lazy': stxOnly(preferLoadingLazyRule),
    'valid-else': stxOnly(validElseRule),
    'no-dupe-else-if': stxOnly(noDupeElseIfRule),
    'no-autofocus': stxOnly(noAutofocusRule),
    'no-static-inline-styles': stxOnly(noStaticInlineStylesRule),
    'no-unsafe-raw-html': stxOnly(noUnsafeRawHtmlRule),

    // Embedded <script> block rules
    'script-no-var': stxOnly(scriptNoVarRule),
    'script-prefer-const': stxOnly(scriptPreferConstRule),
    'script-quotes': stxOnly(scriptQuotesRule),
    'script-sort-imports': stxOnly(scriptSortImportsRule),
    'script-imports': stxOnly(scriptImportsRule),
    'no-unused-script-imports': stxOnly(noUnusedScriptImportsRule),
    // Not `stxOnly`: this rule also lints browser-side `.ts` files a project
    // opts in with its `browserGlobs` option, so it gates on file type itself.
    'no-inline-dom-access': noInlineDomAccessRule,
  },
}
