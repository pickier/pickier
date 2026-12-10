import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebView } from 'bun'
import { injectRouterScript, processDirectives } from '@stacksjs/stx'
import { afterEach, describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { noInlineDomAccessRule } from '../../../src/rules/stx/reactivity'

/**
 * The auto-fix for `stx/no-inline-dom-access` is only worth having if what it
 * writes runs. An earlier shape of it — `useRef('name').current` inline at the
 * call site — matched its own string assertions perfectly and did not work in
 * the browser: `useRef` resolves against whichever scope is current when it is
 * called, so a call inside a click handler looked in the wrong place, and a
 * ref read while a listener was being registered was still empty (STX then
 * falls back to `window`, firing the handler for clicks anywhere on the page).
 *
 * So these tests hydrate the fixed output with STX's real client runtime and
 * drive it: focus has to move when the handler runs, and a click somewhere
 * else has to do nothing. Once in a page and once in a component — the two
 * scopes that failed for different reasons.
 */

const ctx = { filePath: '/app/Field.stx', config: defaultConfig }

/** A headless browser is not available everywhere; skip rather than fail. */
async function headlessBrowserWorks(): Promise<boolean> {
  let view: WebView | undefined
  try {
    view = new WebView({ headless: true })
    await view.navigate('about:blank')
    return true
  }
  catch {
    return false
  }
  finally {
    view?.close()
  }
}

const browserReady = await headlessBrowserWorks()

interface Hydrated {
  /** `id` (or tag name) of the focused element. */
  activeElement: () => Promise<string>
  click: (id: string) => Promise<void>
}

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length > 0)
    cleanups.pop()?.()
})

async function hydrate(pageSrc: string, componentSrc?: string): Promise<Hydrated> {
  const dir = mkdtempSync(join(tmpdir(), 'pickier-stx-'))
  const view = new WebView({ headless: true })
  let server: ReturnType<typeof Bun.serve> | undefined

  cleanups.push(() => {
    view.close()
    server?.stop(true)
    rmSync(dir, { recursive: true, force: true })
  })

  if (componentSrc)
    await Bun.write(join(dir, 'Field.stx'), componentSrc)

  const options = {
    componentsDir: dir,
    partialsDir: dir,
    layoutsDir: dir,
    cache: false,
    router: { cache: false, prefetch: false, viewTransitions: false },
  } as unknown as Parameters<typeof processDirectives>[3]

  const html = await injectRouterScript(
    await processDirectives(pageSrc, {}, join(dir, 'page.stx'), options, new Set()),
    options,
  )
  server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'Content-Type': 'text/html' } }) })
  await view.navigate(`${server.url}`)

  // Wait for the markup, then for the runtime to bind it.
  for (let i = 0; i < 150; i++) {
    if (await view.evaluate(`!!document.getElementById('go')`))
      break
    await Bun.sleep(20)
  }
  await Bun.sleep(400)

  return {
    activeElement: async () =>
      String(await view.evaluate(`document.activeElement ? document.activeElement.id || document.activeElement.tagName : 'none'`)),
    click: async (id) => {
      await view.evaluate(`document.getElementById(${JSON.stringify(id)}).click()`)
      await Bun.sleep(150)
    },
  }
}

describe.skipIf(!browserReady)('stx/no-inline-dom-access — the fixed output runs in a browser', () => {
  const body = `
  <h1 id="elsewhere">Heading</h1>
  <input id="nameField" type="text" />
  <button id="go" @click="submit">Go</button>`

  const script = `<script client>
function submit() {
  document.getElementById('nameField')?.focus()
}
</script>`

  test('in a page: the handler focuses the ref, a click elsewhere does not', async () => {
    const src = `<!doctype html><html><head><title>t</title></head><body>
${script}

<main>${body}
</main>
</body></html>
`
    const fixed = noInlineDomAccessRule.fix!(src, ctx)

    // The ref is declared once, at the top of the script block, and read at
    // the call site — not constructed inline inside the handler.
    expect(fixed).toContain(`const nameField = state<HTMLElement | null>(null)`)
    expect(fixed).toContain(`nameField()?.focus()`)
    expect(fixed).toContain(`ref="nameField"`)
    expect(fixed).not.toContain('useRef')
    expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)

    const page = await hydrate(fixed)
    expect(await page.activeElement()).toBe('BODY')

    await page.click('elsewhere')
    expect(await page.activeElement()).toBe('BODY')

    await page.click('go')
    expect(await page.activeElement()).toBe('nameField')
  }, 60_000)

  test('in a page whose id collides with a value signal: the suffixed ref still focuses', async () => {
    const src = `<!doctype html><html><head><title>t</title></head><body>
<script client>
const nameField = state<string>('')

function submit() {
  document.getElementById('nameField')?.focus()
}
</script>

<main>${body}
</main>
</body></html>
`
    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    // The string signal is left alone and the ref gets its own name.
    expect(fixed).toContain(`const nameField = state<string>('')`)
    expect(fixed).toContain(`const nameFieldRef = state<HTMLElement | null>(null)`)
    expect(fixed).toContain(`ref="nameFieldRef"`)
    expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)

    const page = await hydrate(fixed)
    await page.click('go')
    expect(await page.activeElement()).toBe('nameField')
  }, 60_000)

  test('in a component: the handler focuses the ref, a click elsewhere does not', async () => {
    const src = `${script}

<div>${body}
</div>
`
    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toContain(`const nameField = state<HTMLElement | null>(null)`)
    expect(fixed).toContain(`nameField()?.focus()`)
    expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)

    const page = await hydrate(
      `<!doctype html><html><head><title>t</title></head><body><main><Field /></main></body></html>`,
      fixed,
    )
    expect(await page.activeElement()).toBe('BODY')

    await page.click('elsewhere')
    expect(await page.activeElement()).toBe('BODY')

    await page.click('go')
    expect(await page.activeElement()).toBe('nameField')
  }, 60_000)
})
