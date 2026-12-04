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
export const COPYRIGHT_URL = `${REPO}/blob/main/docs/COPYRIGHT-AND-UGC.md`
