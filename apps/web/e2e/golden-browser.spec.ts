import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { parsePaletteCsv } from '@ymzz/bead-engine-adapter'
import { runPipeline } from '../src/engine/pipeline.ts'

// BY-006：瀏覽器解碼（Worker 同款 createImageBitmap＋OffscreenCanvas）對 Pillow 解碼的差異。
// 解碼之後的縮放與配色已在 Node 證明與 Python 逐位元組一致，所以這裡只量「解碼」帶來的差異，
// 再把瀏覽器解碼的像素跑一次同一條管線，和 Python 的圖紙格子比對。
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const GOLDEN = ROOT + 'tests/golden/'
const brands = JSON.parse(readFileSync(ROOT + 'scripts/brands.json', 'utf8')) as { brands: Array<{ id: string; file: string }> }

interface Golden {
  fixture: string
  image: string
  brand: string
  maxColors: number
  background: string
  width: number
  height: number
  pixelsRgbaDeflateBase64: string
  cells: Array<string | null>
}

test.skip(({ viewport }) => (viewport?.width ?? 0) < 1000, '只在桌面專案跑一次')

test('browser decode vs Pillow decode → identical patterns', async ({ page }) => {
  await page.goto('/')
  const rows: string[] = []
  let allEqual = true
  for (const name of readdirSync(GOLDEN).filter((f) => f.endsWith('.golden.json')).sort()) {
    const g = JSON.parse(readFileSync(GOLDEN + name, 'utf8')) as Golden
    const png = readFileSync(GOLDEN + g.image).toString('base64')
    const decoded = await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(bitmap, 0, 0)
      const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
      let s = ''
      for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000))
      return { width: bitmap.width, height: bitmap.height, b64: btoa(s) }
    }, png)
    const browser = new Uint8Array(Buffer.from(decoded.b64, 'base64'))
    const pillow = new Uint8Array(inflateSync(Buffer.from(g.pixelsRgbaDeflateBase64, 'base64')))
    expect(browser.length).toBe(pillow.length)
    let diffPixels = 0
    let maxDiff = 0
    let translucent = 0
    let diffTransparent = 0
    let maxVisible = 0
    for (let i = 0; i < pillow.length; i += 4) {
      const a = pillow[i + 3]!
      if (a > 0 && a < 255) translucent++
      let d = 0
      for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(pillow[i + k]! - browser[i + k]!))
      if (d) diffPixels++
      if (d && a === 0 && browser[i + 3] === 0) diffTransparent++
      else maxVisible = Math.max(maxVisible, d)
      maxDiff = Math.max(maxDiff, d)
    }
    const brand = brands.brands.find((b) => b.id === g.brand)!
    const palette = parsePaletteCsv(readFileSync(ROOT + 'scripts/data/' + brand.file, 'utf8'))
    const r = runPipeline({ width: decoded.width, height: decoded.height, data: browser }, { brandId: g.brand, width: g.width, height: g.height, maxColors: g.maxColors, background: g.background }, palette)
    let cellDiff = 0
    r.cells.forEach((c, i) => c !== g.cells[i] && cellDiff++)
    if (cellDiff) allEqual = false
    const total = pillow.length / 4
    rows.push(`| ${g.fixture} | ${decoded.width}×${decoded.height} → ${g.width}×${g.height} | ${translucent} | ${diffPixels} / ${total} | ${diffTransparent} | ${maxVisible} | ${cellDiff} / ${g.cells.length} |`)
  }
  const ua = await page.evaluate(() => navigator.userAgent)
  const report = `# BY-006：瀏覽器解碼 vs Pillow 解碼 golden 比對

由 \`apps/web/e2e/golden-browser.spec.ts\` 產生（\`BROWSER_DIFF_REPORT=docs/golden/BY-006-browser-diff.md pnpm run web:e2e -- golden-browser\`）。

- 瀏覽器：${ua.replace(/HeadlessChrome/, 'Headless Chromium')}
- 解碼方式：與 Worker 相同，\`createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })\` → \`OffscreenCanvas\` → \`getImageData\`。
- 基準：Python／Pillow 13.0.0 解碼的 RGBA（golden JSON 的 \`pixelsRgbaDeflateBase64\`）。
- 解碼後的 LANCZOS 縮放與 CIEDE2000 配色已在 Node 證明與 Python 逐位元組一致（\`docs/golden/BY-005-golden-diff.md\`），所以這裡的差異只來自解碼。

| fixture | 原圖 → 網格 | 半透明像素 | 解碼不同的像素 | 其中全透明（alpha=0） | 可見像素最大通道差 | 圖紙不同的格 |
|---|---|---:|---:|---:|---:|---:|
${rows.join('\n')}

## 結論

${allEqual ? '全部 fixture 的圖紙格子與 Python 完全一致。' : '有 fixture 的圖紙格子與 Python 不同，見上表。'}

已知差異來源：

0. **全透明像素的 RGB**：alpha=0 時瀏覽器把 RGB 清成 0，Pillow 保留檔案裡的原值。這些格子兩邊都判為空格（Pillow 縮放時也先預乘，alpha=0 的 RGB 不參與），所以不影響圖紙。上表「其中全透明」一欄就是這類差異。
1. **半透明像素**：Canvas 2D 內部以預乘 alpha 儲存，\`getImageData\` 取回時要除回去，alpha 很低的像素 RGB 會有捨入誤差。Pillow 直接給原始值。差異只在 alpha 介於 1–254 的像素；縮放時 Pillow 也是先預乘再算，所以多數情況不影響最後的豆色。
2. **色彩描述檔（ICC／gAMA）**：已設 \`colorSpaceConversion: 'none'\`，但不同瀏覽器對 PNG gAMA／JPEG ICC 的處理不完全一致。Pillow 預設也不做色彩轉換。
3. **JPEG 解碼器**：瀏覽器（libjpeg-turbo／Skia）和 Pillow（libjpeg）的 IDCT 與色度升採樣不同，同一張 JPEG 每像素可能差 1–2。fixture 目前只有 PNG；JPEG 只保證「相近」，不保證格子完全一致。
4. **EXIF 方向**：兩邊都依 EXIF 轉正（\`imageOrientation: 'from-image'\` 對應 \`ImageOps.exif_transpose\`）。
`
  if (process.env.BROWSER_DIFF_REPORT) writeFileSync(ROOT + process.env.BROWSER_DIFF_REPORT, report)
  console.log(rows.join('\n'))
  // PNG fixture 必須產生完全相同的圖紙
  expect(allEqual).toBe(true)
})
