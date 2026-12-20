import type { BunPressOptions } from '@stacksjs/bunpress'

export default {
  verbose: false,

  nav: [
    { text: 'Home', link: '/' },
    { text: 'Guide', link: '/guide/getting-started' },
    { text: 'Configuration', link: '/config' },
    { text: 'Rules', link: '/rules/' },
    { text: 'CLI', link: '/cli' },
    { text: 'Benchmarks', link: '/features/benchmarks' },
    { text: 'API', link: '/api/' },
    { text: 'GitHub', link: 'https://github.com/pickier/pickier' },
  ],

  markdown: {
    title: 'Pickier - Fast Linting & Formatting',
    meta: {
      description: 'Fast linting and formatting. Minimal defaults. Extensible. Built for speed with Bun.',
      author: 'Stacks.js',
    },

    sidebar: {
      '/guide/': [
        {
          text: 'Getting Started',
          items: [
            { text: 'Introduction', link: '/guide/getting-started' },
            { text: 'Installation', link: '/install' },
            { text: 'Configuration', link: '/guide/configuration' },
          ],
        },
        {
          text: 'Usage',
          items: [
            { text: 'CLI Commands', link: '/cli' },
            { text: 'Programmatic API', link: '/api/programmatic' },
            { text: 'CI/CD Integration', link: '/guide/ci-cd' },
          ],
        },
        {
          text: 'Rules',
          items: [
            { text: 'Overview', link: '/rules/overview' },
            { text: 'ESLint Integration', link: '/guide/eslint' },
            { text: 'Custom Plugins', link: '/advanced/plugin-system' },
          ],
        },
      ],
      '/features/': [
        {
          text: 'Features',
          items: [
            { text: 'Linting', link: '/features/linting-basics' },
            { text: 'Formatting', link: '/features/formatting' },
            { text: 'Imports', link: '/features/imports' },
            { text: 'JSON & Config Sorting', link: '/features/json-and-config-sorting' },
            { text: 'Performance', link: '/features/performance' },
            { text: 'Benchmarks', link: '/features/benchmarks' },
          ],
        },
      ],
      '/advanced/': [
        {
          text: 'Advanced',
          items: [
            { text: 'Configuration', link: '/advanced/configuration' },
            { text: 'Configuration Deep Dive', link: '/advanced/configuration-deep-dive' },
            { text: 'Plugin System', link: '/advanced/plugin-system' },
            { text: 'Disable Comments', link: '/advanced/disable-comments' },
            { text: 'Globbing & Ignores', link: '/advanced/globbing-and-ignores' },
            { text: 'CI/CD Integration', link: '/advanced/ci' },
          ],
        },
      ],
      '/rules/': [
        { text: 'Rules Overview', link: '/rules/' },
        {
          text: 'Categories',
          items: [
            { text: 'General', link: '/rules/general' },
            { text: 'Quality', link: '/rules/quality' },
            { text: 'Pickier', link: '/rules/pickier' },
            { text: 'Style', link: '/rules/style' },
            { text: 'TypeScript', link: '/rules/ts' },
            { text: 'Markdown', link: '/rules/markdown' },
            { text: 'RegExp', link: '/rules/regexp' },
            { text: 'Shell', link: '/rules/shell' },
            { text: 'stx', link: '/rules/stx' },
            { text: 'Publint', link: '/rules/publint' },
            { text: 'Spell', link: '/rules/spell' },
          ],
        },
      ],
    },

    toc: {
      enabled: true,
      position: 'sidebar',
      minDepth: 2,
      maxDepth: 4,
    },

    syntaxHighlightTheme: 'github-dark',

    features: {
      containers: true,
      githubAlerts: true,
      codeBlocks: {
        lineNumbers: true,
        lineHighlighting: true,
      },
      emoji: true,
    },
  },

  sitemap: {
    enabled: true,
    baseUrl: 'https://pickier.dev',
  },

  robots: {
    enabled: true,
  },
} satisfies BunPressOptions as BunPressOptions
