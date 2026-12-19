import type { LintIssue, RuleContext, RuleModule } from '../types'

const CODE_EXTS = /\.(?:ts|js|tsx|jsx|mts|mjs|cts|cjs)$/

export function codeOnly(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content: string, context: RuleContext): LintIssue[] => {
      if (!CODE_EXTS.test(context.filePath))
        return []
      return rule.check(content, context)
    },
    fix: rule.fix
      ? (content: string, context: RuleContext): string => {
          if (!CODE_EXTS.test(context.filePath))
            return content
          return rule.fix!(content, context)
        }
      : undefined,
  }
}

const MARKDOWN_EXTS = /\.(?:md|mdx|markdown)$/i

/**
 * A rule for any text file except Markdown, where spacing is syntax: two
 * trailing spaces are a hard line break, and runs of spaces align code
 * blocks and tables. The markdown plugin has its own rules for these.
 */
export function notMarkdown(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content: string, context: RuleContext): LintIssue[] => {
      if (MARKDOWN_EXTS.test(context.filePath))
        return []
      return rule.check(content, context)
    },
    fix: rule.fix
      ? (content: string, context: RuleContext): string => {
          if (MARKDOWN_EXTS.test(context.filePath))
            return content
          return rule.fix!(content, context)
        }
      : undefined,
  }
}

const STX_EXTS = /\.stx$/i
const STX_OR_HTML_EXTS = /\.(?:stx|html?)$/i

/** A rule about stx templates: what it checks is how stx renders markup. */
export function stxOnly(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content: string, context: RuleContext): LintIssue[] => {
      if (!STX_EXTS.test(context.filePath))
        return []
      return rule.check(content, context)
    },
    fix: rule.fix
      ? (content: string, context: RuleContext): string => {
          if (!STX_EXTS.test(context.filePath))
            return content
          return rule.fix!(content, context)
        }
      : undefined,
  }
}

/** A markup formatting rule that applies to both `.stx` templates and `.html`/`.htm` files. */
export function stxOrHtmlOnly(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content: string, context: RuleContext): LintIssue[] => {
      if (!STX_OR_HTML_EXTS.test(context.filePath))
        return []
      return rule.check(content, context)
    },
    fix: rule.fix
      ? (content: string, context: RuleContext): string => {
          if (!STX_OR_HTML_EXTS.test(context.filePath))
            return content
          return rule.fix!(content, context)
        }
      : undefined,
  }
}

export const SHELL_EXTS: RegExp = /\.(?:sh|bash|zsh|ksh|dash)$/i
export const SHELL_SHEBANG_RE: RegExp = /^#!\s*(?:\/usr\/bin\/env\s+(?:-S\s+)?|\/(?:usr\/(?:local\/)?)?bin\/)(?:ba|z|k|da)?sh\b/

export function shellOnly(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content: string, context: RuleContext): LintIssue[] => {
      if (!SHELL_EXTS.test(context.filePath) && !SHELL_SHEBANG_RE.test(content))
        return []
      return rule.check(content, context)
    },
    fix: rule.fix
      ? (content: string, context: RuleContext): string => {
          if (!SHELL_EXTS.test(context.filePath) && !SHELL_SHEBANG_RE.test(content))
            return content
          return rule.fix!(content, context)
        }
      : undefined,
  }
}

const PACKAGE_JSON_RE = /(?:^|[/\\])package\.json$/

export function packageJsonOnly(rule: RuleModule): RuleModule {
  return {
    meta: rule.meta,
    check: (content: string, context: RuleContext): LintIssue[] => {
      if (!PACKAGE_JSON_RE.test(context.filePath))
        return []
      return rule.check(content, context)
    },
    fix: rule.fix
      ? (content: string, context: RuleContext): string => {
          if (!PACKAGE_JSON_RE.test(context.filePath))
            return content
          return rule.fix!(content, context)
        }
      : undefined,
  }
}
