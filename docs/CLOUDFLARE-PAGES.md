# Cloudflare Pages 預覽與一行安裝（`/install.ps1`，強制 SHA-256）

狀態：**只有設定，尚未部署。** 本倉庫不會自己部署到 Cloudflare；建立專案、登入、部署都由本人操作。

## 兩個網站入口並存

| 入口 | 位址 | 怎麼部署 |
|---|---|---|
| GitHub Pages（既有） | `https://ya-mic.github.io/ymzz-bead-atlas/` | `.github/workflows/pages-preview.yml`，手動觸發 |
| Cloudflare Pages（新增） | `https://bead-atlas.pages.dev/`（專案名若被占用，以 Cloudflare 實際給的網域為準） | Cloudflare 連 Git 自動建置，或 `.github/workflows/cf-pages-preview.yml` 手動觸發 |

兩者用同一份建置產物 `apps/web/dist`。網頁版的運算全部在瀏覽器裡完成（圖片不上傳），所以 Pages 只放靜態檔，不需要後端，也沒有 VPS。

## 建置產物裡的安裝腳本

`apps/web/vite.config.ts` 在建置時把 `scripts/install/` 的腳本複製到網站根目錄（來源只有一份，不會分叉）：

| 網站路徑 | 來源 | 作用 |
|---|---|---|
| `/install.ps1` | `scripts/install/install-app.ps1` | 下載 GitHub Releases 的 `BeadAtlas-portable-win-x64.zip`（預設）或 `BeadAtlas-Setup-win-x64.exe`（`-Kind setup`），**先比對同一 Release 的 `SHA256SUMS`**，不符、缺行、重複行、或與 `BEAD_ATLAS_SHA256` 釘選不符時刪檔停止，什麼都不裝 |
| `/install-plugin.ps1` | `scripts/install/install.ps1` | 既有的 DSH 插件安裝（npm tarball SHA-512），不變 |
| `/install.sh` | `scripts/install/install.sh` | 既有的 macOS／Linux 插件安裝，不變 |
| `/install-scripts.sha256` | 建置時計算 | 上面三個檔案的 SHA-256 |

`apps/web/public/_headers` 讓這些腳本以 `text/plain` 回應、不快取。

### 用法

```powershell
# 免安裝版（預設，裝到 %LOCALAPPDATA%\Programs\BeadAtlas-portable，不需要管理員）
irm https://bead-atlas.pages.dev/install.ps1 | iex
# 安裝程式版（目前使用者、靜默安裝；安裝程式本身是 PrivilegesRequired=lowest）
& ([scriptblock]::Create((irm https://bead-atlas.pages.dev/install.ps1))) -Kind setup
# 只下載並核對，不安裝
& ([scriptblock]::Create((irm https://bead-atlas.pages.dev/install.ps1))) -DownloadOnly
# 解除安裝
& ([scriptblock]::Create((irm https://bead-atlas.pages.dev/install.ps1))) -Uninstall
```

`irm | iex` 無法在執行前驗證腳本本身。想先驗腳本：

```powershell
irm https://bead-atlas.pages.dev/install.ps1 -OutFile bead-install.ps1
(Get-FileHash bead-install.ps1 -Algorithm SHA256).Hash.ToLower()
irm https://bead-atlas.pages.dev/install-scripts.sha256      # 對照 install.ps1 那一行
powershell -NoProfile -ExecutionPolicy Bypass -File .\bead-install.ps1
```

之後的 Release 也會把 `install-app.ps1` 列進 `SHA256SUMS`（`release.yml`）。

下載頁（`download.html`）的「方式 1」仍然直接連 `releases/latest/download/` 的 exe、zip 與 `SHA256SUMS`，另外顯示指向**本站** `/install.ps1` 的一行命令（依目前網址自動產生，在 Cloudflare Pages 或 GitHub Pages 都對）。

## 本人要做的事（部署時）

1. 用自己的帳號登入 Cloudflare 控制台（我們不代登、不代填金鑰）。
2. 二選一：
   - **連 Git（建議）**：Workers & Pages → Create → Pages → Connect to Git → 選 `Ya-MiC/ymzz-bead-atlas`。專案名 `bead-atlas`；Production branch `main`；Build command `pnpm install --frozen-lockfile && pnpm run web:build`；Build output directory `apps/web/dist`；Root directory 留空；環境變數 `NODE_VERSION=24`。
   - **手動工作流**：先建立名為 `bead-atlas` 的 Pages 專案（Direct Upload），建立只含 *Account → Cloudflare Pages → Edit* 權限的 API Token，把 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 加到 GitHub repo 的 Actions secrets，然後在 Actions 手動跑 `cf-pages-preview`。
3. 部署完成後把實際網域告訴我（例如 `bead-atlas.pages.dev`），我再把文件裡的範例網域換成正式網址。自訂網域不在本次範圍，若產生費用先停。
4. GitHub Pages 要不要停用，由本人決定；預設兩個都留著。

## 測試

- `scripts/install/test-install-app-ps1.ps1`：用本機假 Release 測正確安裝、`-DownloadOnly`、解除安裝，以及 **SHA-256 不符／檔案被竄改／缺行／重複行／錯誤釘選／非 loopback 的 http** 一律拒絕且不留下檔案。`installers.yml` 在 Linux pwsh、Windows `pwsh` 與 Windows PowerShell 5.1 上跑。
- PSScriptAnalyzer：既有規則 + `PSScriptAnalyzerSettings.ps51.psd1`（`PSUseCompatibleSyntax`，目標 5.1 與 7.0）。
- `apps/web/src/test/downloadLinks.test.ts`：exe／zip 仍連 Releases，一行命令指向本站 `/install.ps1`。
