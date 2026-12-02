/**
 * 視口與縮放平移（純函式，無 DOM）。
 * 座標：Camera.ox/oy＝網格左上角在視口裡的位置（CSS 像素）；cell＝每顆豆子的 CSS 像素邊長（可小於 1）。
 */
export interface Camera {
  cell: number
  ox: number
  oy: number
}
export interface Viewport {
  w: number
  h: number
}
export interface Grid {
  width: number
  height: number
}

export const CELL_MAX = 64
/** 初始（以及「適合視窗」）時格子最大邊長，與舊版 fitCell 的 24 相同。 */
export const CELL_INITIAL_MAX = 24

/** 能把整張網格放進 maxW×maxH 的格子邊長，上限 CELL_INITIAL_MAX。小於 1 也允許（2048 格時約 0.3）。 */
export function initialCell(maxW: number, maxH: number, g: Grid): number {
  const fit = Math.min(maxW / g.width, maxH / g.height)
  return Math.max(0.05, Math.min(CELL_INITIAL_MAX, fit))
}

/** 視口大小：網格放得下時剛好等於網格大小（沒有多餘留白），放不下時填滿可用空間。 */
export function viewportFor(cell: number, maxW: number, maxH: number, g: Grid): Viewport {
  return { w: Math.max(1, Math.min(Math.floor(maxW), Math.ceil(g.width * cell))), h: Math.max(1, Math.min(Math.floor(maxH), Math.ceil(g.height * cell))) }
}

export const minCell = (vp: Viewport, g: Grid): number => Math.min(vp.w / g.width, vp.h / g.height)

export function clampCamera(c: Camera, vp: Viewport, g: Grid): Camera {
  const cell = Math.min(CELL_MAX, Math.max(minCell(vp, g), c.cell))
  const gw = g.width * cell
  const gh = g.height * cell
  const ox = gw <= vp.w ? (vp.w - gw) / 2 : Math.min(0, Math.max(vp.w - gw, c.ox))
  const oy = gh <= vp.h ? (vp.h - gh) / 2 : Math.min(0, Math.max(vp.h - gh, c.oy))
  return { cell, ox, oy }
}

export const fitCamera = (vp: Viewport, g: Grid): Camera => clampCamera({ cell: minCell(vp, g), ox: 0, oy: 0 }, vp, g)

/** 以視口座標 (px,py) 為中心縮放 factor 倍。 */
export function zoomAt(c: Camera, factor: number, px: number, py: number, vp: Viewport, g: Grid): Camera {
  const cell = Math.min(CELL_MAX, Math.max(minCell(vp, g), c.cell * factor))
  const k = cell / c.cell
  return clampCamera({ cell, ox: px - (px - c.ox) * k, oy: py - (py - c.oy) * k }, vp, g)
}

export const panBy = (c: Camera, dx: number, dy: number, vp: Viewport, g: Grid): Camera => clampCamera({ ...c, ox: c.ox + dx, oy: c.oy + dy }, vp, g)

export interface CellRange {
  c0: number
  c1: number
  r0: number
  r1: number
}

/** 視口內看得到的格子範圍（含），沒有則 c1 < c0。 */
export function visibleRange(c: Camera, vp: Viewport, g: Grid): CellRange {
  return {
    c0: Math.max(0, Math.floor(-c.ox / c.cell)),
    c1: Math.min(g.width - 1, Math.floor((vp.w - c.ox) / c.cell)),
    r0: Math.max(0, Math.floor(-c.oy / c.cell)),
    r1: Math.min(g.height - 1, Math.floor((vp.h - c.oy) / c.cell)),
  }
}

/** 視口座標 → 格子 index；格外回 -1。 */
export function cellAtView(px: number, py: number, c: Camera, g: Grid): number {
  const col = Math.floor((px - c.ox) / c.cell)
  const row = Math.floor((py - c.oy) / c.cell)
  if (col < 0 || row < 0 || col >= g.width || row >= g.height) return -1
  return row * g.width + col
}

export function cellRectView(index: number, c: Camera, g: Grid): { x: number; y: number; w: number; h: number } {
  const col = index % g.width
  const row = Math.floor(index / g.width)
  return { x: c.ox + col * c.cell, y: c.oy + row * c.cell, w: c.cell, h: c.cell }
}

/** 讓某格留在視口內（鍵盤游標用），邊緣留 margin 格。 */
export function ensureVisible(c: Camera, index: number, vp: Viewport, g: Grid, margin = 2): Camera {
  const r = cellRectView(index, c, g)
  const m = margin * c.cell
  let { ox, oy } = c
  if (r.x < m) ox += m - r.x
  else if (r.x + r.w > vp.w - m) ox -= r.x + r.w - (vp.w - m)
  if (r.y < m) oy += m - r.y
  else if (r.y + r.h > vp.h - m) oy -= r.y + r.h - (vp.h - m)
  return clampCamera({ cell: c.cell, ox, oy }, vp, g)
}

/** 小於這個格子大小時不逐顆畫豆，改畫整張網格的縮圖（每格 1 像素）。 */
export const LOD_BEAD_MIN = 8
/** 小於這個格子大小時，浮起效果沒有意義（9×9 不到 27 px），改成放大鏡式的最小框。 */
export const HOVER_FX_MIN = 3
