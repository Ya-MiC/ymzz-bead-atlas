# BY-006：瀏覽器解碼 vs Pillow 解碼 golden 比對

由 `apps/web/e2e/golden-browser.spec.ts` 產生（`BROWSER_DIFF_REPORT=docs/golden/BY-006-browser-diff.md pnpm run web:e2e -- golden-browser`）。

- 瀏覽器：Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Headless Chromium/159.0.8154.6 Safari/537.36
- 解碼方式：與 Worker 相同，`createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })` → `OffscreenCanvas` → `getImageData`。
- 基準：Python／Pillow 13.0.0 解碼的 RGBA（golden JSON 的 `pixelsRgbaDeflateBase64`）。
- 解碼後的 LANCZOS 縮放與 CIEDE2000 配色已在 Node 證明與 Python 逐位元組一致（`docs/golden/BY-005-golden-diff.md`），所以這裡的差異只來自解碼。

| fixture | 原圖 → 網格 | 半透明像素 | 解碼不同的像素 | 其中全透明（alpha=0） | 可見像素最大通道差 | 圖紙不同的格 |
|---|---|---:|---:|---:|---:|---:|
| dense-200 | 200×200 → 200×200 | 0 | 11042 / 40000 | 11042 | 0 | 0 / 40000 |
| extreme-aspect | 60×4 → 60×4 | 0 | 0 / 240 | 0 | 0 | 0 / 240 |
| flat-text | 36×20 → 36×20 | 0 | 0 / 720 | 0 | 0 | 0 / 720 |
| gradient | 32×32 → 32×32 | 0 | 0 / 1024 | 0 | 0 | 0 / 1024 |
| line-art | 24×24 → 24×24 | 0 | 0 / 576 | 0 | 0 | 0 / 576 |
| logo | 24×24 → 24×24 | 0 | 0 / 576 | 0 | 0 | 0 / 576 |
| noise-photo | 40×40 → 40×40 | 0 | 0 / 1600 | 0 | 0 | 0 / 1600 |
| portrait-transparent | 28×32 → 28×32 | 0 | 0 / 896 | 0 | 0 | 0 / 896 |
| resize-dense-200-to-64 | 200×200 → 64×64 | 0 | 11042 / 40000 | 11042 | 0 | 0 / 4096 |
| resize-photo-48 | 220×160 → 48×35 | 5013 | 3672 / 35200 | 0 | 1 | 0 / 1680 |
| resize-photo-up-300 | 24×24 → 100×100 | 0 | 0 / 576 | 0 | 0 | 0 / 10000 |
| resize-tall-12x60 | 60×300 → 12×60 | 0 | 7230 / 18000 | 7230 | 0 | 0 / 720 |
| resize-tall-vfirst-20x20 | 60×300 → 20×20 | 0 | 7230 / 18000 | 7230 | 0 | 0 / 400 |
| transparent-edges | 20×16 → 20×16 | 320 | 192 / 320 | 0 | 9 | 0 / 320 |

## 結論

全部 fixture 的圖紙格子與 Python 完全一致。

已知差異來源：

0. **全透明像素的 RGB**：alpha=0 時瀏覽器把 RGB 清成 0，Pillow 保留檔案裡的原值。這些格子兩邊都判為空格（Pillow 縮放時也先預乘，alpha=0 的 RGB 不參與），所以不影響圖紙。上表「其中全透明」一欄就是這類差異。
1. **半透明像素**：Canvas 2D 內部以預乘 alpha 儲存，`getImageData` 取回時要除回去，alpha 很低的像素 RGB 會有捨入誤差。Pillow 直接給原始值。差異只在 alpha 介於 1–254 的像素；縮放時 Pillow 也是先預乘再算，所以多數情況不影響最後的豆色。
2. **色彩描述檔（ICC／gAMA）**：已設 `colorSpaceConversion: 'none'`，但不同瀏覽器對 PNG gAMA／JPEG ICC 的處理不完全一致。Pillow 預設也不做色彩轉換。
3. **JPEG 解碼器**：瀏覽器（libjpeg-turbo／Skia）和 Pillow（libjpeg）的 IDCT 與色度升採樣不同，同一張 JPEG 每像素可能差 1–2。fixture 目前只有 PNG；JPEG 只保證「相近」，不保證格子完全一致。
4. **EXIF 方向**：兩邊都依 EXIF 轉正（`imageOrientation: 'from-image'` 對應 `ImageOps.exif_transpose`）。
