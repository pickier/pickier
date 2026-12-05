import { describe, expect, it } from 'bun:test'
import { listMarkerSpaceRule } from '../../../src/rules/markdown/list-marker-space'

const ctx = { filePath: 'doc.md', options: {} } as Parameters<typeof listMarkerSpaceRule.check>[1]

const doc = [
  '# Routes',
  '',
  '-  a real list item with two spaces',
  '',
  '```typescript',
  '/**',
  ' * @openapi',
  ' * /api/users:',
  ' *   get:',
  ' *     summary: List users',
  ' */',
  '1.   not a list either',
  '```',
].join('\n')

describe('markdown/list-marker-space in code blocks', () => {
  it('reports list items, not `*` or `1.` lines inside a fenced block', () => {
    const issues = listMarkerSpaceRule.check(doc, ctx)
    expect(issues.map(i => i.line)).toEqual([3])
  })

  it('fixes list items and leaves code untouched', () => {
    const fixed = listMarkerSpaceRule.fix!(doc, ctx)
    const lines = fixed.split('\n')
    expect(lines[2]).toBe('- a real list item with two spaces')
    expect(lines.slice(4)).toEqual(doc.split('\n').slice(4))
  })
})
