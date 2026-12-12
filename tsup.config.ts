import { readFileSync } from 'node:fs'
import { defineConfig } from 'tsup'

const pkg: { version: string } = JSON.parse(readFileSync('package.json', 'utf8'))
const revision = (process.env.TSUGI_REVISION ?? '').slice(0, 7)

export default defineConfig({
  entry: ['src/bin.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  splitting: false,
  noExternal: [/./],
  define: { __VERSION__: JSON.stringify(pkg.version), __REVISION__: JSON.stringify(revision) },
  loader: { '.css': 'text', '.html': 'text', '.client.js': 'text', '.svg': 'text' },
})
