import type { PickierConfig, RuleContext } from '../../../src/types'
import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { formatCode } from '../../../src/format'
import { fixText, lintText } from '../../../src/linter'
import { attributeQuotesRule, attributesOrderRule, firstAttributeLinebreakRule, htmlClosingBracketNewlineRule, htmlClosingBracketSpacingRule, noMultiSpacesRule, noSpacesAroundEqualSignsInAttributeRule } from '../../../src/rules/stx/attribute-formatting'
import { componentNameCasingRule, noDuplicateAttributesRule, noEmptyBlockRule, noLoneTemplateRule, noTextareaMustacheRule, noUseIfWithForRule, requireForKeyRule } from '../../../src/rules/stx/component-rules'
import { maxAttributesPerLineRule } from '../../../src/rules/stx/max-attributes-per-line'
import { noUnusedScriptImportsRule, scriptImportsRule, scriptPreferConstRule } from '../../../src/rules/stx/script-blocks'
import { elementNewlineRule, htmlCommentContentSpacingRule, htmlIndentRule, htmlSelfClosingRule, mustacheInterpolationSpacingRule, paddingLineBetweenBlocksRule } from '../../../src/rules/stx/template-formatting'

const ctx: RuleContext = {
  filePath: '/test/Component.stx',
  config: defaultConfig,
}

describe('stx/max-attributes-per-line', () => {
  /** The wrapping mechanics are easiest to read at a limit of 1. */
  const limit1: RuleContext = { ...ctx, options: { max: 1 } }

  test('allows a single attribute on one line by default', () => {
    const src = '<section :id="accountId">\n  <h2 :text="title"></h2>\n</section>\n'
    expect(maxAttributesPerLineRule.check(src, ctx)).toHaveLength(0)
    expect(maxAttributesPerLineRule.fix!(src, ctx)).toBe(src)
  })

  test('defaults to 3 attributes per line, not 1', () => {
    const three = '<button type="button" :disabled="busy" @click="save()"></button>\n'
    expect(maxAttributesPerLineRule.check(three, ctx)).toHaveLength(0)
    expect(maxAttributesPerLineRule.fix!(three, ctx)).toBe(three)

    const four = '<button type="button" :disabled="busy" @click="save()" id="save"></button>\n'
    const issues = maxAttributesPerLineRule.check(four, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.message).toContain('maximum 3 attributes per line')
  })

  test('flags and wraps multiple attributes to 1 per line when configured', () => {
    const src = '<HQCoachingStatus :if="hcAccountStatus" :portal="hcAccountSource" />\n'
    const issues = maxAttributesPerLineRule.check(src, limit1)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.ruleId).toBe('stx/max-attributes-per-line')
    expect(issues[0]!.message).toContain(':portal')

    const fixed = maxAttributesPerLineRule.fix!(src, limit1)
    expect(fixed).toBe(
      '<HQCoachingStatus\n  :if="hcAccountStatus"\n  :portal="hcAccountSource"\n/>\n',
    )
    expect(maxAttributesPerLineRule.check(fixed, limit1)).toHaveLength(0)
    expect(maxAttributesPerLineRule.fix!(fixed, limit1)).toBe(fixed)
  })

  test('supports configurable singleline and multiline limits (number and Vue-style object)', () => {
    const src = '<button type="button" :disabled="busy" @click="save()"></button>\n'
    expect(maxAttributesPerLineRule.check(src, { ...ctx, options: { singleline: 3, multiline: 1 } })).toHaveLength(0)
    expect(maxAttributesPerLineRule.check(src, { ...ctx, options: { singleline: { max: 2 }, multiline: { max: 1 } } })).toHaveLength(1)
    expect(maxAttributesPerLineRule.check(src, { ...ctx, options: { max: 3 } })).toHaveLength(0)

    const fixed = maxAttributesPerLineRule.fix!(src, { ...ctx, options: { singleline: 1, multiline: 2 } })
    expect(fixed).toBe(
      '<button\n  type="button" :disabled="busy"\n  @click="save()"\n></button>\n',
    )
    expect(maxAttributesPerLineRule.check(fixed, { ...ctx, options: { singleline: 1, multiline: 2 } })).toHaveLength(0)
  })

  test('handles > and => inside quoted attribute expressions safely', () => {
    const src = '<button :if="items.some(x => x.count > 0)" type="button" @click="go()"></button>\n'
    const fixed = maxAttributesPerLineRule.fix!(src, limit1)
    expect(fixed).toBe(
      '<button\n  :if="items.some(x => x.count > 0)"\n  type="button"\n  @click="go()"\n></button>\n',
    )
  })

  test('splits multiline tags that have more than max attributes on one line', () => {
    const src = '<button\n  type="button" :disabled="busy"\n  @click="save()"\n></button>\n'
    const issues = maxAttributesPerLineRule.check(src, limit1)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.line).toBe(2)

    const fixed = maxAttributesPerLineRule.fix!(src, limit1)
    expect(fixed).toBe(
      '<button\n  type="button"\n  :disabled="busy"\n  @click="save()"\n></button>\n',
    )
  })

  test('preserves inline Blade directives inside attribute lists', () => {
    const src = '<button\n  class="feature-btn @if (active)active@endif"\n  @if (onclick)onclick="{{ onclick }}"@endif\n>\n  {{ label }}\n</button>\n'
    expect(maxAttributesPerLineRule.check(src, ctx)).toHaveLength(0)
    expect(maxAttributesPerLineRule.fix!(src, ctx)).toBe(src)
  })

  test('detects an attribute sharing the closing line of a multiline attribute value', () => {
    const src = '<Card\n  title="Hello\n    World" id="hero"\n/>\n'
    const issues = maxAttributesPerLineRule.check(src, limit1)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.message).toContain('id')

    const fixed = maxAttributesPerLineRule.fix!(src, limit1)
    expect(fixed).toBe('<Card\n  title="Hello\n    World"\n  id="hero"\n/>\n')
    expect(maxAttributesPerLineRule.check(fixed, limit1)).toHaveLength(0)
  })
})

describe('stx attribute formatting rules', () => {
  test('first-attribute-linebreak enforces first attribute on new line for multiline tags', () => {
    const src = '<button type="button"\n  :disabled="busy"\n></button>\n'
    expect(firstAttributeLinebreakRule.check(src, ctx)).toHaveLength(1)
    const fixed = firstAttributeLinebreakRule.fix!(src, ctx)
    expect(fixed).toBe('<button\n  type="button"\n  :disabled="busy"\n></button>\n')
    expect(firstAttributeLinebreakRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('html-closing-bracket-newline aligns closing bracket on multiline tags', () => {
    const src = '<button\n  type="button"\n  :disabled="busy"></button>\n'
    expect(htmlClosingBracketNewlineRule.check(src, ctx)).toHaveLength(1)
    const fixed = htmlClosingBracketNewlineRule.fix!(src, ctx)
    expect(fixed).toBe('<button\n  type="button"\n  :disabled="busy"\n></button>\n')
    expect(htmlClosingBracketNewlineRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('html-closing-bracket-spacing enforces spacing around <, >, and />', () => {
    const src = '<Card/><div ></div>\n'
    expect(htmlClosingBracketSpacingRule.check(src, ctx)).toHaveLength(2)
    const fixed = htmlClosingBracketSpacingRule.fix!(src, ctx)
    expect(fixed).toBe('<Card /><div></div>\n')
    expect(htmlClosingBracketSpacingRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('attribute-quotes converts single/unquoted attributes to double quotes', () => {
    const src = `<div class='card' id=main title='Say "hi"'></div>\n`
    expect(attributeQuotesRule.check(src, ctx)).toHaveLength(2)
    const fixed = attributeQuotesRule.fix!(src, ctx)
    expect(fixed).toBe(`<div class="card" id="main" title='Say "hi"'></div>\n`)
    expect(attributeQuotesRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('no-spaces-around-equal-signs-in-attribute strips spaces around =', () => {
    const src = '<button type = "button" :disabled= "busy"></button>\n'
    expect(noSpacesAroundEqualSignsInAttributeRule.check(src, ctx)).toHaveLength(2)
    const fixed = noSpacesAroundEqualSignsInAttributeRule.fix!(src, ctx)
    expect(fixed).toBe('<button type="button" :disabled="busy"></button>\n')
  })

  test('no-multi-spaces collapses repeated spaces between attributes', () => {
    const src = '<button  type="button"   class="btn"></button>\n'
    expect(noMultiSpacesRule.check(src, ctx)).toHaveLength(2)
    const fixed = noMultiSpacesRule.fix!(src, ctx)
    expect(fixed).toBe('<button type="button" class="btn"></button>\n')
  })

  test('attributes-order orders directives, identity, styling, bindings, events, and content', () => {
    const src = '<button\n  @click="save()"\n  :text="label"\n  type="button"\n  :if="ready"\n  class="btn"\n></button>\n'
    expect(attributesOrderRule.check(src, ctx)).toHaveLength(1)
    const fixed = attributesOrderRule.fix!(src, ctx)
    expect(fixed).toBe('<button\n  :if="ready"\n  type="button"\n  class="btn"\n  @click="save()"\n  :text="label"\n></button>\n')
    expect(attributesOrderRule.check(fixed, ctx)).toHaveLength(0)
  })
})

describe('stx template structure & formatting rules', () => {
  test('element-newline splits jammed elements while preserving empty pairs and inline prose', () => {
    const src = '<section><HQCoachingStatus /><h2 :text="title"></h2><p>Hello <strong>world</strong>!</p></section>\n'
    expect(elementNewlineRule.check(src, ctx).length).toBeGreaterThan(0)
    const fixed = elementNewlineRule.fix!(src, ctx)
    expect(fixed).toBe('<section>\n<HQCoachingStatus />\n<h2 :text="title"></h2>\n<p>Hello <strong>world</strong>!</p>\n</section>\n')
    expect(elementNewlineRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('padding-line-between-blocks ensures blank lines between <script>, <script client>, and markup', () => {
    const src = '<script>\nconst a = 1\n</script>\n<script client>\nconst b = 2\n</script>\n<section></section>\n'
    expect(paddingLineBetweenBlocksRule.check(src, ctx)).toHaveLength(2)
    const fixed = paddingLineBetweenBlocksRule.fix!(src, ctx)
    expect(fixed).toBe('<script>\nconst a = 1\n</script>\n\n<script client>\nconst b = 2\n</script>\n\n<section></section>\n')
    expect(paddingLineBetweenBlocksRule.check(fixed, ctx)).toHaveLength(0)
  })

  test('html-indent normalizes nested tags, multiline self-closing components, and Blade directives', () => {
    const src = `@extends('layouts/main')

@section('title', 'Home')

@section('content')
<section :id="id">
<HQCoachingStatus
:if="show"
:portal="portal"
/>
      <h2>Title</h2>
@if (ready)
<p>Ready</p>
@else
<p>Loading</p>
@endif
    </section>
@endsection
`
    const fixed = htmlIndentRule.fix!(src, ctx)
    expect(fixed).toBe(`@extends('layouts/main')

@section('title', 'Home')

@section('content')
  <section :id="id">
    <HQCoachingStatus
      :if="show"
      :portal="portal"
    />
    <h2>Title</h2>
    @if (ready)
      <p>Ready</p>
    @else
      <p>Loading</p>
    @endif
  </section>
@endsection
`)
      expect(htmlIndentRule.check(fixed, ctx)).toHaveLength(0)
    })

    test('html-self-closing converts empty custom components and <slot> to self-closing', () => {
      const src = '<HQCoachingStatus :portal="p"></HQCoachingStatus>\n<slot></slot>\n<button :text="x"></button>\n'
      expect(htmlSelfClosingRule.check(src, ctx)).toHaveLength(2)
      const fixed = htmlSelfClosingRule.fix!(src, ctx)
      expect(fixed).toBe('<HQCoachingStatus :portal="p" />\n<slot />\n<button :text="x"></button>\n')
    })

    test('mustache-interpolation-spacing pads {{ expr }} and {!! expr !!}', () => {
      const src = '<p>{{title}} and {!!  rawHtml!!}</p>\n'
      expect(mustacheInterpolationSpacingRule.check(src, ctx)).toHaveLength(2)
      const fixed = mustacheInterpolationSpacingRule.fix!(src, ctx)
      expect(fixed).toBe('<p>{{ title }} and {!! rawHtml !!}</p>\n')
    })

    test('html-comment-content-spacing pads HTML comments', () => {
      const src = '<!--hero section-->\n<!-- already padded -->\n'
      expect(htmlCommentContentSpacingRule.check(src, ctx)).toHaveLength(1)
      const fixed = htmlCommentContentSpacingRule.fix!(src, ctx)
      expect(fixed).toBe('<!-- hero section -->\n<!-- already padded -->\n')
    })
  })

  describe('stx component correctness rules', () => {
    test('require-for-key flags :for without :key and ignores <label :for>', () => {
      const bad = '<article :for="item in items"></article>\n'
      const good = '<article :for="item in items" :key="item.id"></article>\n<label :for="inputId">Name</label>\n'
      expect(requireForKeyRule.check(bad, ctx)).toHaveLength(1)
      expect(requireForKeyRule.check(good, ctx)).toHaveLength(0)
    })

    test('no-duplicate-attributes catches duplicates while allowing STX SSR fallback + reactive pairs', () => {
      const bad = '<button type="button" type="submit" :if="a" :if="b"></button>\n'
      const ssrFallback = '<input placeholder="Search" :placeholder="t(\'search\')" class="base" :class="extra" />\n'
      expect(noDuplicateAttributesRule.check(bad, ctx)).toHaveLength(2)
      expect(noDuplicateAttributesRule.check(ssrFallback, ctx)).toHaveLength(0)
    })

    test('no-use-if-with-for flags :if and :for on the same element', () => {
      const bad = '<li :if="item.active" :for="item in items" :key="item.id"></li>\n'
      expect(noUseIfWithForRule.check(bad, ctx)).toHaveLength(1)
    })

    test('no-empty-block flags empty <script> and <style> but allows external src', () => {
      const src = '<script></script>\n<script src="/app.js"></script>\n<style>  </style>\n'
      expect(noEmptyBlockRule.check(src, ctx)).toHaveLength(2)
    })

    test('component-name-casing flags camelCase tags while allowing PascalCase, HTML, SVG, and web components', () => {
      const src = '<myWidget />\n<HQCoachingStatus />\n<my-web-component></my-web-component>\n<linearGradient></linearGradient>\n'
      const issues = componentNameCasingRule.check(src, ctx)
      expect(issues).toHaveLength(1)
      expect(issues[0]!.message).toContain('MyWidget')
    })

    test('no-lone-template flags bare nested <template> without directives', () => {
      const src = '<template>\n  <div>\n    <template><p>hi</p></template>\n    <template :if="ok"><p>ok</p></template>\n  </div>\n</template>\n'
      expect(noLoneTemplateRule.check(src, ctx)).toHaveLength(1)
    })

    test('no-textarea-mustache flags mustache inside textarea', () => {
      const src = '<textarea>{{ message }}</textarea>\n<textarea :value="message"></textarea>\n'
      expect(noTextareaMustacheRule.check(src, ctx)).toHaveLength(1)
    })
  })

  describe('stx embedded <script> rules', () => {
    test('script-prefer-const flags and fixes un-reassigned let inside <script client>', () => {
      const src = '<script client>\nlet count = 1\nconsole.log(count)\n</script>\n\n<p :text="count"></p>\n'
      const issues = scriptPreferConstRule.check(src, ctx)
      expect(issues).toHaveLength(1)
      expect(issues[0]!.line).toBe(2)
      const fixed = scriptPreferConstRule.fix!(src, ctx)
      expect(fixed).toContain('const count = 1')
    })

    test('script-imports flags duplicate and dist imports inside <script>', () => {
      const src = `<script client>\nimport { a, a } from './x'\nimport { b } from '../dist/y'\n</script>\n`
      const issues = scriptImportsRule.check(src, ctx)
      expect(issues).toHaveLength(2)
    })

    test('no-unused-script-imports keeps template-used imports and removes truly unused ones', () => {
      const src = `<script client>\nimport { usedInScript, usedInTemplate, neverUsed } from './copy'\nconst label = usedInScript()\n</script>\n\n<p :text="usedInTemplate(label)"></p>\n`
      const issues = noUnusedScriptImportsRule.check(src, ctx)
      expect(issues).toHaveLength(1)
      expect(issues[0]!.message).toContain('neverUsed')

      const fixed = noUnusedScriptImportsRule.fix!(src, ctx)
      expect(fixed).toContain('import { usedInScript, usedInTemplate } from \'./copy\'')
      expect(noUnusedScriptImportsRule.check(fixed, ctx)).toHaveLength(0)
    })
  })

  describe('stx end-to-end linting and formatting (HQCoachingAccount pattern)', () => {
    const messyComponent = `<script>
interface Props { portal?: any, slug?: string }
const { portal = null, slug = '' } = defineProps<Props>()
</script>
<script client>
import { brandText, brandSubscriptionStatus } from '../../functions/brand-copy'
const hcAccountSource = useReactiveProp('portal', null)
const hcAccountId = useReactiveProp('instance', 'account')
</script>
<section :id="hcAccountId">
<HQCoachingStatus :if="hcAccountStatus" :portal="hcAccountSource" /><h2 :text="brandText('Your subscription')"></h2><article :for="subscription in hcAccountActive" :key="subscription.id" class="hq-card"><span :text="brandSubscriptionStatus(subscription)"></span><button :if="subscription.can_cancel" type="button" :disabled="hcAccountBusy" @click="cancel(subscription.id)" :text="brandText('Cancel')"></button></article></section>
`

    test('lintText + fixText produces clean, idempotent, zero-issue output', async () => {
      const before = await lintText(messyComponent, defaultConfig, '/app/HQCoachingAccount.stx')
      expect(before.some(i => i.ruleId === 'stx/max-attributes-per-line')).toBe(true)
      expect(before.some(i => i.ruleId === 'stx/element-newline')).toBe(true)
      expect(before.some(i => i.ruleId === 'stx/padding-line-between-blocks')).toBe(true)

      const fixed = fixText(messyComponent, defaultConfig, '/app/HQCoachingAccount.stx')
      expect(fixText(fixed, defaultConfig, '/app/HQCoachingAccount.stx')).toBe(fixed)

      const after = await lintText(fixed, defaultConfig, '/app/HQCoachingAccount.stx')
      expect(after).toHaveLength(0)

      // Two attributes fit under the default limit of 3 and stay inline.
      expect(fixed).toContain('<HQCoachingStatus :if="hcAccountStatus" :portal="hcAccountSource" />')
      expect(fixed).toContain('<button\n      :if="subscription.can_cancel" type="button" :disabled="hcAccountBusy"\n      @click="cancel(subscription.id)" :text="brandText(\'Cancel\')"\n    ></button>')
    })

    test('formatCode formats both embedded <script> blocks and template markup idempotently', async () => {
      const formatted = formatCode(messyComponent, defaultConfig, '/app/HQCoachingAccount.stx')
      expect(formatCode(formatted, defaultConfig, '/app/HQCoachingAccount.stx')).toBe(formatted)
      // Script imports sorted cleanly
      expect(formatted).toContain('import { brandSubscriptionStatus, brandText } from \'../../functions/brand-copy\'')
      // Template formatted to the default 3 attributes per line
      expect(formatted).toContain('<HQCoachingStatus :if="hcAccountStatus" :portal="hcAccountSource" />')
      expect(formatted).toContain('<button\n      :if="subscription.can_cancel" type="button" :disabled="hcAccountBusy"\n      @click="cancel(subscription.id)" :text="brandText(\'Cancel\')"\n    ></button>')
      const after = await lintText(formatted, defaultConfig, '/app/HQCoachingAccount.stx')
      expect(after).toHaveLength(0)
    })

    test('custom maxAttributesPerLine config option is respected by both lint and format without duplicating pluginRules', async () => {
      const cfg: PickierConfig = {
        ...defaultConfig,
        format: { ...defaultConfig.format, maxAttributesPerLine: 2 },
      }
      const twoAttrs = '<HQCoachingStatus :if="show" :portal="portal" />\n'
      const threeAttrs = '<HQCoachingStatus :if="show" :portal="portal" :variant="variant" />\n'

      expect(await lintText(twoAttrs, cfg, '/app/A.stx')).toHaveLength(0)
      expect(formatCode(twoAttrs, cfg, '/app/A.stx')).toBe(twoAttrs)

      const issues = await lintText(threeAttrs, cfg, '/app/A.stx')
      expect(issues.some(i => i.ruleId === 'stx/max-attributes-per-line')).toBe(true)

      const formatted = formatCode(threeAttrs, cfg, '/app/A.stx')
      expect(formatted).toBe(
        '<HQCoachingStatus\n  :if="show" :portal="portal"\n  :variant="variant"\n/>\n',
      )
      expect(await lintText(formatted, cfg, '/app/A.stx')).toHaveLength(0)
      expect(formatCode(formatted, cfg, '/app/A.stx')).toBe(formatted)
    })

    test('format.maxAttributesPerLine supports object { singleline, multiline } and wraps massive one-line components', async () => {
      const cfg: PickierConfig = {
        ...defaultConfig,
        format: { ...defaultConfig.format, maxAttributesPerLine: { singleline: 3, multiline: 1 } },
      }
      const threeAttrs = '<DataTable :rows="rows" :columns="cols" sortable />\n'
      expect(await lintText(threeAttrs, cfg, '/app/Table.stx')).toHaveLength(0)
      expect(formatCode(threeAttrs, cfg, '/app/Table.stx')).toBe(threeAttrs)

      const massiveOneLiner = '<DataTable :rows="rows" :columns="cols" :page="page" :page-size="25" :loading="isLoading" :empty-label="emptyText" sortable searchable @sort="onSort" @select="onSelect" />\n'
      const before = await lintText(massiveOneLiner, cfg, '/app/Table.stx')
      expect(before.filter(i => i.ruleId === 'stx/max-attributes-per-line')).toHaveLength(7)

      const formatted = formatCode(massiveOneLiner, cfg, '/app/Table.stx')
      expect(formatted).toBe(
        '<DataTable\n'
        + '  :rows="rows"\n'
        + '  :columns="cols"\n'
        + '  :page="page"\n'
        + '  :page-size="25"\n'
        + '  :loading="isLoading"\n'
        + '  :empty-label="emptyText"\n'
        + '  sortable\n'
        + '  searchable\n'
        + '  @sort="onSort"\n'
        + '  @select="onSelect"\n'
        + '/>\n',
      )
      expect(await lintText(formatted, cfg, '/app/Table.stx')).toHaveLength(0)
      expect(formatCode(formatted, cfg, '/app/Table.stx')).toBe(formatted)
    })

    test('formatCode upgrades client DOM selectors/listeners to STX reactivity and wraps stamped ref attributes idempotently', async () => {
      const src = `<script client>
document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("searchBox");
  input?.focus();
});
document.addEventListener("keydown", onKeyDown, { passive: true });
</script>
<section><SearchBar id="searchBox" placeholder="Search" :value="query" @input="onInput" /></section>
`
      const formatted = formatCode(src, defaultConfig, '/app/SearchPage.stx')
      expect(formatted).toContain('onMount(() => {')
      expect(formatted).toContain('const searchBox = state<HTMLElement | null>(null)')
      expect(formatted).toContain('const input = searchBox()')
      expect(formatted).not.toContain('useRef')
      expect(formatted).toContain('useEventListener(\'keydown\', onKeyDown, { target: document, passive: true })')
      expect(formatted).toContain('<SearchBar\n    id="searchBox" ref="searchBox" placeholder="Search"\n    :value="query" @input="onInput"\n  />')
      expect(formatCode(formatted, defaultConfig, '/app/SearchPage.stx')).toBe(formatted)

      const after = await lintText(formatted, defaultConfig, '/app/SearchPage.stx')
      expect(after).toHaveLength(0)
    })

    test('maxAttributesPerLine keeps multiline attribute values on their own line when multiline > 1', async () => {
      const cfg: PickierConfig = {
        ...defaultConfig,
        format: { ...defaultConfig.format, maxAttributesPerLine: { singleline: 2, multiline: 2 } },
      }
      const src = `<Chart title="Revenue" :options="{
  legend: true,
}" height="300" width="600" />
`
      const formatted = formatCode(src, cfg, '/app/Chart.stx')
      expect(formatted).toContain('  title="Revenue"\n  :options="{\n  legend: true,\n}"\n  height="300" width="600"\n')
      expect(formatCode(formatted, cfg, '/app/Chart.stx')).toBe(formatted)
      expect((await lintText(formatted, cfg, '/app/Chart.stx')).filter(i => i.ruleId === 'stx/max-attributes-per-line')).toHaveLength(0)
    })

    test('stx/max-attributes-per-line also lints and fixes plain .html files consistently with formatCode', async () => {
      const src = '<a href="/docs" class="btn" target="_blank" rel="noopener noreferrer">Docs</a>\n'
      const issues = await lintText(src, defaultConfig, '/app/index.html')
      expect(issues.filter(i => i.ruleId === 'stx/max-attributes-per-line')).toHaveLength(1)

      const fixed = await fixText(src, defaultConfig, '/app/index.html')
      expect(fixed).toBe(`<a
  href="/docs" class="btn" target="_blank"
  rel="noopener noreferrer"
>Docs</a>
`)
      expect((await lintText(fixed, defaultConfig, '/app/index.html')).filter(i => i.ruleId === 'stx/max-attributes-per-line')).toHaveLength(0)
      expect(formatCode(fixed, defaultConfig, '/app/index.html')).toBe(fixed)
    })
  })
