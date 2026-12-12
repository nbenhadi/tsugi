import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vitest/config'

const TEXT_FILE = /\.(css|html|svg|client\.js)$/

const textFiles: Plugin = {
  name: 'text-files',
  enforce: 'pre',
  load(id) {
    if (!TEXT_FILE.test(id)) return undefined
    return `export default ${JSON.stringify(readFileSync(id, 'utf8'))}`
  },
}

export default defineConfig({
  plugins: [textFiles],
  define: { __VERSION__: JSON.stringify('0.0.0-test'), __REVISION__: JSON.stringify('abc1234') },
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.d.ts', 'src/**/test-*.ts', 'src/bin.ts'],
      reporter: ['text', 'html'],
    },
  },
})
