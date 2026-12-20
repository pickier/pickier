// eslint-disable-next-line node/prefer-global/process
process.stdout.write('Building...\n')

// pickier-disable-next-line ts/no-top-level-await
await Bun.build({
  entrypoints: ['src/extension.ts'],
  outdir: './dist',
  splitting: false,
  minify: true,
  external: ['vscode'],
  target: 'node',
  format: 'cjs',
  define: {
    'import.meta.require': 'require',
  },
})

// eslint-disable-next-line node/prefer-global/process
process.stdout.write('Built successfully!\n')

export {}
