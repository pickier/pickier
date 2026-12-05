import { describe, expect, it } from 'bun:test'
import { defaultConfig } from '../../../src/config'
import { fixText, lintText } from '../../../src/linter'

const securityConfig = {
  ...defaultConfig,
  pluginRules: {
    ...defaultConfig.pluginRules,
    'security/no-hardcoded-secrets': 'error' as const,
    'security/no-inner-html': 'warn' as const,
    'security/no-document-write': 'warn' as const,
    'security/no-implied-eval': 'error' as const,
  },
}

describe('security plugin (security/*)', () => {
  it('security/no-hardcoded-secrets detects AWS, GitHub, Stripe, and PEM private keys', async () => {
    const awsKey = ['AKIA', 'IOSFODNN7EXAMPLE'].join('')
    const ghToken = ['ghp_', 'a'.repeat(36)].join('')
    const stripeKey = ['sk_live_', '1234567890abcdef12345678'].join('')
    const pemHeader = ['-----BEGIN ', 'PRIVATE KEY-----'].join('')

    const src = [
      `export const aws = '${awsKey}'`,
      `export const gh = '${ghToken}'`,
      `export const stripe = '${stripeKey}'`,
      `export const pem = '${pemHeader}'`,
      'export const safe = process.env.API_KEY',
      '',
    ].join('\n')

    const issues = await lintText(src, securityConfig, 'secrets.ts')
    const secretIssues = issues.filter(i => i.ruleId === 'security/no-hardcoded-secrets')
    expect(secretIssues.length).toBe(4)
    expect(secretIssues.map(i => i.line)).toEqual([1, 2, 3, 4])
  })

  it('security/no-inner-html flags innerHTML, outerHTML, and insertAdjacentHTML while ignoring strings/comments', async () => {
    const src = [
      'el.innerHTML = userInput',
      'el.outerHTML += chunk',
      'el.insertAdjacentHTML(\'beforeend\', html)',
      'el.textContent = userInput',
      '// el.innerHTML = comment',
      'const doc = \'el.innerHTML = string\'',
      '',
    ].join('\n')

    const issues = await lintText(src, securityConfig, 'dom.ts')
    const innerHtml = issues.filter(i => i.ruleId === 'security/no-inner-html')
    expect(innerHtml.length).toBe(3)
    expect(innerHtml.map(i => i.line)).toEqual([1, 2, 3])
  })

  it('security/no-document-write flags document.write and document.writeln', async () => {
    const src = [
      'document.write(\'<b>hi</b>\')',
      'document.writeln(\'line\')',
      'const label = \'document.write(x)\'',
      '',
    ].join('\n')

    const issues = await lintText(src, securityConfig, 'doc.ts')
    const docWrite = issues.filter(i => i.ruleId === 'security/no-document-write')
    expect(docWrite.length).toBe(2)
  })

  it('security/no-implied-eval flags string timers and new Function while allowing function callbacks', async () => {
    const src = [
      'setTimeout(\'alert(1)\', 100)',
      'setInterval("tick()", 1000)',
      'const fn = new Function(\'a\', \'return a + 1\')',
      'setTimeout(() => fn(1), 100)',
      '',
    ].join('\n')

    const issues = await lintText(src, securityConfig, 'eval.ts')
    const implied = issues.filter(i => i.ruleId === 'security/no-implied-eval')
    expect(implied.length).toBe(3)
    expect(implied.map(i => i.line)).toEqual([1, 2, 3])
  })

  it('security rules remain opt-in (off by default)', async () => {
    const src = 'el.innerHTML = x\ndocument.write(y)\n'
    const issues = await lintText(src, defaultConfig, 'optin.ts')
    expect(issues.filter(i => i.ruleId.startsWith('security/'))).toHaveLength(0)
  })
})

describe('json/sort-keys', () => {
  it('detects unsorted keys and recursively sorts them idempotently while skipping .jsonc', async () => {
    const cfg = {
      ...defaultConfig,
      pluginRules: { ...defaultConfig.pluginRules, 'json/sort-keys': 'warn' as const },
    }
    const unsorted = '{\n  "z": 1,\n  "a": {\n    "d": 2,\n    "b": 3\n  }\n}\n'
    const issues = await lintText(unsorted, cfg, 'en.json')
    expect(issues.some(i => i.ruleId === 'json/sort-keys')).toBe(true)

    const fixed = fixText(unsorted, cfg, 'en.json')
    expect(fixed).toBe('{\n  "a": {\n    "b": 3,\n    "d": 2\n  },\n  "z": 1\n}\n')
    expect(await lintText(fixed, cfg, 'en.json')).toHaveLength(0)
    expect(fixText(fixed, cfg, 'en.json')).toBe(fixed)

    // .jsonc files are skipped so comments are never stripped
    expect(await lintText(unsorted, cfg, 'settings.jsonc')).toHaveLength(0)
  })
})
