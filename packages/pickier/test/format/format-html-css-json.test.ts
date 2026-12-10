import type { PickierConfig } from '../../src/types'
import { describe, expect, test } from 'bun:test'
import { defaultConfig } from '../../src/config'
import { formatCode } from '../../src/format'

describe('HTML, CSS, and generic JSON formatting', () => {
  test('formats .html files, keeping up to the default three attributes per line', () => {
    const src = '<section id="main" class="hero"><h1>Hello</h1><a href="/docs" class="btn" target="_blank">Docs</a></section>\n'
    const formatted = formatCode(src, defaultConfig, '/test/page.html')
    expect(formatted).toBe(`<section id="main" class="hero">
  <h1>Hello</h1>
  <a href="/docs" class="btn" target="_blank">Docs</a>
</section>
`)
    expect(formatCode(formatted, defaultConfig, '/test/page.html')).toBe(formatted)
  })

  test('formats .html files one attribute per line when configured', () => {
    const cfg: PickierConfig = {
      ...defaultConfig,
      format: { ...defaultConfig.format, maxAttributesPerLine: 1 },
    }
    const src = '<section id="main" class="hero"><h1>Hello</h1><a href="/docs" class="btn" target="_blank">Docs</a></section>\n'
    const formatted = formatCode(src, cfg, '/test/page.html')
    expect(formatted).toBe(`<section
  id="main"
  class="hero"
>
  <h1>Hello</h1>
  <a
    href="/docs"
    class="btn"
    target="_blank"
  >Docs</a>
</section>
`)
    expect(formatCode(formatted, cfg, '/test/page.html')).toBe(formatted)
  })

  test('formats .css files with proper nesting, brace spacing, and property spacing', () => {
    const src = `.card{
    color:red;
  --accent:#0ea5e9;
background-color :  white;
  &:hover{
  opacity:0.9;
  }
}

@media (min-width: 768px){
  .card{
    padding:1rem;
  }
}
`
    const formatted = formatCode(src, defaultConfig, '/test/app.css')
    expect(formatted).toBe(`.card {
  color: red;
  --accent: #0ea5e9;
  background-color: white;
  &:hover {
    opacity: 0.9;
  }
}

@media (min-width: 768px) {
  .card {
    padding: 1rem;
  }
}
`)
    expect(formatCode(formatted, defaultConfig, '/test/app.css')).toBe(formatted)
  })

  test('pretty-prints generic .json files while preserving key order and leaving .jsonc untouched', () => {
    const minified = '{"z":1,"a":[true,false],"nested":{"k":"v"}}'
    const formatted = formatCode(minified, defaultConfig, '/test/data.json')
    expect(formatted).toBe(`{
  "z": 1,
  "a": [
    true,
    false
  ],
  "nested": {
    "k": "v"
  }
}
`)
    expect(formatCode(formatted, defaultConfig, '/test/data.json')).toBe(formatted)

    // .jsonc with comments is preserved
    const jsonc = '{\n  // comment\n  "a": 1\n}\n'
    expect(formatCode(jsonc, defaultConfig, '/test/settings.jsonc')).toBe(jsonc)
  })
})
