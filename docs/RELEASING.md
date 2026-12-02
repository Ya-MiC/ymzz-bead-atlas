# 發佈流程（npm `@ymzz/bead-atlas`）

**原則：任何人（包括自動化）都不能在沒有你本人批准的情況下公開發佈。** 工作流預設只「暫存」，你在 npmjs.com 用安全金鑰按 Approve 才會公開。

## 一次性設定（你本人在網站上做）

1. npmjs.com → 套件 `@ymzz/bead-atlas` → **Settings → Trusted publishing → GitHub Actions**，填：
   - Organization or user：`Ya-MiC`
   - Repository：`ymzz-bead-atlas`
   - Workflow filename：`release.yml`（只填檔名）
   - Environment name：`npm-release`
   - Allowed actions：**只勾 `npm stage publish`**（不勾直接 `npm publish`）
2. 新建的設定要在 **2 天內**完成第一次成功發佈，否則過期，要刪掉重建。
3. **Settings → Publishing access** → 選 **Require two-factor authentication and disallow tokens**（設好後舊的 token 不能發佈；你的安全金鑰 2FA 不受影響）。
4. GitHub → 倉庫 **Settings → Environments → New environment**，名稱 `npm-release`，勾 **Required reviewers** 並選自己。
5. **Settings → Pages → Source：GitHub Actions**，然後到 Actions 手動執行一次 `pages-preview`，官網（含下載頁 `download.html`）才會上線。
6. （選用，0.2.0 起）CLA：需要時由你本人安裝 CLA assistant（https://github.com/cla-assistant/cla-assistant）並把 `CLA.md` 存成 Gist 連到本倉庫；在那之前外部 PR 只靠 `CONTRIBUTING.md` 要求留言同意，CLA 未同意不合併。

## 每次發佈

1. 在功能分支改 `package.json` 版本與 `CHANGELOG.md`，開 PR，CI 全綠，你批准後合併到 `main`。
2. 在 `main` 打標籤：`git tag v0.1.2 && git push origin v0.1.2`（標籤必須等於 `package.json` 的版本，工作流會檢查）。
3. `release.yml` 依序做：全部測試（含 Playwright）→ `pack:check`（白名單、大小預算）→ 等 `npm-release` 環境的核准 → `npm stage publish`（OIDC，沒有任何 token）。
4. 到 npmjs.com 帳號 **Staged Packages** 分頁檢查內容與 SHASUM，按 **Approve**，用安全金鑰確認。這一步才會公開，並自動附上 provenance 證明（公開倉庫＋公開套件＋trusted publishing）。
5. 同時 `package-windows.yml` 在 windows-latest 建 Windows 安裝程式與可攜版，並做「靜默安裝 → 首次啟動 → 插件註冊 → 解除安裝」冒煙測試；全部通過後建立 GitHub Release **草稿**，附：npm tarball、`install.sh`、`install.ps1`、`BeadAtlas-Setup-win-x64.exe`、`BeadAtlas-portable-win-x64.zip`、`SHA256SUMS`。你檢查後按 **Publish release**；官網的下載按鈕用 `releases/latest/download/<固定檔名>`，發佈後才會生效。

不發佈也能先試建：Actions → `package-windows` → Run workflow（只產生 artifact）；`installers` 工作流在改到 `scripts/install/**` 的 PR 上自動跑（Linux、macOS、Windows PowerShell 5.1 與 7）。

要求：npm CLI ≥ 11.15.0（stage）／≥ 11.5.1（trusted publishing），Node ≥ 22.14。工作流裡 `npm install -g npm@latest` 已處理。

## 手動發佈（舊流程，仍可用）

`npm publish <tgz> --access public --auth-type=web`，Windows Hello／安全金鑰確認。注意 `package.json` 刻意**沒有**設 `publishConfig.provenance`，否則在本機發佈會失敗（provenance 只在支援的 CI 產生）。

## 套件體檢

`pnpm run build && pnpm run pack:check`：只能包含白名單內的檔案，壓縮後 ≤ 160 KB、解壓後 ≤ 600 KB、≤ 45 個檔案（0.1.1 實測 96 KB／324 KB／31 個）。

## 來源

- https://docs.npmjs.com/trusted-publishers
- https://docs.npmjs.com/staged-publishing/
- https://docs.npmjs.com/cli/v12/commands/npm-stage/

## 還沒做、需要你決定的

- 套件現在只含 DSH 插件與 Python 引擎；**網頁版不在 npm 包裡**（`apps/web` 是 private）。網頁版要給使用者用，走 GitHub Pages（`pages-preview` 工作流，手動觸發）或另外決定發佈方式。
- `npm view @ymzz/bead-atlas versions` 目前是 `0.0.0-stage`、`0.1.0`。依 npm 文件，`0.0.0-stage` 是用暫存機制建立新套件時產生的公開佔位版本，不影響使用。0.1.1 的 tgz 已建好但尚未公開。
