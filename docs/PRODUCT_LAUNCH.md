# 上線網頁版：本人要點的地方

這個分支**沒有**部署任何東西，也沒有改 repo 設定。以下每一步都要你自己在 GitHub 或 Cloudflare 上點。

## 方案 A：GitHub Pages（repo 裡已有手動工作流 `pages-preview.yml`）

1. 先合併這個 PR（或在 Actions 裡對 `feat/product-ready` 分支手動執行也可以，但 `github-pages` 環境預設只允許預設分支部署）。
2. **Settings → Pages → Build and deployment → Source：選「GitHub Actions」。**
3. **Actions → pages-preview → Run workflow**（選 `main`）。
4. 跑完後網址是 <https://ya-mic.github.io/ymzz-bead-atlas/>。README 頂部的「線上試用」和 `index.html` 裡的分享卡片（`og:image`、`og:url`）都已經指向這個網址，所以不用再改。
5. 用手機打開一次，點「試試範例」→「生成圖紙」→「列印圖紙（PDF）」確認可用。

已在本機驗證：`GITHUB_PAGES=true pnpm run web:build` 的產物放在 `/ymzz-bead-atlas/` 子路徑下，首頁、範例圖、生成圖紙、`og.png` 都能正常載入，沒有 404、沒有頁面錯誤。

## 方案 B：Cloudflare Pages（未在 Cloudflare 上實測）

在 Cloudflare 後台 **Workers & Pages → Create → Pages → Connect to Git** 選這個 repo，設定：

| 欄位 | 值 |
|---|---|
| Production branch | `main` |
| Build command | `pnpm install --frozen-lockfile && pnpm run web:build` |
| Build output directory | `apps/web/dist` |
| 環境變數 | `NODE_VERSION=24`（不要設 `GITHUB_PAGES`，根目錄部署用相對路徑 `./`） |

repo 的 `packageManager` 是 `pnpm@11.28.5`；如果 Cloudflare 的建置映像帶的 pnpm 版本不同而失敗，在 Build command 前面加 `corepack enable && `。走 Cloudflare 的話，`index.html` 的 `og:url`／`og:image` 要改成你的 `*.pages.dev` 或自訂網域。

## 上線前還要你決定的

- **聯絡方式**：「定製服務」區塊目前只連到 GitHub 新增 issue（標題「定制图纸」）。要換成微信、小紅書或電子郵件，改 `apps/web/src/app/ServiceSection.tsx` 的 `CONTACT_URL` 和三種語言的 `service.contact*` 文案。
- **參考價**：¥19／¥79–99／¥49 取自你 11-30 的定價表（`陶朱_商業/0.1.1/1130_精修定價_材料包_渠道.md`），頁面寫的是「參考價，以溝通確認為準」，網站本身不收款。
- 沒有放任何付款碼、評價或成交數字。
