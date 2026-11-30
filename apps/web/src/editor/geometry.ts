export interface GridView {
  /** 網格寬高（格） */
  width: number
  height: number
  /** 每格 CSS 像素 */
  cell: number
}

/** CSS 像素座標 → 格子 index；超出網格回 -1。 */
export function cellAt(x: number, y: number, view: GridView): number {
  if (x < 0 || y < 0) return -1
  const col = Math.floor(x / view.cell)
  const row = Math.floor(y / view.cell)
  if (col >= view.width || row >= view.height) return -1
  return row * view.width + col
}

export function cellRect(index: number, view: GridView): { x: number; y: number; w: number; h: number } {
  const col = index % view.width
  const row = Math.floor(index / view.width)
  return { x: col * view.cell, y: row * view.cell, w: view.cell, h: view.cell }
}

/** 兩點之間經過的所有格（Bresenham），讓快速拖動筆刷不跳格。 */
export function cellsOnLine(a: number, b: number, width: number): number[] {
  let x0 = a % width, y0 = Math.floor(a / width)
  const x1 = b % width, y1 = Math.floor(b / width)
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  const out: number[] = []
  for (;;) {
    out.push(y0 * width + x0)
    if (x0 === x1 && y0 === y1) break
    const e2 = 2 * err
    if (e2 >= dy) { err += dy; x0 += sx }
    if (e2 <= dx) { err += dx; y0 += sy }
  }
  return out
}

/** 依容器寬度選每格大小：4–24 px，取 4 的倍數以外的整數也可，但不小於 4（太小就讓容器捲動）。 */
export function fitCell(containerWidth: number, gridWidth: number): number {
  const fit = Math.floor(containerWidth / gridWidth)
  return Math.max(4, Math.min(24, fit))
}
