// Tests run in plain Node (no Electron window). `electron` is replaced by a small stub so the
// main-process code that only needs paths or settings can be loaded.
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'shared'),
      '@': resolve(__dirname, 'src'),
      electron: resolve(__dirname, 'tests/stubs/electron.ts')
    }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // One database file per test file; keep files apart.
    pool: 'forks',
    testTimeout: 20_000
  }
})
