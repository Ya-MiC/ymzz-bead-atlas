import { drawAll, type Ctx2D, type Theme } from '../../editor/render.ts'
import type { PaletteEntry } from '../editor/EditorView.tsx'

/** 匯出內容的來源：與畫面上的編輯器、材料表同一份資料。 */
export interface PatternSnapshot {
  title: string
  brand: { id: string; name: string; beadDiameterMm: number }
  paletteId: string
  width: number
  height: number
  cells: ReadonlyArray<string | null>
  /** 依畫面材料表的順序（數量多到少，同數量按色號） */
  materials: Array<{ code: string; count: number }>
  palette: ReadonlyMap<string, PaletteEntry>
}

export function materialsOf(cells: ReadonlyArray<string | null>): Array<{ code: string; count: number }> {
  const m = new Map<string, number>()
  for (const c of cells) if (c != null) m.set(c, (m.get(c) ?? 0) + 1)
  return [...m].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
}

/** 試算表公式注入防護：= + - @ Tab CR 開頭的欄位前加 '。 */
function csvField(v: string | number): string {
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 材料表 CSV（UTF-8 BOM，Excel 直接開不亂碼）。欄位：品牌、色號、名稱、參考色、數量。 */
export function buildCsv(p: PatternSnapshot): string {
  const rows: Array<Array<string | number>> = [['brand', 'code', 'name', 'reference_hex', 'count']]
  for (const m of p.materials) {
    const e = p.palette.get(m.code)
    rows.push([p.brand.name, m.code, e?.name ?? '', e?.hex ?? '', m.count])
  }
  return '\ufeff' + rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n'
}

export const PATTERN_JSON_FORMAT = 'beads-yours.pattern'

export interface PatternJson {
  format: typeof PATTERN_JSON_FORMAT
  formatVersion: 1
  title: string
  brand: { id: string; name: string; beadDiameterMm: number }
  paletteId: string
  grid: { width: number; height: number }
  totalBeads: number
  materials: Array<{ code: string; name: string; referenceHex: string; count: number }>
  /** 列優先；null＝空格（不放豆） */
  cells: Array<string | null>
}

export function buildJson(p: PatternSnapshot): PatternJson {
  return {
    format: PATTERN_JSON_FORMAT,
    formatVersion: 1,
    title: p.title,
    brand: p.brand,
    paletteId: p.paletteId,
    grid: { width: p.width, height: p.height },
    totalBeads: p.materials.reduce((s, m) => s + m.count, 0),
    materials: p.materials.map((m) => ({ code: m.code, name: p.palette.get(m.code)?.name ?? '', referenceHex: p.palette.get(m.code)?.hex ?? '', count: m.count })),
    cells: p.cells.slice(),
  }
}

/** PNG 版面（e2e 也用這組常數取樣驗證）。 */
export const PNG_LAYOUT = {
  cell: 20,
  margin: 32,
  /** 座標尺寸 */
  ruler: 24,
  legendRow: 28,
  legendCols: 4,
  legendColWidth: 200,
  titleHeight: 40,
}

/** 大圖（> 400 格）縮小每格像素，避免超過瀏覽器畫布上限（單邊 ≤ 8000 px）。 */
export function pngCellFor(width: number, height: number): number {
  return Math.max(1, Math.min(PNG_LAYOUT.cell, Math.floor(8000 / Math.max(width, height, 1))))
}

export function pngOrigin(): { x: number; y: number } {
  const L = PNG_LAYOUT
  return { x: L.margin + L.ruler, y: L.margin + L.titleHeight + L.ruler }
}

export interface PngTheme extends Theme {
  text: string
  muted: string
  background: string
  gridLine: string
  font: string
}

/** 在 canvas 上畫完整圖紙：標題、座標尺、豆（與畫面同一個繪製函式）、每 10 格粗線、材料表。 */
export function drawPatternPng(ctx: CanvasRenderingContext2D, p: PatternSnapshot, theme: PngTheme): { width: number; height: number } {
  const L = { ...PNG_LAYOUT, cell: pngCellFor(p.width, p.height) }
  const o = pngOrigin()
  const gridW = p.width * L.cell
  const gridH = p.height * L.cell
  const cols = Math.max(1, Math.min(L.legendCols, Math.floor((gridW + L.ruler) / L.legendColWidth) || 1))
  const legendRows = Math.ceil(p.materials.length / cols)
  const width = Math.max(o.x + gridW + L.margin, L.margin * 2 + cols * L.legendColWidth)
  const height = o.y + gridH + L.margin + legendRows * L.legendRow + L.margin
  ctx.canvas.width = width
  ctx.canvas.height = height
  ctx.fillStyle = theme.background
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = theme.text
  ctx.textBaseline = 'middle'
  ctx.font = `600 20px ${theme.font}`
  ctx.fillText(p.title, L.margin, L.margin + L.titleHeight / 2 - 4)
  ctx.font = `13px ${theme.font}`
  ctx.fillStyle = theme.muted
  const total = p.materials.reduce((s, m) => s + m.count, 0)
  const meta = `${p.brand.name} · ${p.width}×${p.height} 格 · ${total} 颗 · ${p.materials.length} 色`
  ctx.textAlign = 'right'
  ctx.fillText(meta, width - L.margin, L.margin + L.titleHeight / 2 - 4)
  ctx.textAlign = 'left'

  // 座標尺：每 5 格標一次
  ctx.font = `12px ${theme.font}`
  ctx.textAlign = 'center'
  const labelStep = L.cell >= 12 ? 5 : Math.ceil(48 / L.cell / 5) * 5
  for (let c = 0; c < p.width; c++) if ((c + 1) % labelStep === 0 || c === 0) ctx.fillText(String(c + 1), o.x + c * L.cell + L.cell / 2, o.y - L.ruler / 2)
  ctx.textAlign = 'right'
  for (let r = 0; r < p.height; r++) if ((r + 1) % labelStep === 0 || r === 0) ctx.fillText(String(r + 1), o.x - 6, o.y + r * L.cell + L.cell / 2)
  ctx.textAlign = 'left'

  ctx.save()
  ctx.translate(o.x, o.y)
  // 畫面上的 clearRect 會留下透明角；匯出時改成塗底色，列印才不會出現透明
  const paper: Ctx2D = {
    get fillStyle() { return ctx.fillStyle },
    set fillStyle(v) { ctx.fillStyle = v },
    get strokeStyle() { return ctx.strokeStyle },
    set strokeStyle(v) { ctx.strokeStyle = v },
    get lineWidth() { return ctx.lineWidth },
    set lineWidth(v) { ctx.lineWidth = v },
    clearRect: (x, y, w, h) => {
      const prev = ctx.fillStyle
      ctx.fillStyle = theme.background
      ctx.fillRect(x, y, w, h)
      ctx.fillStyle = prev
    },
    fillRect: (x, y, w, h) => ctx.fillRect(x, y, w, h),
    strokeRect: (x, y, w, h) => ctx.strokeRect(x, y, w, h),
    beginPath: () => ctx.beginPath(),
    arc: (x, y, r, a, b) => ctx.arc(x, y, r, a, b),
    fill: () => ctx.fill(),
  }
  drawAll(paper, p.cells, (code) => p.palette.get(code)?.hex ?? '#000000', { width: p.width, height: p.height, cell: L.cell }, theme)
  // 每 10 格一條線，方便數格
  ctx.strokeStyle = theme.gridLine
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let c = 10; c < p.width; c += 10) {
    ctx.moveTo(c * L.cell + 0.5, 0)
    ctx.lineTo(c * L.cell + 0.5, gridH)
  }
  for (let r = 10; r < p.height; r += 10) {
    ctx.moveTo(0, r * L.cell + 0.5)
    ctx.lineTo(gridW, r * L.cell + 0.5)
  }
  ctx.stroke()
  ctx.restore()

  // 材料表
  ctx.font = `13px ${theme.font}`
  const ly = o.y + gridH + L.margin
  p.materials.forEach((m, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = L.margin + col * L.legendColWidth
    const y = ly + row * L.legendRow + L.legendRow / 2
    ctx.fillStyle = p.palette.get(m.code)?.hex ?? '#000000'
    ctx.beginPath()
    ctx.arc(x + 8, y, 8, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = theme.text
    ctx.fillText(m.code, x + 24, y)
    ctx.textAlign = 'right'
    ctx.fillText(String(m.count), x + L.legendColWidth - 16, y)
    ctx.textAlign = 'left'
  })
  return { width, height }
}

/** 匯出用的淺色主題：列印用，固定淺色，不跟暗色模式。 */
export function printTheme(font: string): PngTheme {
  return {
    emptyA: '#f4f1ea',
    emptyB: '#ebe6dc',
    highlight: 'rgba(255,255,255,0.45)',
    hover: 'transparent',
    text: '#2b2724',
    muted: '#5e5750',
    background: '#ffffff',
    gridLine: 'rgba(43,39,36,0.35)',
    font,
  }
}

export async function renderPng(p: PatternSnapshot, font: string): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器无法建立画布')
  drawPatternPng(ctx, p, printTheme(font))
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 生成失败'))), 'image/png'))
}
