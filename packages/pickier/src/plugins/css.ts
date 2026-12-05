import type { PickierPlugin } from '../types'
import {
  cssColorHexCaseRule,
  cssNoDuplicatePropertiesRule,
  cssNoDuplicateSelectorsRule,
  cssNoEmptyBlocksRule,
  cssNoImportantRule,
  cssNoInvalidHexRule,
  cssNoTrailingSpacesRule,
  cssZeroUnitRule,
} from '../rules/css'

export const cssPlugin: PickierPlugin = {
  name: 'css',
  rules: {
    'no-trailing-spaces': cssNoTrailingSpacesRule,
    'color-hex-case': cssColorHexCaseRule,
    'zero-unit': cssZeroUnitRule,
    'no-invalid-hex': cssNoInvalidHexRule,
    'no-empty-blocks': cssNoEmptyBlocksRule,
    'no-duplicate-properties': cssNoDuplicatePropertiesRule,
    'no-duplicate-selectors': cssNoDuplicateSelectorsRule,
    'no-important': cssNoImportantRule,
  },
}
