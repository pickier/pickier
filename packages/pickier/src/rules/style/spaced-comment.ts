import type { LintIssue, RuleContext, RuleModule } from '../../types'
import { lexSource } from '../../lexer'

export const spacedCommentRule: RuleModule = {
  meta: {
    docs: 'Require space after // and /* in comments',
    recommended: true,
  },
  check(content: string, context: RuleContext): LintIssue[] {
    const issues: LintIssue[] = []
    if (!content.includes('//') && !content.includes('/*'))
      return issues
    const lines = content.split(/\r?\n/)

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      // Check line comments: // without space
      const lineCommentIdx = line.indexOf('//')
      if (lineCommentIdx !== -1) {
        // Ensure it's not inside a string
        const before = line.slice(0, lineCommentIdx)
        const singles = (before.match(/'/g) || []).length
        const doubles = (before.match(/"/g) || []).length
        const backticks = (before.match(/`/g) || []).length

        if (singles % 2 === 0 && doubles % 2 === 0 && backticks % 2 === 0) {
          // Check for URL patterns (http:// or https://)
          if (!before.match(/https?:$/)) {
            const afterSlashes = line.slice(lineCommentIdx + 2)
            // Allow ///, //!, and empty comments
            if (afterSlashes.length > 0 && afterSlashes[0] !== ' ' && afterSlashes[0] !== '\t' && afterSlashes[0] !== '/' && afterSlashes[0] !== '!') {
              issues.push({
                filePath: context.filePath,
                line: i + 1,
                column: lineCommentIdx + 3,
                ruleId: 'style/spaced-comment',
                message: 'Missing space after \'//\'',
                severity: 'warning',
                help: 'Add a space after // in comments.',
              })
            }
          }
        }
      }

      // Check block comments: /* without space (but not /**)
      const blockIdx = line.indexOf('/*')
      if (blockIdx !== -1 && line[blockIdx + 2] !== '*' && line[blockIdx + 2] !== '!') {
        const before = line.slice(0, blockIdx)
        const singles = (before.match(/'/g) || []).length
        const doubles = (before.match(/"/g) || []).length
        const backticks = (before.match(/`/g) || []).length

        if (singles % 2 === 0 && doubles % 2 === 0 && backticks % 2 === 0) {
          const afterSlashes = line.slice(blockIdx + 2)
          if (afterSlashes.length > 0 && afterSlashes[0] !== ' ' && afterSlashes[0] !== '\t' && afterSlashes[0] !== '\n') {
            issues.push({
              filePath: context.filePath,
              line: i + 1,
              column: blockIdx + 3,
              ruleId: 'style/spaced-comment',
              message: 'Missing space after \'/*\'',
              severity: 'warning',
              help: 'Add a space after /* in comments.',
            })
          }
        }
      }
    }

    return issues
  },
  fix(content: string): string {
    if (!content.includes('//') && !content.includes('/*'))
      return content
    // Use the lexer so only real comment tokens are modified — never URLs,
    // glob strings ('**/*.ts'), quoted strings, template literals, or regexes.
    const { regions } = lexSource(content)
    const inserts: number[] = []

    for (const r of regions) {
      if (r.kind !== 'comment' || r.start >= r.end)
        continue
      const first = content[r.start]
      if (first === ' ' || first === '\t' || first === '\n' || first === '\r' || first === '!')
        continue
      const opener = content.slice(r.start - 2, r.start)
      if (opener === '//') {
        // Allow `///` triple-slash directives
        if (first === '/')
          continue
        inserts.push(r.start)
      }
      else if (opener === '/*') {
        // Allow `/**` JSDoc comments
        if (first === '*')
          continue
        inserts.push(r.start)
      }
    }

    if (inserts.length === 0)
      return content

    let out = content
    for (let i = inserts.length - 1; i >= 0; i--) {
      const pos = inserts[i]!
      out = `${out.slice(0, pos)} ${out.slice(pos)}`
    }
    return out
  },
}
