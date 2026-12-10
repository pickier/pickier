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

    test('rewrites document.getElementById and document.querySelector("#id") to useRef() and stamps ref on matching template element', () => {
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
      expect(fixed).toContain(`const input = useRef('searchInput').current`)
      expect(fixed).toContain(`useRef('resultsList').current?.scrollIntoView()`)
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
      expect(fixed).toContain(`const el = useRef('queryField').current`)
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
onMount(() => {
  useRef('hero').current?.focus()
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
        expect(fixed).toContain(`const field = useRef('email').current`)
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

      test('rewrites chained selector.addEventListener calls and unique .class / [data-*] selectors to useRef + useEventListener', () => {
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
        expect(noInlineDomAccessRule.check(src, ctx)).toHaveLength(4)
        const fixed = noInlineDomAccessRule.fix!(src, ctx)
        expect(fixed).toContain(`useEventListener('click', onSave, { target: useRef('save-btn').current })`)
        expect(fixed).toContain(`useEventListener('click', onClose, { target: useRef('close-modal').current, once: true })`)
        expect(fixed).toContain(`const input = useRef('search').current`)
        expect(fixed).toContain('<button id="save-btn" ref="save-btn">Save</button>')
        expect(fixed).toContain('<button class="btn close-modal" ref="close-modal">Close</button>')
        expect(fixed).toContain('<input data-search ref="search" type="search" />')
        // Non-unique `.row` selector is left untouched and still reported
        expect(fixed).toContain(`const ambiguous = document.querySelector('.row')`)
        expect(noInlineDomAccessRule.check(fixed, ctx)).toHaveLength(1)
      })
    })
