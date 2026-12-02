/**
 * 把列印頁畫成圖片（瀏覽器 canvas），再交給 pdf.ts 包成 PDF。
 * A4 直式 150 dpi：1240×1754 像素。只用系統無襯線字型，不內嵌字型。
 */
import type { PatternSnapshot } from '../export/formats.ts'
import { buildPdf, type PdfImagePage } from './pdf.ts'
import { planSheets, textOn, tileMaterials, withSpare, type SheetPlan, type Tile } from './sheets.ts'

export const PAGE = { w: 1240, h: 1754, margin: 72 }

export type Fill = (key: string, vars?: Record<string, string | number>) => string

export interface PrintLabels {
  t: Fill
}

const INK = '#2b2724'
const MUTED = '#5e5750'
const LINE = 'rgba(43,39,36,0.25)'
const STRONG = 'rgba(43,39,36,0.75)'

function newPage(): CanvasRenderingContext2D {
  const c = document.createElement('canvas')
  c.width = PAGE.w
  c.height = PAGE.h
  const g = c.getContext('2d')
  if (!g) throw new Error('canvas')
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, PAGE.w, PAGE.h)
  g.textBaseline = 'middle'
  return g
}

async function toJpeg(g: CanvasRenderingContext2D): Promise<PdfImagePage> {
  const blob = await new Promise<Blob>((res, rej) => g.canvas.toBlob((b) => (b ? res(b) : rej(new Error('JPEG'))), 'image/jpeg', 0.92))
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: g.canvas.width, height: g.canvas.height }
}

function footer(g: CanvasRenderingContext2D, font: string, t: Fill, n: number, total: number) {
  g.font = `22px ${font}`
  g.fillStyle = MUTED
  g.textAlign = 'left'
  g.fillText(t('print.footer'), PAGE.margin, PAGE.h - PAGE.margin / 2)
  g.textAlign = 'right'
  g.fillText(t('print.page', { n, total }), PAGE.w - PAGE.margin, PAGE.h - PAGE.margin / 2)
  g.textAlign = 'left'
}

function bead(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, hex: string) {
  g.fillStyle = hex
  g.beginPath()
  g.arc(cx, cy, r, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = LINE
  g.lineWidth = 1
  g.stroke()
}

function cover(p: PatternSnapshot, plan: SheetPlan, font: string, t: Fill, beadMm: number, totalPages: number): CanvasRenderingContext2D {
  const g = newPage()
  const M = PAGE.margin
  let y = M
  g.fillStyle = MUTED
  g.font = `24px ${font}`
  g.fillText(t('print.cover'), M, y + 12)
  y += 48
  g.fillStyle = INK
  g.font = `600 48px ${font}`
  g.fillText(p.title.slice(0, 40), M, y + 24)
  y += 72
  const total = p.materials.reduce((s, m) => s + m.count, 0)
  g.font = `26px ${font}`
  g.fillStyle = MUTED
  g.fillText(t('print.meta', { brand: p.brand.name, w: p.width, h: p.height, total, colors: p.materials.length }), M, y)
  y += 40
  g.fillText(t('print.size', { cw: ((p.width * beadMm) / 10).toFixed(1), ch: ((p.height * beadMm) / 10).toFixed(1), mm: beadMm }), M, y)
  y += 48

  // 縮圖＋底板分佈
  const boxW = PAGE.w - 2 * M
  const boxH = 560
  const cell = Math.min(boxW / p.width, boxH / p.height)
  const ox = M + (boxW - cell * p.width) / 2
  const oy = y
  for (let r = 0; r < p.height; r++) {
    for (let c = 0; c < p.width; c++) {
      const code = p.cells[r * p.width + c]
      g.fillStyle = code ? (p.palette.get(code)?.hex ?? '#000') : (r + c) % 2 ? '#f1ede4' : '#f8f6f1'
      g.fillRect(ox + c * cell, oy + r * cell, Math.ceil(cell), Math.ceil(cell))
    }
  }
  g.strokeStyle = STRONG
  g.lineWidth = 3
  g.font = `600 ${Math.max(18, Math.min(40, (plan.board * cell) / 3))}px ${font}`
  g.textAlign = 'center'
  for (let br = 0; br < plan.boardRows; br++) {
    for (let bc = 0; bc < plan.boardCols; bc++) {
      const x = ox + bc * plan.board * cell
      const yy = oy + br * plan.board * cell
      const w = Math.min(plan.board, p.width - bc * plan.board) * cell
      const h = Math.min(plan.board, p.height - br * plan.board) * cell
      g.strokeRect(x, yy, w, h)
      if (plan.boards > 1) {
        const label = String(br * plan.boardCols + bc + 1)
        g.fillStyle = 'rgba(255,255,255,0.85)'
        const tw = g.measureText(label).width + 16
        g.fillRect(x + w / 2 - tw / 2, yy + h / 2 - 22, tw, 44)
        g.fillStyle = INK
        g.fillText(label, x + w / 2, yy + h / 2)
      }
    }
  }
  g.textAlign = 'left'
  y = oy + p.height * cell + 32
  g.font = `22px ${font}`
  g.fillStyle = MUTED
  g.fillText(t('print.boardsMap', { c: plan.boardCols, r: plan.boardRows, n: plan.boards, b: plan.board }), M, y)
  y += 48

  // 圖例＋購物清單（兩欄）
  g.fillStyle = INK
  g.font = `600 30px ${font}`
  g.fillText(t('print.legend'), M, y)
  y += 44
  const rowH = 34
  const avail = PAGE.h - M - 80 - y
  const perCol = Math.max(1, Math.floor(avail / rowH) - 1)
  const cols = p.materials.length > perCol ? 2 : 1
  const colW = (PAGE.w - 2 * M) / cols
  const shown = p.materials.slice(0, perCol * cols)
  for (let k = 0; k < cols; k++) {
    const x = M + k * colW
    g.font = `20px ${font}`
    g.fillStyle = MUTED
    g.fillText(t('print.colCode'), x + 36, y)
    g.textAlign = 'right'
    g.fillText(t('print.colCount'), x + colW - 150, y)
    g.fillText(t('print.colSpare'), x + colW - 24, y)
    g.textAlign = 'left'
  }
  y += rowH
  g.font = `22px ${font}`
  shown.forEach((m, i) => {
    const k = Math.floor(i / perCol)
    const x = M + k * colW
    const yy = y + (i % perCol) * rowH
    bead(g, x + 12, yy, 11, p.palette.get(m.code)?.hex ?? '#000')
    g.fillStyle = INK
    const name = p.palette.get(m.code)?.name
    g.fillText(name && name !== m.code ? `${m.code}  ${name}`.slice(0, 22) : m.code, x + 36, yy)
    g.textAlign = 'right'
    g.fillText(String(m.count), x + colW - 150, yy)
    g.fillText(String(withSpare(m.count)), x + colW - 24, yy)
    g.textAlign = 'left'
  })
  const used = Math.min(perCol, shown.length)
  g.font = `20px ${font}`
  g.fillStyle = MUTED
  wrapText(g, t('print.spareNote'), M, y + used * rowH + 12, PAGE.w - 2 * M, 28)
  footer(g, font, t, 1, totalPages)
  return g
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  let line = ''
  let yy = y
  for (const ch of text) {
    if (g.measureText(line + ch).width > maxW && line) {
      g.fillText(line, x, yy)
      line = ''
      yy += lh
    }
    line += ch
  }
  if (line) g.fillText(line, x, yy)
}

function tilePage(p: PatternSnapshot, tile: Tile, font: string, t: Fill, pageNo: number, totalPages: number): CanvasRenderingContext2D {
  const g = newPage()
  const M = PAGE.margin
  g.fillStyle = INK
  g.font = `600 34px ${font}`
  const head = t('print.tile', { board: tile.board, br: tile.boardRow, bc: tile.boardCol }) + (tile.parts > 1 ? ' · ' + t('print.part', { part: tile.part, parts: tile.parts }) : '')
  g.fillText(head, M, M + 8)
  g.font = `24px ${font}`
  g.fillStyle = MUTED
  g.fillText(t('print.range', { r0: tile.y0 + 1, r1: tile.y0 + tile.h, c0: tile.x0 + 1, c1: tile.x0 + tile.w }) + ' · ' + p.title.slice(0, 30), M, M + 52)

  const legend = tileMaterials(p.cells, p.width, tile)
  const legendRows = Math.ceil(legend.length / 4)
  const legendH = 56 + legendRows * 34
  const ruler = 36
  const top = M + 96 + ruler
  const availW = PAGE.w - 2 * M - ruler
  const availH = PAGE.h - top - M - 40 - legendH
  const cell = Math.floor(Math.min(availW / tile.w, availH / tile.h))
  const ox = M + ruler + Math.floor((availW - cell * tile.w) / 2)
  const oy = top

  // 座標（絕對行列，和畫面一致）
  g.font = `${Math.max(14, Math.min(20, cell * 0.45))}px ${font}`
  g.fillStyle = MUTED
  g.textAlign = 'center'
  for (let c = 0; c < tile.w; c++) {
    const n = tile.x0 + c + 1
    if (n % 5 === 0 || c === 0 || c === tile.w - 1) g.fillText(String(n), ox + c * cell + cell / 2, oy - ruler / 2)
  }
  g.textAlign = 'right'
  for (let r = 0; r < tile.h; r++) {
    const n = tile.y0 + r + 1
    if (n % 5 === 0 || r === 0 || r === tile.h - 1) g.fillText(String(n), ox - 8, oy + r * cell + cell / 2)
  }
  g.textAlign = 'center'

  // 格子：豆色＋色號
  const codeFont = Math.max(10, Math.min(22, Math.floor(cell * 0.36)))
  for (let r = 0; r < tile.h; r++) {
    for (let c = 0; c < tile.w; c++) {
      const code = p.cells[(tile.y0 + r) * p.width + tile.x0 + c]
      const x = ox + c * cell
      const y = oy + r * cell
      if (code) {
        const hex = p.palette.get(code)?.hex ?? '#000000'
        g.fillStyle = hex
        g.fillRect(x, y, cell, cell)
        g.fillStyle = textOn(hex)
        g.font = `600 ${code.length > 3 ? Math.floor(codeFont * 0.8) : codeFont}px ${font}`
        g.fillText(code, x + cell / 2, y + cell / 2 + 1)
      } else {
        g.fillStyle = '#ffffff'
        g.fillRect(x, y, cell, cell)
      }
    }
  }
  // 細格線＋每 5 格粗線（按絕對座標）
  g.strokeStyle = LINE
  g.lineWidth = 1
  g.beginPath()
  for (let c = 0; c <= tile.w; c++) {
    g.moveTo(ox + c * cell + 0.5, oy)
    g.lineTo(ox + c * cell + 0.5, oy + tile.h * cell)
  }
  for (let r = 0; r <= tile.h; r++) {
    g.moveTo(ox, oy + r * cell + 0.5)
    g.lineTo(ox + tile.w * cell, oy + r * cell + 0.5)
  }
  g.stroke()
  g.strokeStyle = STRONG
  g.lineWidth = 2
  g.beginPath()
  for (let c = 0; c <= tile.w; c++) {
    if ((tile.x0 + c) % 5 !== 0 && c !== 0 && c !== tile.w) continue
    g.moveTo(ox + c * cell, oy)
    g.lineTo(ox + c * cell, oy + tile.h * cell)
  }
  for (let r = 0; r <= tile.h; r++) {
    if ((tile.y0 + r) % 5 !== 0 && r !== 0 && r !== tile.h) continue
    g.moveTo(ox, oy + r * cell)
    g.lineTo(ox + tile.w * cell, oy + r * cell)
  }
  g.stroke()
  g.textAlign = 'left'

  // 本頁圖例
  let y = oy + tile.h * cell + 48
  g.fillStyle = INK
  g.font = `600 24px ${font}`
  g.fillText(t('print.tileLegend'), M, y)
  y += 40
  g.font = `22px ${font}`
  const colW = (PAGE.w - 2 * M) / 4
  legend.forEach((m, i) => {
    const x = M + (i % 4) * colW
    const yy = y + Math.floor(i / 4) * 34
    bead(g, x + 12, yy, 11, p.palette.get(m.code)?.hex ?? '#000')
    g.fillStyle = INK
    g.fillText(`${m.code} × ${m.count}`, x + 32, yy)
  })
  footer(g, font, t, pageNo, totalPages)
  return g
}

export interface PrintOptions {
  board: number
  font: string
  t: Fill
  /** 成品尺寸用的豆徑（迷你板 2.6） */
  beadMm: number
}

export function printPageCount(width: number, height: number, board: number): { boards: number; pages: number } {
  const plan = planSheets(width, height, board)
  return { boards: plan.boards, pages: plan.tiles.length + 1 }
}

/** 產生完整列印 PDF：封面（總覽＋圖例＋購物清單）＋每塊底板的分頁。 */
export async function renderPrintPdf(p: PatternSnapshot, o: PrintOptions): Promise<Uint8Array> {
  const plan = planSheets(p.width, p.height, o.board)
  const totalPages = plan.tiles.length + 1
  const pages: PdfImagePage[] = [await toJpeg(cover(p, plan, o.font, o.t, o.beadMm, totalPages))]
  for (const tile of plan.tiles) {
    pages.push(await toJpeg(tilePage(p, tile, o.font, o.t, tile.page + 1, totalPages)))
    // 讓出主執行緒，頁數多時介面不卡住
    await new Promise((r) => setTimeout(r, 0))
  }
  return buildPdf(pages, { title: p.title })
}
