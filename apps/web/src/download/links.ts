/** 下載頁用到的網址與命令（只放常數；文案在 i18n/download.ts）。 */
export const REPO = 'https://github.com/Ya-MiC/ymzz-bead-atlas'
/** GitHub 的「最新正式 Release」固定網址；檔名在 release.yml / package-windows.yml 固定，不帶版本號。 */
export const RELEASE_DL = `${REPO}/releases/latest/download/`
export const ASSETS = {
  setup: `${RELEASE_DL}BeadAtlas-Setup-win-x64.exe`,
  zip: `${RELEASE_DL}BeadAtlas-portable-win-x64.zip`,
  sums: `${RELEASE_DL}SHA256SUMS`,
}
const RAW = 'https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/'
export const DSH_VERSION = '0.2.2-rc.5'
export const PNPM_VERSION = '11.28.5'
export const CMD = {
  win: `irm ${RAW}install.ps1 | iex`,
  winUninstall: `& ([scriptblock]::Create((irm ${RAW}install.ps1))) -Uninstall`,
  unix: `curl -fsSL ${RAW}install.sh | sh`,
  unixUninstall: `curl -fsSL ${RAW}install.sh | sh -s -- --uninstall`,
  npm: `npx -y -p pnpm@${PNPM_VERSION} -p @deepseek-ai/dsh@${DSH_VERSION} dsh plugin --profile web add @ymzz/bead-atlas`,
  pnpm: `pnpm dlx @deepseek-ai/dsh@${DSH_VERSION} plugin --profile web add @ymzz/bead-atlas`,
  start: `npx -y -p pnpm@${PNPM_VERSION} -p @deepseek-ai/dsh@${DSH_VERSION} dsh web`,
}
export const LICENSE_URL = `${REPO}/blob/main/LICENSE`
export const COMMERCIAL_URL = `${REPO}/blob/main/COMMERCIAL-LICENSE.md`

/** 打包版一行安裝的腳本原始位置（網站不是 http(s) 來源時才用；正式用法是網站自己的 /install.ps1）。 */
const RAW_APP = `${RAW}install-app.ps1`
/**
 * 網站自己的 /install.ps1：Cloudflare Pages 預覽或 GitHub Pages 建置時，從 scripts/install/install-app.ps1 複製過去
 * （見 vite.config.ts）。它先下載 Release 的 SHA256SUMS，比對 exe／zip 的 SHA-256，不符就刪檔停止。
 */
export function siteInstallUrl(file: string, href?: string): string {
  const here = href ?? (typeof window !== 'undefined' ? window.location.href : '')
  try {
    const u = new URL(file, here)
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString()
  } catch {
    // 沒有可用的網址：退回 GitHub 原始檔
  }
  return file === 'install.ps1' ? RAW_APP : `${RAW}${file}`
}
export function appCmd(href?: string) {
  const ps = siteInstallUrl('install.ps1', href)
  const sums = siteInstallUrl('install-scripts.sha256', href)
  return {
    win: `irm ${ps} | iex`,
    setup: `& ([scriptblock]::Create((irm ${ps}))) -Kind setup`,
    uninstall: `& ([scriptblock]::Create((irm ${ps}))) -Uninstall`,
    verify: [
      `irm ${ps} -OutFile bead-install.ps1`,
      `(Get-FileHash bead-install.ps1 -Algorithm SHA256).Hash.ToLower()`,
      `irm ${sums}`,
      `powershell -NoProfile -ExecutionPolicy Bypass -File .\\bead-install.ps1`,
    ].join('\n'),
  }
}
