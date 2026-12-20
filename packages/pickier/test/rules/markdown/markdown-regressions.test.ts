import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { markdownPlugin } from '../../../src/plugins/markdown'
import { codeFenceStyleRule } from '../../../src/rules/markdown/code-fence-style'
import { fencedCodeLanguageRule } from '../../../src/rules/markdown/fenced-code-language'
import { headingStyleRule } from '../../../src/rules/markdown/heading-style'
import { linkImageStyleRule } from '../../../src/rules/markdown/link-image-style'
import { noBareUrlsRule } from '../../../src/rules/markdown/no-bare-urls'
import { noEmptyLinksRule } from '../../../src/rules/markdown/no-empty-links'
import { noInlineHtmlRule } from '../../../src/rules/markdown/no-inline-html'
import { noMissingSpaceClosedAtxRule } from '../../../src/rules/markdown/no-missing-space-closed-atx'
import { noTrailingPunctuationRule } from '../../../src/rules/markdown/no-trailing-punctuation'
import { olPrefixRule } from '../../../src/rules/markdown/ol-prefix'
import { properNamesRule } from '../../../src/rules/markdown/proper-names'
import { strongStyleRule } from '../../../src/rules/markdown/strong-style'

const ctx = { filePath: 'README.md', config: defaultConfig }

describe('markdown plugin & rule regressions', () => {
  it('checks issues on the very first line after YAML frontmatter', () => {
    const md = '---\ntitle: Hi\n---\n#TitleWithoutSpace\n'
    const issues = markdownPlugin.rules['no-missing-space-atx'].check(md, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0].line).toBe(4)
  })

  it('fenced-code-language flags second and later fences missing language', () => {
    const md = '```ts\nconst a = 1\n```\n\n```\nconst b = 2\n```\n'
    const issues = fencedCodeLanguageRule.check(md, ctx)
    expect(issues).toHaveLength(1)
    expect(issues[0].line).toBe(5)
  })

  it('no-bare-urls does not truncate trailing character before closing paren', () => {
    const md = 'See (https://example.com) for info.\n'
    expect(noBareUrlsRule.fix!(md, ctx)).toBe('See (<https://example.com>) for info.\n')
  })

  it('ol-prefix enforces one_or_ordered consistency and skips code blocks', () => {
    const inconsistent = '1. a\n2. b\n1. c\n'
    expect(olPrefixRule.check(inconsistent, ctx)).toHaveLength(1)
    const inFence = '```md\n2. ok\n5. ok\n```\n'
    expect(olPrefixRule.check(inFence, ctx)).toEqual([])
  })

  it('code-fence-style does not convert outer ~~~ wrapping inner ```', () => {
    const md = '```ts\nconst a = 1\n```\n\n~~~md\n```ts\nconst b = 2\n```\n~~~\n'
    expect(codeFenceStyleRule.fix!(md, ctx)).toBe(md)
  })

  it('heading-style does not convert blockquote or list above --- into Setext heading', () => {
    const md = '# Title\n\n> Quote\n---\n\n- item\n---\n'
    expect(headingStyleRule.fix!(md, ctx)).toBe(md)
  })

  it('no-trailing-punctuation preserves HTML entities, paragraphs above ---, and handles - option', () => {
    expect(noTrailingPunctuationRule.fix!('# A &amp;\n', ctx)).toBe('# A &amp;\n')
    expect(noTrailingPunctuationRule.fix!('Sentence.\n---\n', ctx)).toBe('Sentence.\n---\n')
    expect(() => noTrailingPunctuationRule.fix!('# Foo-\n', { ...ctx, options: { punctuation: '.-' } })).not.toThrow()
  })

  it('strong-style ignores intraword underscores and link-image-style masks inline code', () => {
    expect(strongStyleRule.fix!('foo__bar__baz\n', { ...ctx, options: { style: 'asterisk' } })).toBe('foo__bar__baz\n')
    const md = 'Use `[foo][bar]` inline.\n\n[bar]: https://example.com\n'
    expect(linkImageStyleRule.fix!(md, { ...ctx, options: { style: 'inline' } })).toBe(md)
  })

  it('proper-names escapes regex metachars, no-empty-links allows images, no-inline-html allows generics/emails, closed-atx allows C#', () => {
    expect(properNamesRule.check('Use c++ here\n', { ...ctx, options: { names: ['C++'] } })).toHaveLength(1)
    expect(noEmptyLinksRule.check('![](img.png)\n', ctx)).toEqual([])
    expect(noInlineHtmlRule.check('Use Array<string> and <user@example.com>\n', ctx)).toEqual([])
    expect(noMissingSpaceClosedAtxRule.check('## Why C#\n', ctx)).toEqual([])
  })
})
