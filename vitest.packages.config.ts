import { defineConfig } from 'vitest/config'

// workspace 套件（packages/*）的單元測試；DSH 插件測試仍用 dsh-plugin/vitest.config.ts。
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    environment: 'node',
  },
})
