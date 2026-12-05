import type { RuleContext } from '../../../src/types'
import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import {
  consistentDirectiveStyleRule,
  noAutofocusRule,
  noDupeElseIfRule,
  noEmptyAttributeRule,
  noNestedInteractiveRule,
  noPositiveTabindexRule,
  validElseRule,
} from '../../../src/rules/stx/directives-and-a11y'

const ctx: RuleContext = {
  filePath: '/test/Panel.stx',
  config: defaultConfig,
}

describe('stx Wave 3 directive & interactive a11y rules', () => {
  test('consistent-directive-style normalizes Vue/Alpine directives to STX shorthand', () => {
    const src = '<button v-if="ok" v-bind:disabled="busy" x-on:click="save()" v-text="label"></button>\n'
    expect(consistentDirectiveStyleRule.check(src, ctx)).toHaveLength(4)
    const fixed = consistentDirectiveStyleRule.fix!(src, ctx)
    expect(fixed).toBe('<button :if="ok" :disabled="busy" @click="save()" :text="label"></button>\n')
    expect(consistentDirectiveStyleRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('no-nested-interactive flags nested buttons and links', () => {
    expect(noNestedInteractiveRule.check('<button type="button"><a href="/docs">Docs</a></button>\n', ctx)).toHaveLength(1)
    expect(noNestedInteractiveRule.check('<a href="/docs"><button type="button">Go</button></a>\n', ctx)).toHaveLength(1)
    expect(noNestedInteractiveRule.check('<div><button type="button">A</button><a href="/b">B</a></div>\n', ctx)).toHaveLength(0)
  })

  test('no-positive-tabindex flags tabindex > 0 and allows 0 and -1', () => {
    expect(noPositiveTabindexRule.check('<div tabindex="2"></div>\n', ctx)).toHaveLength(1)
    expect(noPositiveTabindexRule.check('<div tabindex="0"></div><div tabindex="-1"></div>\n', ctx)).toHaveLength(0)
  })

  test('valid-else catches orphaned :else / :else-if and allows valid chains', () => {
    const orphan = '<div>\n  <p :else>Oops</p>\n</div>\n'
    expect(validElseRule.check(orphan, ctx)).toHaveLength(1)

    const broken = '<div>\n  <p :if="a">A</p>\n  <span>Break</span>\n  <p :else>B</p>\n</div>\n'
    expect(validElseRule.check(broken, ctx)).toHaveLength(1)

    const valid = '<div>\n  <p :if="a">A</p>\n  <p :else-if="b">B</p>\n  <p :else>C</p>\n</div>\n'
    expect(validElseRule.check(valid, ctx)).toHaveLength(0)
  })

  test('no-dupe-else-if catches repeated conditions in a chain', () => {
    const dupe = '<div>\n  <p :if="mode === \'a\'">A</p>\n  <p :else-if="mode === \'a\'">Dup</p>\n</div>\n'
    expect(noDupeElseIfRule.check(dupe, ctx)).toHaveLength(1)

    const clean = '<div>\n  <p :if="mode === \'a\'">A</p>\n  <p :else-if="mode === \'b\'">B</p>\n</div>\n'
    expect(noDupeElseIfRule.check(clean, ctx)).toHaveLength(0)
  })

  test('no-empty-attribute flags and removes empty class/id/href/src/style while keeping alt=""', () => {
    const src = '<div class="" id="ok"><img src="/a.png" alt="" /></div>\n'
    expect(noEmptyAttributeRule.check(src, ctx)).toHaveLength(1)
    const fixed = noEmptyAttributeRule.fix!(src, ctx)
    expect(fixed).toBe('<div id="ok"><img src="/a.png" alt="" /></div>\n')
    expect(noEmptyAttributeRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('no-autofocus flags autofocus when enabled', () => {
    expect(noAutofocusRule.check('<input type="text" autofocus />\n', ctx)).toHaveLength(1)
    expect(noAutofocusRule.check('<input type="text" />\n', ctx)).toHaveLength(0)
  })
})
