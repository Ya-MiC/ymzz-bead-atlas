/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base：GitHub Pages 子路徑部署時設 GITHUB_PAGES=true；自訂域名根目錄用 '/'。
// 部署本身屬 BY-018，0.1.1 不部署。
export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_PAGES === 'true' ? '/ymzz-bead-atlas/' : './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { outDir: 'dist', sourcemap: false, target: 'es2022', assetsInlineLimit: 4096 },
  worker: { format: 'es' },
  test: { environment: 'jsdom', include: ['src/**/*.test.tsx', 'src/**/*.test.ts'] },
})
