import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: { __VERCEL_BUILD__: false },
  test: { exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**', '**/.git/**'] },
})
