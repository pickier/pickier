import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText } from '../../../src/linter'
import { noInlineDomAccessRule } from '../../../src/rules/stx/reactivity'

const ctx = { filePath: '/app/SearchBar.stx', config: defaultConfig }

describe('stx/no-inline-dom-access — STX reactivity lint & auto-fix', () => {
  test('rewrites document.addEventListener("DOMContentLoaded", fn) to onMount(fn)', () => {
    const src = `<script client>
document.addEventListener('DOMContentLoaded', () => {
  ready.set(true)
})
</script>

<div :if="ready()">Loaded</div>
`
    const issues = noInlineDomAccessRule.check(src, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.ruleId).toBe('stx/no-inline-dom-access')
    expect(issues[0]!.message).toContain('onMount()')

    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toBe(`<script client>
onMount(() => {
  ready.set(true)
})
</script>

<div :if="ready()">Loaded</div>
`)
      expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      expect(noInlineDomAccessRule.fix!(fixed, ctx)).toBe(fixed)
    })

    test('rewrites document.addEventListener and window.addEventListener to useEventListener()', () => {
      const src = `<script client>
window.addEventListener('resize', onResize)
window.addEventListener('scroll', onScroll, { passive: true })
window.addEventListener('click', onWinClick, true)
document.addEventListener('keydown', onKeyDown)
document.addEventListener('pointerdown', onPointer, { capture: true })
document.addEventListener('mouseup', onMouseUp, true)
</script>

<div>App</div>
`
      const issues = noInlineDomAccessRule.check(src, ctx)
      expect(issues).toHaveLength(6)

      const fixed = noInlineDomAccessRule.fix!(src, ctx)
      expect(fixed).toContain(`useEventListener('resize', onResize)`)
      expect(fixed).toContain(`useEventListener('scroll', onScroll, { passive: true })`)
      expect(fixed).toContain(`useEventListener('click', onWinClick, { capture: true })`)
      expect(fixed).toContain(`useEventListener('keydown', onKeyDown, { target: document })`)
      expect(fixed).toContain(`useEventListener('pointerdown', onPointer, { target: document, capture: true })`)
      expect(fixed).toContain(`useEventListener('mouseup', onMouseUp, { target: document, capture: true })`)

      expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      expect(noInlineDomAccessRule.fix!(fixed, ctx)).toBe(fixed)
    })

    test('does not drop AbortSignal options on addEventListener, but still reports a lint warning', () => {
      const src = `<script client>
window.addEventListener('resize', onResize, { signal: controller.signal })
document.addEventListener('keydown', onKey, opts)
</script>
`
      expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(2)
      expect(noInlineDomAccessRule.fix!(src, ctx)).toBe(src)
    })

    test('rewrites document.getElementById and document.querySelector("#id") to a hoisted ref signal and stamps ref on matching template element', () => {
      const src = `<script client>
function focusSearch() {
  const input = document.getElementById('searchInput')
  input?.focus()
  document.querySelector('#resultsList')?.scrollIntoView()
}
</script>

<input id="searchInput" type="text" />
<ul
  id="resultsList"
  class="results"
>
  <li>Item</li>
</ul>
`
      const issues = noInlineDomAccessRule.check(src, ctx)
      expect(issues).toHaveLength(2)

      const fixed = noInlineDomAccessRule.fix!(src, ctx)
      // Declared once at the top of the script block, read at the call site.
      // `useRef()` written inline where the call was does not survive
      // hydration — see stx-reactivity-runtime.test.ts.
      expect(fixed).toContain(`const searchInput = state<HTMLElement | null>(null)\nconst resultsList = state<HTMLElement | null>(null)\n`)
      expect(fixed).toContain(`const input = searchInput()`)
      expect(fixed).toContain(`resultsList()?.scrollIntoView()`)
      expect(fixed).not.toContain('useRef')
      expect(fixed).toContain(`<input id="searchInput" ref="searchInput" type="text" />`)
      expect(fixed).toContain(`  id="resultsList"\n  ref="resultsList"\n  class="results"`)

      expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      expect(noInlineDomAccessRule.fix!(fixed, ctx)).toBe(fixed)
    })

    test('reuses an existing ref attribute on the matching element instead of duplicating it', () => {
      const src = `<script client>
const el = document.getElementById('searchInput')
</script>

<input id="searchInput" ref="queryField" type="text" />
`
      const fixed = noInlineDomAccessRule.fix!(src, ctx)
      expect(fixed).toContain(`const queryField = state<HTMLElement | null>(null)`)
      expect(fixed).toContain(`const el = queryField()`)
      expect(fixed).toContain(`<input id="searchInput" ref="queryField" type="text" />`)
      expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
    })

    test('converges nested DOMContentLoaded + getElementById in a single fix pass', () => {
      const src = `<script client>
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('hero')?.focus()
})
</script>

<button id="hero" type="button">Start</button>
`
      const fixed = noInlineDomAccessRule.fix!(src, ctx)
      expect(fixed).toBe(`<script client>
const hero = state<HTMLElement | null>(null)

onMount(() => {
  hero()?.focus()
})
</script>

<button id="hero" ref="hero" type="button">Start</button>
`)
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      })

      test('reports without corrupting when selector has no matching unique static id in template', () => {
        const src = `<script client>
const missing = document.getElementById('externalNode')
const items = document.querySelectorAll('.card')
const btn = document.querySelector('.primary-btn')
const node = document.createElement('div')
</script>

<div class="card">Hello</div>
`
        const issues = noInlineDomAccessRule.check(src, ctx)
        expect(issues).toHaveLength(4)
        expect(noInlineDomAccessRule.fix!(src, ctx)).toBe(src)
      })

      test('rewrites history and location navigation calls to STX goBack(), goForward(), and navigate()', () => {
        const src = `<script client>
function goPrev() {
  window.history.back()
}
function goNext() {
  history.forward()
}
function openDashboard() {
  window.location.href = '/dashboard'
}
function redirectLogin() {
  window.location.replace('/login')
}
function openSettings() {
  location.assign('/settings')
}
</script>

<div>Nav</div>
`
        expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(5)
        const fixed = noInlineDomAccessRule.fix!(src, ctx)
        expect(fixed).toContain('goBack()')
        expect(fixed).toContain('goForward()')
        expect(fixed).toContain(`navigate('/dashboard')`)
        expect(fixed).toContain(`navigate('/login', { replace: true })`)
        expect(fixed).toContain(`navigate('/settings')`)
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      })

      test('flags document.title mutation, document.cookie, document.activeElement, and removeEventListener', () => {
        const src = `<script client>
document.title = 'Dashboard'
const c = document.cookie
const focused = document.activeElement
document.removeEventListener('keydown', onKey)
</script>
`
        const issues = noInlineDomAccessRule.check(src, ctx)
        expect(issues).toHaveLength(4)
        expect(issues[0]!.message).toContain('useHead')
        expect(issues[1]!.message).toContain('useCookie')
        expect(issues[2]!.message).toContain('useFocus')
        expect(issues[3]!.message).toContain('useEventListener')
      })

      test('skips server scripts, comments, string literals, and member chains', () => {
        const src = `<script server>
const title = 'document.getElementById("a")'
document.addEventListener('click', () => {})
</script>

<script client>
// document.querySelector('.foo')
const docs = 'window.addEventListener("resize", fn)'
const currentTitle = document.title
const ok = api.document.querySelector('.x')
</script>

<div>{{ title }}</div>
`
        expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(0)
        expect(noInlineDomAccessRule.fix!(src, ctx)).toBe(src)
      })

      test('is enabled by default in lintText and auto-fixed by fixText', async () => {
        const src = `<script client>
document.addEventListener('keydown', onKey)
const field = document.getElementById('email')
</script>

<input
  id="email"
  type="email"
/>
`
        const before = await lintText(src, defaultConfig, '/app/Form.stx')
        expect(before.filter(i => i.ruleId === 'stx/no-inline-dom-access')).toHaveLength(2)

        const fixed = fixText(src, defaultConfig, '/app/Form.stx')
        expect(fixed).toContain(`useEventListener('keydown', onKey, { target: document })`)
        expect(fixed).toContain(`const email = state<HTMLElement | null>(null)`)
        expect(fixed).toContain(`const field = email()`)
        expect(fixed).toContain(`ref="email"`)

        const after = await lintText(fixed, defaultConfig, '/app/Form.stx')
        expect(after.filter(i => i.ruleId === 'stx/no-inline-dom-access')).toHaveLength(0)
      })

      test('rewrites window DOMContentLoaded, document.title assignment, and document.body/documentElement listeners', () => {
        const src = `<script client>
window.addEventListener('DOMContentLoaded', () => {
  document.title = 'Settings'
})
document.body.addEventListener('click', onBodyClick)
document.documentElement.addEventListener('keydown', onRootKey, { passive: true })
</script>

<div>Settings</div>
`
        expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(4)
        const fixed = noInlineDomAccessRule.fix!(src, ctx)
        expect(fixed).toContain('onMount(() => {')
        expect(fixed).toContain(`useHead({ title: 'Settings' })`)
        expect(fixed).toContain(`useEventListener('click', onBodyClick, { target: document.body })`)
        expect(fixed).toContain(`useEventListener('keydown', onRootKey, { target: document.documentElement, passive: true })`)
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      })

      test('leaves chained selector.addEventListener calls alone and rewrites unique [data-*] selectors to a ref signal', () => {
        const src = `<script client>
document.getElementById('save-btn')?.addEventListener('click', onSave)
document.querySelector('.close-modal').addEventListener('click', onClose, { once: true })
const input = document.querySelector('[data-search]')
const ambiguous = document.querySelector('.row')
</script>

<button id="save-btn">Save</button>
<button class="btn close-modal">Close</button>
<input data-search type="search" />
<div class="row">A</div>
<div class="row">B</div>
`
        const issues = noInlineDomAccessRule.check(src, ctx)
        expect(issues).toHaveLength(4)
        // An element's own listener points at a template binding, not a fix:
        // a ref read while the listener is registered is still empty, and STX
        // falls back to `window`.
        expect(issues[0]!.message).toContain('bind the handler in the template')
        expect(issues[0]!.help).toContain('@click')
        expect(issues[1]!.message).toContain('bind the handler in the template')

        const fixed = noInlineDomAccessRule.fix!(src, ctx)
        expect(fixed).toContain(`document.getElementById('save-btn')?.addEventListener('click', onSave)`)
        expect(fixed).toContain(`document.querySelector('.close-modal').addEventListener('click', onClose, { once: true })`)
        expect(fixed).not.toContain('useEventListener')
        expect(fixed).not.toContain('useRef')
        // No ref is stamped for a listener we are not rewriting.
        expect(fixed).toContain('<button id="save-btn">Save</button>')
        expect(fixed).toContain('<button class="btn close-modal">Close</button>')
        // A plain selector read still becomes a ref signal.
        expect(fixed).toContain(`const search = state<HTMLElement | null>(null)`)
        expect(fixed).toContain(`const input = search()`)
        expect(fixed).toContain('<input data-search ref="search" type="search" />')
        // Non-unique `.row` selector is left untouched and still reported
        expect(fixed).toContain(`const ambiguous = document.querySelector('.row')`)
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(3)
      })

      test('suffixes the ref name when the id collides with an existing signal', () => {
        // An input's id very often matches the signal holding its value.
        // Reusing that name read the string signal and called .focus() on a
        // string; found in bench-review's SettingsView and register pages.
        const src = `<script client>
const password = state<string>('')

function submit() {
  document.getElementById('password')?.focus()
}
</script>

<input id="password" type="password" />
`
        const fixed = noInlineDomAccessRule.fix!(src, ctx)
        expect(fixed).toContain(`const password = state<string>('')`)
        expect(fixed).toContain(`const passwordRef = state<HTMLElement | null>(null)`)
        expect(fixed).toContain(`passwordRef()?.focus()`)
        expect(fixed).toContain('<input id="password" ref="passwordRef" type="password" />')
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      })

      test('reuses an element-typed ref signal already in the script', () => {
        const src = `<script client>
const hero = state<HTMLElement | null>(null)

document.getElementById('hero')?.focus()
</script>

<button id="hero" ref="hero">Start</button>
`
        const fixed = noInlineDomAccessRule.fix!(src, ctx)
        // One declaration, not two.
        expect(fixed.match(/const hero = state/g)).toHaveLength(1)
        expect(fixed).toContain(`hero()?.focus()`)
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      })

      test('does not rewrite a selector whose ref name is already taken in the script', () => {
        const src = `<script client>
const hero = 42
const heroRef = 'taken too'
document.getElementById('hero')?.focus()
</script>

<button id="hero">Start</button>
`
        expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(1)
        expect(noInlineDomAccessRule.fix!(src, ctx)).toBe(src)
      })

      test('hoists ref declarations below leading imports and keeps the script indentation', () => {
        const src = `<script client>
  import { helper } from './helper'

  // Focus the first invalid field on submit.
  function submit() {
    document.getElementById('name-field')?.focus()
  }
</script>

<input id="name-field" type="text" />
`
        const fixed = noInlineDomAccessRule.fix!(src, ctx)
        expect(fixed).toContain(`  import { helper } from './helper'\n  const nameField = state<HTMLElement | null>(null)\n`)
        expect(fixed).toContain(`    nameField()?.focus()`)
        // A kebab-case id cannot name a signal, so the ref is camel-cased.
        expect(fixed).toContain('<input id="name-field" ref="nameField" type="text" />')
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
      })
    })

/**
 * The rule matched `document`, `window`, `history` and `location` by name, so
 * a script that bound one of those names itself had its own variable
 * reported, and rewritten, as if it were the DOM global. And a script that
 * defined its own `useEventListener` (or `navigate`, `onMount`, …) had a call
 * emitted that reached that function instead of STX's.
 *
 * A binding anywhere in the block counts, whatever its scope: missing a real
 * global access costs a warning, a wrong rewrite breaks the page.
 */
describe('stx/no-inline-dom-access — names the script binds itself', () => {
  const wrap = (body: string) => `<script client>\n${body}\n</script>\n\n<div id="box"></div>\n`

  const shadowed: Record<string, string> = {
    'a const': `const document = makeShim()\ndocument.addEventListener('x', f)`,
    'a let among others': `let a, window = fake\nwindow.location.href = '/a'`,
    'a destructuring pattern': `const { document } = shim\ndocument.title = t`,
    'a multi-line destructuring pattern': `const {\n  document,\n} = shim\ndocument.title = t`,
    'a named import': `import { document } from './shim'\ndocument.cookie = 'a=1'`,
    'a default import': `import history from './history'\nhistory.back()`,
    'a function parameter': `function scroll(window) {\n  window.location.assign('/a')\n}`,
    'an arrow parameter': `const go = (location) => location.replace('/a')`,
    'a catch binding': `try { run() }\ncatch (document) { document.title = 'x' }`,
  }

  for (const [label, body] of Object.entries(shadowed)) {
    test(`leaves a DOM name bound by ${label} alone`, () => {
      const src = wrap(body)
      expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(0)
      expect(noInlineDomAccessRule.fix!(src, ctx)).toBe(src)
    })
  }

  test('reports, but does not rewrite, when the block binds the composable the fix would call', () => {
    const cases: Array<[string, string]> = [
      ['useEventListener', `function useEventListener() {}\ndocument.addEventListener('keydown', onKey)`],
      ['onMount', `const onMount = run\ndocument.addEventListener('DOMContentLoaded', init)`],
      ['navigate', `const navigate = go\nwindow.location.href = '/a'`],
      ['goBack', `import { goBack } from './nav'\nhistory.back()`],
      ['useHead', `function useHead() {}\ndocument.title = t`],
    ]
    for (const [name, body] of cases) {
      const src = wrap(body)
      // The DOM access is real, so it is still reported…
      expect(noInlineDomAccessRule.check(src, ctx), name).toHaveLength(1)
      // …but the fix would call the block's own function.
      expect(noInlineDomAccessRule.fix!(src, ctx), name).toBe(src)
    }
  })

  test('still reports and rewrites real globals next to unrelated declarations', () => {
    // Semicolon-free declarations on earlier lines must not read as binding
    // the name that starts the next line.
    const src = wrap(`let a\nlet b\nconst el = document.getElementById('box')\ndocument.addEventListener('keydown', onKey)\ndocument.title = t`)
    expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(3)
    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toContain(`const el = box()`)
    expect(fixed).toContain(`useEventListener('keydown', onKey, { target: document })`)
    expect(fixed).toContain(`useHead({ title: t })`)
  })

  test('a name the script only reads or passes along is not a binding', () => {
    // `documents`, `doc.document`, `{ document: … }` and `const el = document…`
    // all mention the word without binding it.
    const src = wrap(`const documents = []\nconst cfg = { document: 1 }\nuse(doc.document)\nconst el = document.getElementById('box')`)
    expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(1)
    expect(noInlineDomAccessRule.fix!(src, ctx)).toContain(`const el = box()`)
  })

  test('applies to browser-side modules too', () => {
    const moduleCtx = {
      filePath: `${process.cwd()}/resources/stores/auth.ts`,
      config: defaultConfig,
      options: { browserGlobs: ['resources/stores/**/*.ts'] },
    }
    expect(noInlineDomAccessRule.check(`import { document } from './shim'\ndocument.cookie = 'a=1'\n`, moduleCtx)).toHaveLength(0)
    expect(noInlineDomAccessRule.check(`document.cookie = 'a=1'\n`, moduleCtx)).toHaveLength(1)
  })
})

describe('stx/no-inline-dom-access — reload, history.go, and tag#id selectors', () => {
  test('rewrites location.reload() and window.location.reload() to STX refresh()', () => {
    const src = `<script client>
function reloadPage() {
  location.reload()
  window.location.reload()
}
</script>
`
    const issues = noInlineDomAccessRule.check(src, ctx)
    expect(issues).toHaveLength(2)
    expect(issues[0]!.message).toContain('refresh()')

    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toBe(`<script client>
function reloadPage() {
  refresh()
  refresh()
}
</script>
`)
    expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('does not rewrite location.reload(true) with arguments or when refresh is bound locally', () => {
    const withArg = `<script client>\nlocation.reload(true)\n</script>\n`
    expect(noInlineDomAccessRule.check(withArg, ctx)).toHaveLength(1)
    expect(noInlineDomAccessRule.fix!(withArg, ctx)).toBe(withArg)

    const bound = `<script client>\nfunction refresh() {}\nlocation.reload()\n</script>\n`
    expect(noInlineDomAccessRule.check(bound, ctx)).toHaveLength(1)
    expect(noInlineDomAccessRule.fix!(bound, ctx)).toBe(bound)
  })

  test('rewrites history.go(-1) and history.go(1) to goBack() and goForward(), leaving other offsets alone', () => {
    const src = `<script client>
history.go(-1)
window.history.go(-1)
history.go(1)
window.history.go(1)
history.go(-2)
</script>
`
    const issues = noInlineDomAccessRule.check(src, ctx)
    expect(issues).toHaveLength(4)

    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toBe(`<script client>
goBack()
goBack()
goForward()
goForward()
history.go(-2)
</script>
`)
    expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('rewrites document.querySelector("tag#id") to a ref signal when the tag matches', () => {
    const src = `<script client>
function focusEmail() {
  document.querySelector('input#email-field')?.focus()
}
</script>

<input id="email-field" type="email" />
`
    expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(1)
    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toContain('const emailField = state<HTMLElement | null>(null)')
    expect(fixed).toContain('emailField()?.focus()')
    expect(fixed).toContain('<input id="email-field" ref="emailField" type="email" />')
    expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('leaves document.querySelector("tag#id") alone when the tag name does not match the template element', () => {
    const src = `<script client>
const el = document.querySelector('div#email-field')
</script>

<input id="email-field" type="email" />
`
    expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(1)
    expect(noInlineDomAccessRule.fix!(src, ctx)).toBe(src)
  })
})

describe('stx/no-inline-dom-access — custom elements and stx-strict-ignore directives', () => {
  test('skips standalone custom-element SFCs with <script component>', () => {
    const src = `<script component>
{
  "description": "Standalone web component",
  "properties": { "token": { "type": "string", "default": "" } }
}
</script>

<script>
function onConnect() {
  document.addEventListener('pointerdown', this._outside, { passive: true })
  window.addEventListener('scroll', this._scrolled, { passive: true })
}
function onDisconnect() {
  document.removeEventListener('pointerdown', this._outside)
  window.removeEventListener('scroll', this._scrolled)
}
</script>

<div class="chart"></div>
`
    expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(0)
    expect(noInlineDomAccessRule.fix!(src, ctx)).toBe(src)
  })

  test('honors stx-strict-ignore-next-line and stx-strict-ignore in both check and fix', () => {
    const src = `<script client>
// stx-strict-ignore-next-line location.assign -- full reload required on logout
location.assign('/login')
// stx-strict-ignore-next-line
document.addEventListener('click', onDocClick)
window.history.back() // stx-strict-ignore window.history.back
// stx-strict-ignore-next-line location.assign
location.reload()
</script>
`
    const issues = noInlineDomAccessRule.check(src, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.message).toContain('location.reload()')

    const fixed = noInlineDomAccessRule.fix!(src, ctx)
    expect(fixed).toContain(`location.assign('/login')`)
    expect(fixed).toContain(`document.addEventListener('click', onDocClick)`)
    expect(fixed).toContain(`window.history.back()`)
    expect(fixed).toContain(`refresh()`)
    expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('does not treat stx-strict-ignore inside a string literal as a directive', () => {
    const src = `<script client>
const note = '// stx-strict-ignore-next-line'
location.reload()
</script>
`
    expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(1)
    expect(noInlineDomAccessRule.fix!(src, ctx)).toContain('refresh()')
  })
})
