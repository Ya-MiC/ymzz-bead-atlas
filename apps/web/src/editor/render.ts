import { cellRect, type GridView } from './geometry.ts'

/** CanvasRenderingContext2D 用到的最小子集，方便在測試裡計數。 */
export interface Ctx2D {
  fillStyle: string | CanvasGradient | CanvasPattern
  strokeStyle: string | CanvasGradient | CanvasPattern
  lineWidth: number
  clearRect(x: number, y: number, w: number, h: number): void
  fillRect(x: number, y: number, w: number, h: number): void
  strokeRect(x: number, y: number, w: number, h: number): void
  beginPath(): void
  arc(x: number, y: number, r: number, s: number, e: number): void
  fill(): void
}

export interface Theme {
  emptyA: string
  emptyB: string
  highlight: string
  hover: string
}

/** 畫一格（先清掉該格，只影響這一格的矩形）。 */
export function drawCell(ctx: Ctx2D, index: number, code: string | null, hex: (code: string) => string, view: GridView, theme: Theme): void {
  const r = cellRect(index, view)
  ctx.clearRect(r.x, r.y, r.w, r.h)
  if (code == null) {
    const row = Math.floor(index / view.width)
    ctx.fillStyle = (row + (index % view.width)) % 2 ? theme.emptyB : theme.emptyA
    ctx.fillRect(r.x, r.y, r.w, r.h)
    return
  }
  ctx.fillStyle = hex(code)
  if (view.cell < 6) {
    // 太小時畫方塊，豆形看不出來，也省繪製時間
    ctx.fillRect(r.x, r.y, r.w, r.h)
    return
  }
  ctx.beginPath()
  ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.44, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = theme.highlight
  ctx.beginPath()
  ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.14, 0, Math.PI * 2)
  ctx.fill()
}

export function drawAll(ctx: Ctx2D, cells: ReadonlyArray<string | null>, hex: (code: string) => string, view: GridView, theme: Theme): void {
  for (let i = 0; i < cells.length; i++) drawCell(ctx, i, cells[i] ?? null, hex, view, theme)
}

/** 只重畫髒格（dirty rect），不清整張畫布。 */
export function drawDirty(ctx: Ctx2D, dirty: Iterable<number>, cells: ReadonlyArray<string | null>, hex: (code: string) => string, view: GridView, theme: Theme): number {
  let n = 0
  for (const i of dirty) {
    if (i < 0 || i >= cells.length) continue
    drawCell(ctx, i, cells[i] ?? null, hex, view, theme)
    n++
  }
  return n
}
