import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { formatCode } from '../../../src/format'
import { fixText, lintText } from '../../../src/linter'
import { paddingLineBetweenStatementsRule } from '../../../src/rules/style/padding-line-between-statements'

const enabledCfg = {
  ...defaultConfig,
  pluginRules: {
    ...defaultConfig.pluginRules,
    'style/padding-line-between-statements': 'warn' as const,
  },
}

describe('style/padding-line-between-statements', () => {
  it('lints and formats dense route handler bodies logically and idempotently', async () => {
    const input = `route.get('/search', async (request) => {
  const user = await currentUser(request)
  if (!user)
    return jsonResponse({ error: 'Unauthorized' }, 401)
  const workspace = await ensureUserWorkspace(user, request)
  const url = new URL(request.url, 'http://localhost')
  const q = (url.searchParams.get('q') || '').trim().toLowerCase()
  const priority = (url.searchParams.get('priority') || '').trim().toLowerCase()
  const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit') || 25)))
  const params: unknown[] = [workspace.id]
  let where = 'c.workspace_id = ? AND c.is_archived = 0 AND b.member_user_id IS NULL'
  if (q) {
    const like = \`%\${q}%\`
    where += ' AND (LOWER(c.card_key) LIKE ? OR LOWER(c.title) LIKE ?)'
    params.push(like, like)
  }
  if (['urgent', 'high', 'medium', 'low'].includes(priority)) {
    where += ' AND c.priority = ?'
    params.push(priority)
  }
  return { where, params, limit }
})
`
    const issues = paddingLineBetweenStatementsRule.check(input, { filePath: 'search.ts', config: enabledCfg })
    expect(issues.length).toBe(4)

    const formatted = formatCode(input, enabledCfg, 'search.ts')
    expect(formatted).toBe(`route.get('/search', async (request) => {
  const user = await currentUser(request)
  if (!user)
    return jsonResponse({ error: 'Unauthorized' }, 401)

  const workspace = await ensureUserWorkspace(user, request)
  const url = new URL(request.url, 'http://localhost')
  const q = (url.searchParams.get('q') || '').trim().toLowerCase()
  const priority = (url.searchParams.get('priority') || '').trim().toLowerCase()
  const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit') || 25)))
  const params: unknown[] = [workspace.id]
  let where = 'c.workspace_id = ? AND c.is_archived = 0 AND b.member_user_id IS NULL'

  if (q) {
    const like = \`%\${q}%\`
    where += ' AND (LOWER(c.card_key) LIKE ? OR LOWER(c.title) LIKE ?)'
    params.push(like, like)
  }

  if (['urgent', 'high', 'medium', 'low'].includes(priority)) {
    where += ' AND c.priority = ?'
    params.push(priority)
  }

  return { where, params, limit }
})
`)

    // Idempotent & zero lint issues after fix
    expect(formatCode(formatted, enabledCfg, 'search.ts')).toBe(formatted)
    expect(paddingLineBetweenStatementsRule.check(formatted, { filePath: 'search.ts', config: enabledCfg })).toEqual([])
  })

  it('preserves if/else, try/catch/finally, and do/while chains without splitting them', () => {
    const input = `function run(flag: boolean) {
  const start = 1
  if (flag) {
    stepA()
  }
  else {
    stepB()
  }
  try {
    risky()
  }
  catch (err) {
    log(err)
  }
  finally {
    cleanup()
  }
  do {
    tick()
  }
  while (more())
  return start
}
`
    const fixed = paddingLineBetweenStatementsRule.fix!(input, { filePath: 'flow.ts', config: enabledCfg })
    expect(fixed).toBe(`function run(flag: boolean) {
  const start = 1

  if (flag) {
    stepA()
  }
  else {
    stepB()
  }

  try {
    risky()
  }
  catch (err) {
    log(err)
  }
  finally {
    cleanup()
  }

  do {
    tick()
  }
  while (more())

  return start
}
`)
    expect(paddingLineBetweenStatementsRule.check(fixed, { filePath: 'flow.ts', config: enabledCfg })).toEqual([])
  })

  it('inserts blank lines before attached leading comments rather than splitting comment from block', () => {
    const input = `function search(q: string) {
  let sql = 'SELECT 1'
  // Filter by query string
  if (q) {
    sql += ' WHERE 1=1'
  }
  return sql
}
`
    const fixed = paddingLineBetweenStatementsRule.fix!(input, { filePath: 'comments.ts', config: enabledCfg })
    expect(fixed).toBe(`function search(q: string) {
  let sql = 'SELECT 1'

  // Filter by query string
  if (q) {
    sql += ' WHERE 1=1'
  }

  return sql
}
`)
    expect(paddingLineBetweenStatementsRule.check(fixed, { filePath: 'comments.ts', config: enabledCfg })).toEqual([])
  })

  it('keeps consecutive single-line route registrations compact while separating multi-line route groups', () => {
    const input = `import { route } from '@stacksjs/router'

route.get('/users', 'Actions/Users/ListUsersAction')
route.post('/users', 'Actions/Users/CreateUserAction')
route.group({ prefix: '/admin', middleware: ['auth'] }, () => {
  route.get('/dashboard', 'Actions/Admin/DashboardAction')
  route.get('/settings', 'Actions/Admin/SettingsAction')
})
route.health({ app: 'demo' })
`
    const fixed = paddingLineBetweenStatementsRule.fix!(input, { filePath: 'routes/api.ts', config: enabledCfg })
    expect(fixed).toBe(`import { route } from '@stacksjs/router'

route.get('/users', 'Actions/Users/ListUsersAction')
route.post('/users', 'Actions/Users/CreateUserAction')

route.group({ prefix: '/admin', middleware: ['auth'] }, () => {
  route.get('/dashboard', 'Actions/Admin/DashboardAction')
  route.get('/settings', 'Actions/Admin/SettingsAction')
})

route.health({ app: 'demo' })
`)
    expect(paddingLineBetweenStatementsRule.check(fixed, { filePath: 'routes/api.ts', config: enabledCfg })).toEqual([])
  })

  it('never touches content inside multi-line template literals or object literals', () => {
    const input = `const obj = {
  a: 1,
  b: 2,
}
const tpl = \`
if (a) {
  doSomething()
}
if (b) {
  doMore()
}
\`
export { obj, tpl }
`
    expect(paddingLineBetweenStatementsRule.check(input, { filePath: 'safe.ts', config: enabledCfg })).toEqual([])
    expect(paddingLineBetweenStatementsRule.fix!(input, { filePath: 'safe.ts', config: enabledCfg })).toBe(input)
  })

  it('never splits JSDoc block comments from their declaration and pads before JSDoc when needed', () => {
    const clean = `import { helper } from './helper'

/**
 * Compute something useful.
 */
export function compute(x: number) {
  const key = helper(x)
  if (!key || key.length < 16) {
    throw new Error(
      'Key is missing or too short.',
    )
  }

  return key
}
`
    expect(paddingLineBetweenStatementsRule.check(clean, { filePath: 'jsdoc.ts', config: enabledCfg })).toEqual([])
    expect(paddingLineBetweenStatementsRule.fix!(clean, { filePath: 'jsdoc.ts', config: enabledCfg })).toBe(clean)

    const jammed = `import { helper } from './helper'
/**
 * Docs attached to function.
 */
export function compute(x: number, y: number) {
  let total = helper(x)
  if (
    x > 1
    && y < 10
  ) {
    total += y
  }
  return total
}
`
    const fixed = paddingLineBetweenStatementsRule.fix!(jammed, { filePath: 'jsdoc2.ts', config: enabledCfg })
    expect(fixed).toBe(`import { helper } from './helper'

/**
 * Docs attached to function.
 */
export function compute(x: number, y: number) {
  let total = helper(x)

  if (
    x > 1
    && y < 10
  ) {
    total += y
  }

  return total
}
`)
    expect(paddingLineBetweenStatementsRule.check(fixed, { filePath: 'jsdoc2.ts', config: enabledCfg })).toEqual([])
  })

  it('never splits a braceless if body after an arrow callback inside the if condition', () => {
    const input = `function verify(items: number[], rows: number[]) {
  const byId = new Map(rows.map(r => [r, r]))

  if (rows.length !== items.length || items.some((item) => {
    const row = byId.get(item)
    return !row
  }))
    throw new Error('Changed')

  return true
}
`
    expect(paddingLineBetweenStatementsRule.check(input, { filePath: 'cond-arrow.ts', config: enabledCfg })).toEqual([])
    expect(paddingLineBetweenStatementsRule.fix!(input, { filePath: 'cond-arrow.ts', config: enabledCfg })).toBe(input)
  })

  it('works end-to-end through lintText and fixText when enabled', async () => {
    const input = `export function check(x: number) {
  const value = x * 2
  if (value <= 0)
    return 0
  const doubled = value + 1
  if (doubled > 10) {
    return 10
  }
  return doubled
}
`
    const issues = await lintText(input, enabledCfg, 'calc.ts')
    expect(issues.some(i => i.ruleId === 'style/padding-line-between-statements')).toBe(true)

    const fixed = fixText(input, enabledCfg, 'calc.ts')
    const after = await lintText(fixed, enabledCfg, 'calc.ts')
    expect(after.filter(i => i.ruleId === 'style/padding-line-between-statements')).toEqual([])
  })
})
