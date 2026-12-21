import { afterEach, describe, expect, it } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultConfig } from '../../src/config'
import { fixText, lintText, runLintProgrammatic } from '../../src/linter'
import { clearStacksProjectCache } from '../../src/rules/general/no-handrolled-migrations'
import { deriveActionTarget, isRouteFilePath, noInlineRouteHandlersRule } from '../../src/rules/general/no-inline-route-handlers'
import { stacksRouteHygieneRule } from '../../src/rules/general/stacks-route-hygiene'

const tempDirs: string[] = []

function makeTempRepo(isStacks: boolean): string {
  const root = mkdtempSync(join(tmpdir(), 'pickier-routes-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'routes'), { recursive: true })
  mkdirSync(join(root, 'app', 'Actions'), { recursive: true })
  mkdirSync(join(root, 'app', 'Support'), { recursive: true })
  if (isStacks) {
    writeFileSync(join(root, 'package.json'), JSON.stringify({
      name: 'demo-stacks-app',
      dependencies: { '@stacksjs/router': '^0.75.0' },
    }))
  }
  else {
    writeFileSync(join(root, 'package.json'), JSON.stringify({
      name: 'plain-app',
      dependencies: { express: '^5.0.0' },
    }))
  }
  return root
}

afterEach(() => {
  clearStacksProjectCache()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('pickier/no-inline-route-handlers', () => {
  it('detects app route files and excludes defaults, dist, node_modules, and tests', () => {
    expect(isRouteFilePath('/repo/routes/api.ts')).toBe(true)
    expect(isRouteFilePath('routes/projects.ts')).toBe(true)
    expect(isRouteFilePath('/repo/storage/framework/defaults/routes/auth.ts')).toBe(false)
    expect(isRouteFilePath('/repo/routes/api.test.ts')).toBe(false)
    expect(isRouteFilePath('/repo/app/Actions/SearchAction.ts')).toBe(false)
  })

  it('derives idiomatic Stacks Action paths and names from route metadata', () => {
    expect(deriveActionTarget('routes/api.ts', 'GET', '/search')).toEqual({
      actionSpecifier: 'Actions/SearchAction',
      relativeFilePath: 'app/Actions/SearchAction.ts',
      actionName: 'SearchAction',
    })
    expect(deriveActionTarget('routes/api.ts', 'POST', '/cards')).toEqual({
      actionSpecifier: 'Actions/Cards/CreateCardAction',
      relativeFilePath: 'app/Actions/Cards/CreateCardAction.ts',
      actionName: 'CreateCardAction',
    })
    expect(deriveActionTarget('routes/api.ts', 'GET', '/cards/{id}')).toEqual({
      actionSpecifier: 'Actions/Cards/ShowCardAction',
      relativeFilePath: 'app/Actions/Cards/ShowCardAction.ts',
      actionName: 'ShowCardAction',
    })
    expect(deriveActionTarget('routes/api.ts', 'DELETE', '/cards/{id}')).toEqual({
      actionSpecifier: 'Actions/Cards/DeleteCardAction',
      relativeFilePath: 'app/Actions/Cards/DeleteCardAction.ts',
      actionName: 'DeleteCardAction',
    })
    expect(deriveActionTarget('routes/projects.ts', 'GET', '/search')).toEqual({
      actionSpecifier: 'Actions/Projects/SearchAction',
      relativeFilePath: 'app/Actions/Projects/SearchAction.ts',
      actionName: 'SearchAction',
    })
    // Acronyms & webhooks must not be mangled by singularization (e.g. `ses` -> `SesWebhookAction`, never `CreateSAction`)
    expect(deriveActionTarget('routes/email.ts', 'POST', '/webhooks/email/ses')).toEqual({
      actionSpecifier: 'Actions/Email/SesWebhookAction',
      relativeFilePath: 'app/Actions/Email/SesWebhookAction.ts',
      actionName: 'SesWebhookAction',
    })
    // File-extension routes should not get a `List` prefix
    expect(deriveActionTarget('routes/api.ts', 'GET', '/robots.txt')).toEqual({
      actionSpecifier: 'Actions/RobotsTxtAction',
      relativeFilePath: 'app/Actions/RobotsTxtAction.ts',
      actionName: 'RobotsTxtAction',
    })
  })

  it('inherits enclosing route.group({ prefix }) when deriving Action paths and preserves import blank lines', async () => {
    const root = makeTempRepo(true)
    const routePath = join(root, 'routes', 'api.ts')
    writeFileSync(join(root, 'app', 'Support', 'cards.ts'), 'export async function searchCards(_q: string) { return [] }\n')

    const source = `import { route } from '@stacksjs/router'
import { searchCards } from '../app/Support/cards'

route.group({ prefix: '/cards', middleware: ['auth'] }, () => {
  route.get('/search', async (request: any) => {
    const q = request.string('q')
    return { cards: await searchCards(q) }
  })
})
`
    writeFileSync(routePath, source)
    const result = await runLintProgrammatic([routePath], { fix: true, reporter: 'json' })
    expect(result.issues.filter(i => i.ruleId === 'pickier/no-inline-route-handlers')).toEqual([])

    const rewrittenRoute = readFileSync(routePath, 'utf8')
    expect(rewrittenRoute).toBe(`import { route } from '@stacksjs/router'

route.group({ prefix: '/cards', middleware: ['auth'] }, () => {
  route.get('/search', 'Actions/Cards/SearchAction')
})
`)
    const actionPath = join(root, 'app', 'Actions', 'Cards', 'SearchAction.ts')
    expect(existsSync(actionPath)).toBe(true)
    const actionSource = readFileSync(actionPath, 'utf8')
    expect(actionSource).toContain(`import { searchCards } from '../../Support/cards'`)
    expect(actionSource).toContain('async handle(request) {')
  })

  it('flags multi-line inline handlers in Stacks projects and allows 1-line handlers and Action strings', async () => {
    const root = makeTempRepo(true)
    const routePath = join(root, 'routes', 'api.ts')
    const source = `import { response, route } from '@stacksjs/router'
import { currentUser, ensureUserWorkspace, jsonResponse } from '../app/Support/api'

route.get('/hello', () => response.text('hello world'))
route.get('/users', 'Actions/Users/ListUsersAction')

route.get('/search', async (request: any) => {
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
    writeFileSync(routePath, source)

    const issues = await lintText(source, defaultConfig, routePath)
    const inlineIssues = issues.filter(i => i.ruleId === 'pickier/no-inline-route-handlers')
    expect(inlineIssues.length).toBe(1)
    expect(inlineIssues[0]!.severity).toBe('error')
    expect(inlineIssues[0]!.message).toContain('app/Actions/SearchAction.ts')

    const hygieneIssues = issues.filter(i => i.ruleId === 'pickier/stacks-route-hygiene')
    expect(hygieneIssues.some(i => i.message.includes('request: any'))).toBe(true)
    expect(hygieneIssues.some(i => i.message.includes('new URL'))).toBe(true)
    expect(hygieneIssues.some(i => i.message.includes('raw SQL'))).toBe(true)
    expect(hygieneIssues.some(i => i.message.includes('jsonResponse'))).toBe(true)
  })

  it('auto-extracts safe multi-line inline route handlers into formatted app/Actions/*Action.ts files on --fix', async () => {
    const root = makeTempRepo(true)
    const routePath = join(root, 'routes', 'api.ts')
    writeFileSync(join(root, 'app', 'Support', 'api.ts'), 'export async function currentUser(_r: unknown) { return { id: 1 } }\nexport async function ensureUserWorkspace(_u: unknown, _r: unknown) { return { id: 1 } }\nexport function jsonResponse(body: unknown, status = 200) { return Response.json(body, { status }) }\n')

    const source = `import { route } from '@stacksjs/router'
import { currentUser, ensureUserWorkspace, jsonResponse } from '../app/Support/api'

route.get('/search', async (request: any) => {
  const user = await currentUser(request)
  if (!user)
    return jsonResponse({ error: 'Unauthorized' }, 401)
  const workspace = await ensureUserWorkspace(user, request)
  const q = request.string('q').trim().toLowerCase()
  const filters: string[] = [String(workspace.id)]
  if (q) {
    filters.push(q)
  }
  return { filters }
}).middleware('auth')
`
    writeFileSync(routePath, source)

    const result = await runLintProgrammatic([routePath], { fix: true, reporter: 'json' })
    expect(result.issues.filter(i => i.ruleId === 'pickier/no-inline-route-handlers')).toEqual([])

    const rewrittenRoute = readFileSync(routePath, 'utf8')
    expect(rewrittenRoute).toContain(`route.get('/search', 'Actions/SearchAction').middleware('auth')`)
    // Unused helper import removed from routes/api.ts after extraction
    expect(rewrittenRoute).not.toContain('ensureUserWorkspace')

    const actionPath = join(root, 'app', 'Actions', 'SearchAction.ts')
    expect(existsSync(actionPath)).toBe(true)
    const actionSource = readFileSync(actionPath, 'utf8')
    expect(actionSource).toContain(`import { Action } from '@stacksjs/actions/runtime'`)
    expect(actionSource).toContain(`import { currentUser, ensureUserWorkspace, jsonResponse } from '../Support/api'`)
    // Request parameter has no `: any` annotation
    expect(actionSource).toContain('async handle(request) {')
    expect(actionSource).not.toContain('request: any')
    // Logical blank lines formatted inside the extracted Action
    expect(actionSource).toContain(`    if (!user)\n      return jsonResponse({ error: 'Unauthorized' }, 401)\n\n    const workspace = await ensureUserWorkspace(user, request)`)
    expect(actionSource).toContain(`    const filters: string[] = [String(workspace.id)]\n\n    if (q) {`)
  })

  it('does not write Action files on --dry-run or when referencing file-local helpers', async () => {
    const root = makeTempRepo(true)
    const routePath = join(root, 'routes', 'api.ts')
    const dryRunSource = `import { route } from '@stacksjs/router'

route.get('/search', async (request) => {
  const q = request.string('q')
  return { q }
})
`
    writeFileSync(routePath, dryRunSource)
    await runLintProgrammatic([routePath], { fix: true, dryRun: true, reporter: 'json' })
    expect(existsSync(join(root, 'app', 'Actions', 'SearchAction.ts'))).toBe(false)

    // File-local unexported helper prevents unsafe extraction
    const localHelperSource = `import { route } from '@stacksjs/router'

function localFormat(v: string) {
  return v.trim()
}

route.get('/search', async (request: any) => {
  const q = localFormat(request.string('q'))
  return { q }
})
`
    writeFileSync(routePath, localHelperSource)
    const fixed = fixText(localHelperSource, defaultConfig, routePath)
    expect(existsSync(join(root, 'app', 'Actions', 'SearchAction.ts'))).toBe(false)
    // Even without extraction, stacks-route-hygiene strips `request: any`
    expect(fixed).toContain('async (request) =>')
    expect(fixed).not.toContain('request: any')
    const issues = noInlineRouteHandlersRule.check(fixed, { filePath: routePath, config: defaultConfig })
    expect(issues.length).toBe(1)
    expect(issues[0]!.help).toContain('localFormat')
  })

  it('keeps a trimmed import on its own line when a comment follows the imports', () => {
    const root = makeTempRepo(true)
    const routePath = join(root, 'routes', 'api.ts')
    mkdirSync(join(root, 'app', 'Support'), { recursive: true })
    writeFileSync(join(root, 'app', 'Support', 'health.ts'), 'export function readiness() { return { ok: true } }\n')
    const source = `import { response, route } from '@stacksjs/router'
import { readiness } from '../app/Support/health'

/**
 * Public routes.
 */

route.get('/health', async () => {
  const report = readiness()
  return response.json(report)
})
`
    writeFileSync(routePath, source)
    const fixed = fixText(source, defaultConfig, routePath)
    expect(existsSync(join(root, 'app', 'Actions', 'HealthAction.ts'))).toBe(true)
    expect(fixed).toContain(`import { route } from '@stacksjs/router'\n`)
    expect(fixed).toContain('\n/**\n * Public routes.\n */')
    expect(fixed).not.toContain(`'@stacksjs/router'/**`)
  })

  it('does not flag non-Stacks projects under default stacksOnly: true config', async () => {
    const root = makeTempRepo(false)
    const routePath = join(root, 'routes', 'api.ts')
    const source = `route.get('/search', async (request: any) => {
  const url = new URL(request.url, 'http://localhost')
  return { q: url.searchParams.get('q') }
})
`
    writeFileSync(routePath, source)
    const issues = await lintText(source, defaultConfig, routePath)
    expect(issues.filter(i => i.ruleId === 'pickier/no-inline-route-handlers')).toEqual([])
    expect(issues.filter(i => i.ruleId === 'pickier/stacks-route-hygiene')).toEqual([])
  })
})

describe('pickier/stacks-route-hygiene', () => {
  it('strips redundant request type annotations in Action files and flags raw SQL and manual URL parsing', () => {
    const root = makeTempRepo(true)
    const actionPath = join(root, 'app', 'Actions', 'SearchAction.ts')
    const source = `import { Action } from '@stacksjs/actions/runtime'

export default new Action({
  name: 'SearchAction',
  method: 'GET',
  async handle(request: any) {
    const url = new URL(request.url, 'http://localhost')
    const q = url.searchParams.get('q') || ''
    let where = 'c.workspace_id = ? AND c.is_archived = 0'
    if (q) {
      where += ' AND LOWER(c.title) LIKE ?'
    }
    return new Response(JSON.stringify({ where }), { status: 200 })
  },
})
`
    const issues = stacksRouteHygieneRule.check(source, { filePath: actionPath, config: defaultConfig })
    expect(issues.some(i => i.message.includes('request: any'))).toBe(true)
    expect(issues.some(i => i.message.includes('new URL'))).toBe(true)
    expect(issues.some(i => i.message.includes('raw SQL'))).toBe(true)
    expect(issues.some(i => i.message.includes('new Response(JSON.stringify(...))'))).toBe(true)

    const fixed = stacksRouteHygieneRule.fix!(source, { filePath: actionPath, config: defaultConfig })
    expect(fixed).toContain('async handle(request) {')
    expect(fixed).not.toContain('request: any')
    // Ensure diagnostic message has no duplicated parentheses
    expect(issues.some(i => i.message.includes('))(...)'))).toBe(false)
  })

  it('auto-fixes inline new URL(request.url).searchParams.get, relative defaults imports, and prunes unused RequestInstance imports', () => {
    const root = makeTempRepo(true)
    const actionPath = join(root, 'app', 'Actions', 'ResumeAction.ts')
    const source = `import type { RequestInstance } from '@stacksjs/types'
import { Action } from '@stacksjs/actions/runtime'
import { helper } from '../../storage/framework/defaults/app/Actions/helper'

export default new Action({
  name: 'ResumeAction',
  method: 'GET',
  async handle(request: RequestInstance) {
    const token = new URL(request.url, 'http://localhost').searchParams.get('token')
    const query = \`SELECT id FROM items
WHERE token = \${token} AND active = 1\`
    return { token, query, helper }
  },
})
`
    const issues = stacksRouteHygieneRule.check(source, { filePath: actionPath, config: defaultConfig })
    // Multi-line SQL template coalesces to a single interpolated SQL diagnostic
    const sqlIssues = issues.filter(i => i.message.includes('SQL'))
    expect(sqlIssues.length).toBe(1)
    expect(sqlIssues[0]!.message).toContain('interpolated raw SQL')
    expect(issues.some(i => i.message.includes('@stacksjs/defaults/app/Actions/helper'))).toBe(true)

    const fixed = stacksRouteHygieneRule.fix!(source, { filePath: actionPath, config: defaultConfig })
    expect(fixed).not.toContain('RequestInstance')
    expect(fixed).toContain(`import { helper } from '@stacksjs/defaults/app/Actions/helper'`)
    expect(fixed).toContain(`const token = request.get('token')`)
    expect(fixed).toContain('async handle(request) {')
  })

  it('passes cleanly on idiomatic Stacks Actions without false positives', () => {
    const root = makeTempRepo(true)
    const actionPath = join(root, 'app', 'Actions', 'Cards', 'SearchCardsAction.ts')
    const source = `import { Action } from '@stacksjs/actions/runtime'
import { response } from '@stacksjs/router'

export default new Action({
  name: 'SearchCardsAction',
  method: 'GET',

  async handle(request) {
    const user = await request.user()
    if (!user)
      return response.unauthorized('Unauthorized')

    const q = request.string('q').trim().toLowerCase()
    const priority = request.string('priority').trim().toLowerCase()
    const limit = Math.max(1, Math.min(50, request.integer('limit', 25)))

    return response.json({ q, priority, limit })
  },
})
`
    const issues = stacksRouteHygieneRule.check(source, { filePath: actionPath, config: defaultConfig })
    expect(issues).toEqual([])
  })
})
