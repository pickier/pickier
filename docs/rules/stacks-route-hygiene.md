# pickier/stacks-route-hygiene

Flag non-idiomatic Stacks route and Action anti-patterns commonly produced by generic code generators:

- **Redundant `request` type annotations** (`request: any`, `request: unknown`, `request: Request`, `request: EnhancedRequest`, `request: RequestInstance`) in route callbacks and `new Action({ handle(request: any) { ... } })` — **auto-fixed by `--fix`** because Stacks infers the typed request automatically
- **Manual URL parsing** (`new URL(request.url, ...)`) instead of `request.get()`, `request.string()`, `request.integer()`, or `request.query`
- **Hand-rolled raw SQL strings and clause concatenation** (`where += ' AND ...'`, `SELECT ... FROM ...`) instead of Stacks ORM models or `@stacksjs/database` query builder
- **Manual JSON response construction** (`new Response(JSON.stringify(...))`, `jsonResponse(...)`) instead of returning plain objects or using `response.json(...)` from `@stacksjs/router`

## Default Behavior

Enabled by default (`['warn', { stacksOnly: true }]`) for Stacks projects in `routes/` and `app/Actions/`.

## Configuration

```ts
// config/code-style.ts or pickier.config.ts
export default {
  pluginRules: {
    'pickier/stacks-route-hygiene': 'warn',

    // Toggle individual checks:
    // 'pickier/stacks-route-hygiene': ['warn', {
    //   noTypedRequestParam: true,
    //   noManualUrlParsing: true,
    //   noRawSql: true,
    //   noManualJsonResponse: true,
    // }],
  },
}
```
