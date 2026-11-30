// 產生 docs/golden/BY-005-golden-diff.md。用法：node packages/engine-adapter/scripts/golden-report.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { diffGolden, listGoldens } from '../src/golden.ts'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const rows: string[] = []
let allOk = true
for (const golden of listGoldens(root)) {
  const t0 = performance.now()
  const d = await diffGolden(root, golden)
  const ms = Math.round(performance.now() - t0)
  const ok = d.cellMismatches === 0 && d.materialsEqual && d.metricsEqual
  allOk &&= ok
  rows.push(
    `| ${d.fixture} | ${d.brand} | ${d.size} | ${golden.maxColors || '不限'} | ${d.cells} | ${d.cellMismatches} | ${d.maxDeltaDiff.toExponential(1)} | ${golden.metrics.totalBeads} / ${d.ts.metrics.totalBeads} | ${golden.metrics.emptyCells} / ${d.ts.metrics.emptyCells} | ${golden.metrics.usedColors} / ${d.ts.metrics.usedColors} | ${golden.metrics.meanDeltaE00} / ${d.ts.metrics.meanDeltaE00?.toFixed(4)} | ${d.materialsEqual ? '一致' : '不一致'} | ${ms} | ${ok ? '通過' : '**差異**'} |`,
  )
}
const md = `# BY-005 Golden 比對：Python convert.py vs TypeScript 移植

產生方式：\`python scripts/golden/make_golden.py\`（Python 結果）→ \`node packages/engine-adapter/scripts/golden-report.ts\`（本報告）。
測試：\`pnpm run test:packages\` 會逐格斷言同樣的結果。

範圍：透明處理、候選色篩選（maxColors）、CIEDE2000 最近色、材料統計與 ΔE 指標。\`resize-*\` fixture 另外比對 LANCZOS 縮放（Pillow 13.0.0 移植，含 RGBA 預乘、先水平或先垂直兩種路徑和放大）：縮放後 RGBA 逐位元組一致（\`pnpm run test:packages\`）。瀏覽器解碼（createImageBitmap＋Canvas）與 Pillow 的差異見 \`docs/golden/BY-006-browser-diff.md\`。
fixture 圖片全部由腳本自繪，沒有外部素材授權問題。\`@bead-grid/core\` **沒有**參與比對：它不在 npm registry（2026-11-30 查詢 404），見下方說明。

| fixture | 品牌 | 尺寸 | 色數上限 | 格數 | 色號不一致格 | 逐格 ΔE 最大差 | 用豆 Py/TS | 空格 Py/TS | 用色 Py/TS | 平均 ΔE Py/TS | 材料表 | TS 耗時 ms | 結果 |
|---|---|---|---|---:|---:|---:|---|---|---|---|---|---:|---|
${rows.join('\n')}

總結：${allOk ? '全部 fixture 逐格一致。' : '有差異，見上表。'}（ΔE 差來自 Python 輸出四捨五入到 4 位小數。）

## 上游 @bead-grid/core
- 倉庫 zwhy149/bead-grid-studio：Apache-2.0（GitHub API 2026-11-30），有 NOTICE（含 maxcleme/beadcolors MIT）和 TRADEMARKS.md（名稱與圖標不授權；fork 要用不同名稱）。
- \`packages/core/package.json\` 宣告 \`@bead-grid/core@1.5.0\`，但 npm registry 查不到（E404），所以規格 §27.2 的 \`"@bead-grid/core": "1.5.0"\` 現在無法安裝。
- 0.1.1 決定：不依賴、不複製上游程式碼；Web 先用自有 TS 移植（與 Python 逐格一致）。之後若要比對或採用上游，需經授權審核（見團隊 brief：執中_法律、Researchy）。
`
mkdirSync(root + 'docs/golden', { recursive: true })
writeFileSync(root + 'docs/golden/BY-005-golden-diff.md', md)
console.log(allOk ? 'ALL OK' : 'DIFFS FOUND')
