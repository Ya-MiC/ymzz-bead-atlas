# BY-005 Golden 比對：Python convert.py vs TypeScript 移植

產生方式：`python scripts/golden/make_golden.py`（Python 結果）→ `node packages/engine-adapter/scripts/golden-report.ts`（本報告）。
測試：`pnpm run test:packages` 會逐格斷言同樣的結果。

範圍：透明處理、候選色篩選（maxColors）、CIEDE2000 最近色、材料統計與 ΔE 指標。`resize-*` fixture 另外比對 LANCZOS 縮放（Pillow 13.0.0 移植，含 RGBA 預乘、先水平或先垂直兩種路徑和放大）：縮放後 RGBA 逐位元組一致（`pnpm run test:packages`）。瀏覽器解碼（createImageBitmap＋Canvas）與 Pillow 的差異見 `docs/golden/BY-006-browser-diff.md`。
fixture 圖片全部由腳本自繪，沒有外部素材授權問題。`@bead-grid/core` **沒有**參與比對：它不在 npm registry（2026-11-30 查詢 404），見下方說明。

| fixture | 品牌 | 尺寸 | 色數上限 | 格數 | 色號不一致格 | 逐格 ΔE 最大差 | 用豆 Py/TS | 空格 Py/TS | 用色 Py/TS | 平均 ΔE Py/TS | 材料表 | TS 耗時 ms | 結果 |
|---|---|---|---|---:|---:|---:|---|---|---|---|---|---:|---|
| dense-200 | artkal_s | 200×200 | 32 | 40000 | 0 | 4.9e-5 | 28333 / 28333 | 11667 / 11667 | 32 / 32 | 6.7905 / 6.7905 | 一致 | 46 | 通過 |
| extreme-aspect | perler_mini | 60×4 | 12 | 240 | 0 | 5.0e-5 | 240 / 240 | 0 / 0 | 10 / 10 | 11.922 / 11.9220 | 一致 | 4 | 通過 |
| flat-text | hama_mini | 36×20 | 32 | 720 | 0 | 4.9e-5 | 720 / 720 | 0 / 0 | 5 / 5 | 8.692 / 8.6920 | 一致 | 6 | 通過 |
| gradient | artkal_s | 32×32 | 不限 | 1024 | 0 | 5.0e-5 | 1024 / 1024 | 0 / 0 | 70 / 70 | 6.2233 / 6.2233 | 一致 | 98 | 通過 |
| line-art | mard | 24×24 | 4 | 576 | 0 | 7.9e-6 | 576 / 576 | 0 / 0 | 3 / 3 | 0.1267 / 0.1267 | 一致 | 3 | 通過 |
| logo | mard | 24×24 | 32 | 576 | 0 | 4.4e-5 | 576 / 576 | 0 / 0 | 4 / 4 | 1.3067 / 1.3067 | 一致 | 2 | 通過 |
| noise-photo | mard | 40×40 | 24 | 1600 | 0 | 5.0e-5 | 1600 / 1600 | 0 / 0 | 24 / 24 | 11.0611 / 11.0611 | 一致 | 226 | 通過 |
| portrait-transparent | perler | 28×32 | 16 | 896 | 0 | 4.7e-5 | 480 / 480 | 416 / 416 | 5 / 5 | 4.4811 / 4.4811 | 一致 | 1 | 通過 |
| resize-dense-200-to-64 | artkal_s | 200×200→64×64 | 32 | 4096 | 0 | 5.0e-5 | 2893 / 2893 | 1203 / 1203 | 32 / 32 | 6.7196 / 6.7196 | 一致 | 169 | 通過 |
| resize-photo-48 | mard | 220×160→48×35 | 24 | 1680 | 0 | 5.0e-5 | 1622 / 1622 | 58 / 58 | 24 / 24 | 11.0422 / 11.0422 | 一致 | 229 | 通過 |
| resize-photo-up-300 | perler | 24×24→100×100 | 8 | 10000 | 0 | 5.0e-5 | 10000 / 10000 | 0 / 0 | 8 / 8 | 5.8758 / 5.8758 | 一致 | 67 | 通過 |
| resize-tall-12x60 | hama | 60×300→12×60 | 12 | 720 | 0 | 5.0e-5 | 422 / 422 | 298 / 298 | 12 / 12 | 6.9907 / 6.9907 | 一致 | 18 | 通過 |
| resize-tall-vfirst-20x20 | hama | 60×300→20×20 | 12 | 400 | 0 | 5.0e-5 | 282 / 282 | 118 / 118 | 12 / 12 | 6.6676 / 6.6676 | 一致 | 13 | 通過 |
| transparent-edges | hama | 20×16 | 8 | 320 | 0 | 4.3e-5 | 160 / 160 | 160 / 160 | 2 / 2 | 5.3592 / 5.3592 | 一致 | 1 | 通過 |

總結：全部 fixture 逐格一致。（ΔE 差來自 Python 輸出四捨五入到 4 位小數。）

## 上游 @bead-grid/core
- 倉庫 zwhy149/bead-grid-studio：Apache-2.0（GitHub API 2026-11-30），有 NOTICE（含 maxcleme/beadcolors MIT）和 TRADEMARKS.md（名稱與圖標不授權；fork 要用不同名稱）。
- `packages/core/package.json` 宣告 `@bead-grid/core@1.5.0`，但 npm registry 查不到（E404），所以規格 §27.2 的 `"@bead-grid/core": "1.5.0"` 現在無法安裝。
- 0.1.1 決定：不依賴、不複製上游程式碼；Web 先用自有 TS 移植（與 Python 逐格一致）。之後若要比對或採用上游，需經授權審核（見團隊 brief：執中_法律、Researchy）。
