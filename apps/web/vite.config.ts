/// <reference types="vitest/config" />
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 把一行安裝腳本放進網站產物根目錄（Cloudflare Pages 與 GitHub Pages 共用），來源只有 scripts/install/ 一份，不分叉：
 *   /install.ps1        ← scripts/install/install-app.ps1（下載 Releases 的 exe／zip，強制比對 SHA256SUMS）
 *   /install-plugin.ps1 ← scripts/install/install.ps1（DSH 插件，npm tarball SHA-512）
 *   /install.sh         ← scripts/install/install.sh
 *   /install-scripts.sha256 ← 上面三個檔案的 SHA-256（給「先下載、核對、再執行」的兩步用法）
 */
const INSTALL_SCRIPTS: ReadonlyArray<readonly [string, string]> = [
  ['install.ps1', 'install-app.ps1'],
  ['install-plugin.ps1', 'install.ps1'],
  ['install.sh', 'install.sh'],
]
function installScripts(): Plugin {
  const dir = new URL('../../scripts/install/', import.meta.url)
  return {
    name: 'bead-install-scripts',
    apply: 'build',
    generateBundle() {
      const sums: string[] = []
      for (const [out, src] of INSTALL_SCRIPTS) {
        const source = readFileSync(new URL(src, dir))
        this.emitFile({ type: 'asset', fileName: out, source })
        sums.push(`${createHash('sha256').update(source).digest('hex')}  ${out}`)
      }
      this.emitFile({ type: 'asset', fileName: 'install-scripts.sha256', source: sums.join('\n') + '\n' })
    },
  }
}

// base：GitHub Pages 子路徑部署時設 GITHUB_PAGES=true；自訂域名根目錄用 '/'。
// 部署本身屬 BY-018，0.1.1 不部署。
export default defineConfig({
  plugins: [react(), installScripts()],
  base: process.env.GITHUB_PAGES === 'true' ? '/ymzz-bead-atlas/' : './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    assetsInlineLimit: 4096,
    // 兩個頁面：首頁（網頁版）與下載／安裝頁
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        download: fileURLToPath(new URL('./download.html', import.meta.url)),
      },
    },
  },
  worker: { format: 'es' },
  test: { environment: 'jsdom', include: ['src/**/*.test.tsx', 'src/**/*.test.ts'] },
})
