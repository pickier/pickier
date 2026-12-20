# pickier/no-inline-route-handlers

Disallow multi-line inline route handlers in `routes/` so route files stay declarative (1 route per line, backed by Action classes in `app/Actions/`).

## Default Behavior

Enabled by default (`['error', { stacksOnly: true }]`) for Stacks projects (auto-detected via `@stacksjs/*` in `package.json` or `buddy` + Stacks project layout). Non-Stacks projects are unaffected unless they explicitly configure the rule.

## Auto-Extraction on `--fix`

When running with `--fix` (without `--dry-run` or `--diff`), safe multi-line inline handlers are automatically extracted into `app/Actions/<Domain>/<ActionName>.ts`:

- Derives an idiomatic Action path & name from the route file, HTTP method, and URL path (e.g. `GET /search` → `app/Actions/SearchAction.ts`, `POST /cards` → `app/Actions/Cards/CreateCardAction.ts`)
- Strips redundant `request: any` / `request: Request` annotations so Stacks infers the typed request on `handle(request)`
- Carries over referenced imports (rebasing relative paths to `app/Actions/`) and formats the Action body with logical blank-line spacing
- Rewrites the route registration to a 1-line Action string (`route.get('/search', 'Actions/SearchAction')`), preserving chained `.middleware()`, `.name()`, `.rateLimit()`, etc.
- Safely skips auto-extraction (leaving the lint error with details) when a handler references unexported file-local helpers declared in the route file

## Configuration

```ts
// config/code-style.ts or pickier.config.ts
export default {
  pluginRules: {
    'pickier/no-inline-route-handlers': 'error',

    // Customize:
    // 'pickier/no-inline-route-handlers': ['error', {
    //   routesDirs: ['routes'],
    //   actionsDir: 'app/Actions',
    //   maxInlineLines: 1,
    //   extractToActions: true,
    // }],
  },
}
```
