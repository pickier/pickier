import type { LintIssue, RuleContext, RuleModule } from '../../types'

export const noMixedSpacesAndTabsRule: RuleModule = {
  meta: {
    docs: 'Disallow mixed spaces and tabs for indentation',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Only check leading whitespace (indentation)
      const indent = line.match(/^(\s*)/)?.[1] || ''
      if (!indent)
        continue

      const hasTabs = indent.includes('\t')
      const hasSpaces = indent.includes(' ')

      if (hasTabs && hasSpaces) {
        issues.push({
          filePath: context.filePath,
          line: i + 1,
          column: 1,
          ruleId: 'style/no-mixed-spaces-and-tabs',
          message: 'Mixed spaces and tabs in indentation',
          severity: 'warning',
          help: 'Use either spaces or tabs for indentation, not both.',
        })
      }
    }

    return issues
  },
  fix(content: string, context: RuleContext): string {
    const eol = content.includes('\r\n') ? '\r\n' : '\n'
    const lines = content.split(/\r?\n/)
    const indentStyle = context.config?.format?.indentStyle ?? 'spaces'
    const indentSize = Math.max(1, context.config?.format?.indent ?? 2)
    const tabSpaces = ' '.repeat(indentSize)
    let changed = false

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      const match = line.match(/^([ \t]+)/)
      if (!match)
        continue
      const indent = match[1]!
      if (!indent.includes('\t') || !indent.includes(' '))
        continue

      let fixedIndent: string
      if (indentStyle === 'tabs') {
        let tabs = 0
        let spaces = 0
        for (let j = 0; j < indent.length; j++) {
          if (indent[j] === '\t')
            tabs++
          else
            spaces++
        }
        fixedIndent = '\t'.repeat(Math.max(1, tabs + Math.round(spaces / indentSize)))
      }
      else {
        fixedIndent = indent.replace(/\t/g, tabSpaces)
      }
      lines[i] = fixedIndent + line.slice(indent.length)
      changed = true
    }

    return changed ? lines.join(eol) : content
  },
}
