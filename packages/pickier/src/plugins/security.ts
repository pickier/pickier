import type { PickierPlugin } from '../types'
import {
  noDocumentWriteRule,
  noHardcodedSecretsRule,
  noImpliedEvalRule,
  noInnerHtmlRule,
} from '../rules/security'

export const securityPlugin: PickierPlugin = {
  name: 'security',
  rules: {
    'no-hardcoded-secrets': noHardcodedSecretsRule,
    'no-inner-html': noInnerHtmlRule,
    'no-document-write': noDocumentWriteRule,
    'no-implied-eval': noImpliedEvalRule,
  },
}
