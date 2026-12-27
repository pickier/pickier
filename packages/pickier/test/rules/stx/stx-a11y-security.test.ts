import type { RuleContext } from '../../../src/types'
import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { parseStx } from '../../../src/rules/stx/_parser'
import {
  noAriaHiddenOnFocusableRule,
  noDuplicateClassRule,
  noDuplicateIdRule,
  noStaticInlineStylesRule,
  noTargetBlankRule,
  noUnclosedTagsRule,
  noUnsafeRawHtmlRule,
  noUselessMustachesRule,
  preferButtonTypeRule,
  requireImgAltRule,
} from '../../../src/rules/stx/a11y-security'

const ctx: RuleContext = {
  filePath: '/test/Card.stx',
  config: defaultConfig,
}

describe('stx parser cache', () => {
  test('returns the same parsed instance for identical source', () => {
    const src = '<div class="card"><Card :id="id" /></div>\n'
    const first = parseStx(src)
    const second = parseStx(src)
    expect(second).toBe(first)
  })
})

describe('stx a11y, security, and template hygiene rules', () => {
  test('prefer-button-type flags <button> without type or :type', () => {
    expect(preferButtonTypeRule.check('<button @click="save()">Save</button>\n', ctx)).toHaveLength(1)
    expect(preferButtonTypeRule.check('<button type="button" @click="save()">Save</button>\n', ctx)).toHaveLength(0)
    expect(preferButtonTypeRule.check('<button :type="btnType">Save</button>\n', ctx)).toHaveLength(0)
  })

  test('prefer-button-type leaves a <Button> component alone', () => {
    expect(preferButtonTypeRule.check('<Button :title="\'Scan\'" @click="scan()" />\n', ctx)).toHaveLength(0)
    expect(preferButtonTypeRule.check('<Button>Save</Button>\n', ctx)).toHaveLength(0)
  })

  test('no-target-blank flags and auto-fixes target="_blank" without rel noopener/noreferrer', () => {
    const single = '<a href="https://example.com" target="_blank">Docs</a>\n'
    expect(noTargetBlankRule.check(single, ctx)).toHaveLength(1)
    expect(noTargetBlankRule.fix!(single, ctx)).toBe('<a href="https://example.com" target="_blank" rel="noopener noreferrer">Docs</a>\n')

    const multi = '<a\n  href="https://example.com"\n  target="_blank"\n>Docs</a>\n'
    expect(noTargetBlankRule.fix!(multi, ctx)).toBe('<a\n  href="https://example.com"\n  target="_blank"\n  rel="noopener noreferrer"\n>Docs</a>\n')

    const existingRel = '<a href="https://example.com" target="_blank" rel="external">Docs</a>\n'
    expect(noTargetBlankRule.fix!(existingRel, ctx)).toBe('<a href="https://example.com" target="_blank" rel="external noopener noreferrer">Docs</a>\n')

    const safe = '<a href="https://example.com" target="_blank" rel="noopener">Docs</a>\n'
    expect(noTargetBlankRule.check(safe, ctx)).toHaveLength(0)
  })

  test('require-img-alt flags <img> without alt/:alt/aria-hidden', () => {
    expect(requireImgAltRule.check('<img src="/logo.png" />\n', ctx)).toHaveLength(1)
    expect(requireImgAltRule.check('<img src="/logo.png" alt="Logo" />\n', ctx)).toHaveLength(0)
    expect(requireImgAltRule.check('<img src="/logo.png" :alt="brandName" />\n', ctx)).toHaveLength(0)
    expect(requireImgAltRule.check('<img src="/spacer.png" alt="" />\n', ctx)).toHaveLength(0)
    expect(requireImgAltRule.check('<img src="/decor.png" aria-hidden="true" />\n', ctx)).toHaveLength(0)
  })

  test('no-aria-hidden-on-focusable catches aria-hidden="true" on focusable controls', () => {
    expect(noAriaHiddenOnFocusableRule.check('<button aria-hidden="true">X</button>\n', ctx)).toHaveLength(1)
    expect(noAriaHiddenOnFocusableRule.check('<a href="/home" aria-hidden="true">Home</a>\n', ctx)).toHaveLength(1)
    expect(noAriaHiddenOnFocusableRule.check('<button aria-hidden="true" tabindex="-1">X</button>\n', ctx)).toHaveLength(0)
    expect(noAriaHiddenOnFocusableRule.check('<span aria-hidden="true">★</span>\n', ctx)).toHaveLength(0)
  })

  test('no-duplicate-class detects and removes repeated class tokens', () => {
    const src = '<div class="flex gap-2 flex p-4 gap-2"></div>\n'
    expect(noDuplicateClassRule.check(src, ctx)).toHaveLength(1)
    const fixed = noDuplicateClassRule.fix!(src, ctx)
    expect(fixed).toBe('<div class="flex gap-2 p-4"></div>\n')
    expect(noDuplicateClassRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('no-duplicate-id catches duplicate static ids while allowing dynamic/conditional ones', () => {
    const bad = '<section id="hero"></section>\n<div id="hero"></div>\n'
    expect(noDuplicateIdRule.check(bad, ctx)).toHaveLength(1)

    const ok = '<section :if="a" id="panel"></section>\n<section :else id="panel"></section>\n<div id="item-{{ i }}"></div>\n'
    expect(noDuplicateIdRule.check(ok, ctx)).toHaveLength(0)

    // PascalCase STX components pass `id` as a component prop, not a duplicate DOM id.
    const componentProps = '<SettingsSidebarItem id="account" />\n<SettingsPane id="account"></SettingsPane>\n<div id="account"></div>\n'
    expect(noDuplicateIdRule.check(componentProps, ctx)).toHaveLength(0)
  })

  test('no-duplicate-id allows an id in each branch of an @if, and still catches one repeated within a branch', () => {
    const branches = '@if(onPage)\n<button id="tab"></button>\n@elseif(other)\n<span id="tab"></span>\n@else\n<a id="tab"></a>\n@endif\n'
    expect(noDuplicateIdRule.check(branches, ctx)).toHaveLength(0)

    const inline = '@if(choices)\n<h2>Choices@if(count) ({{ count }})@endif</h2><select id="tab" @if(locked)disabled@endif></select>\n@else\n<input id="tab" @if(locked)readonly@endif>\n@endif\n'
    expect(noDuplicateIdRule.check(inline, ctx)).toHaveLength(0)

    const unless = '@unless(x)\n<p id="note"></p>\n@else\n<p id="note"></p>\n@endunless\n'
    expect(noDuplicateIdRule.check(unless, ctx)).toHaveLength(0)

    const sameBranch = '@if(a)\n<p id="dup"></p>\n<p id="dup"></p>\n@endif\n'
    expect(noDuplicateIdRule.check(sameBranch, ctx)).toHaveLength(1)

    const outside = '<p id="x"></p>\n@if(a)\n<p id="x"></p>\n@else\n<i></i>\n@endif\n'
    expect(noDuplicateIdRule.check(outside, ctx)).toHaveLength(1)

    const nested = '@if(a)\n@if(b)\n<p id="n"></p>\n@else\n<p id="n"></p>\n@endif\n@else\n<p id="n"></p>\n@endif\n'
    expect(noDuplicateIdRule.check(nested, ctx)).toHaveLength(0)

    // An email address is not a directive.
    const email = '<p>a@if.example</p>\n<p id="e"></p>\n<p id="e"></p>\n'
    expect(noDuplicateIdRule.check(email, ctx)).toHaveLength(1)
  })

  test('no-useless-mustaches unwraps plain string literals but keeps escape literals', () => {
    const src = `<p>{{ 'Hello' }} and {{ "{{" }}</p>\n`
    expect(noUselessMustachesRule.check(src, ctx)).toHaveLength(1)
    expect(noUselessMustachesRule.fix!(src, ctx)).toBe(`<p>Hello and {{ "{{" }}</p>\n`)
  })

  test('no-unclosed-tags catches unclosed, stray, and void closing tags', () => {
    expect(noUnclosedTagsRule.check('<div><p>Hello</div>\n', ctx)).toHaveLength(1)
    expect(noUnclosedTagsRule.check('<div>Hello</div></span>\n', ctx)).toHaveLength(1)
    expect(noUnclosedTagsRule.check('<input type="text"></input>\n', ctx)).toHaveLength(1)
    expect(noUnclosedTagsRule.check('<Input><template #prefix><span>x</span></template></Input>\n', ctx)).toHaveLength(0)
    expect(noUnclosedTagsRule.check('<section><HQCoachingStatus /><p>Ok</p></section>\n', ctx)).toHaveLength(0)
  })

  test('opt-in no-static-inline-styles and no-unsafe-raw-html detect their targets', () => {
    expect(noStaticInlineStylesRule.check('<div style="color: red" :style="dyn"></div>\n', ctx)).toHaveLength(1)
    expect(noUnsafeRawHtmlRule.check('<div :html="raw">{!! body !!}</div>\n', ctx)).toHaveLength(2)
  })
})
