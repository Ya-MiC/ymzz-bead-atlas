import { cellAtView, cellRectView, LOD_BEAD_MIN, visibleRange, type Camera, type Grid, type Viewport } from './camera.ts'
import { HOVER_SPEC, unit, type BeadFx } from './hover.ts'
import type { Theme } from './render.ts'

/** 渲染需要的最小 2D 畫布介面（瀏覽器的 CanvasRenderingContext2D 與 OffscreenCanvas 都符合）。 */
export type Ctx = CanvasRenderingContext2D

export interface ViewTheme extends Theme {
  /** 浮起中心的亮邊 */
  rim: string
}

export function parseHex(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return 0xff000000
  const v = parseInt(m[1]!, 16)
  // Uint32 小端：0xAABBGGRR
  return (0xff000000 | ((v & 0xff) << 16) | (v & 0xff00) | ((v >> 16) & 0xff)) >>> 0
}

/**
 * 整張網格的縮圖：每格 1 像素。縮小檢視時一次 drawImage，成本與格數無關；
 * 2048×2048 時約 16 MB。改色時只更新髒格。
 */
export class Overview {
  readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null
  private img: ImageData | null = null
  private px: Uint32Array | null = null
  private colors = new Map<string, number>()
  readonly width: number
  readonly height: number
  private empty: number
  constructor(width: number, height: number, empty: number) {
    this.width = width
    this.height = height
    this.empty = empty
    this.canvas = document.createElement('canvas')
    this.canvas.width = width
    this.canvas.height = height
    this.ctx = this.canvas.getContext('2d')
  }
  private rgba(hex: (c: string) => string, code: string | null): number {
    if (code === null) return this.empty
    let v = this.colors.get(code)
    if (v === undefined) {
      v = parseHex(hex(code))
      this.colors.set(code, v)
    }
    return v
  }
  rebuild(cells: ReadonlyArray<string | null>, hex: (c: string) => string): void {
    if (!this.ctx) return
    this.img = this.ctx.createImageData(this.width, this.height)
    this.px = new Uint32Array(this.img.data.buffer)
    this.colors.clear()
    for (let i = 0; i < cells.length; i++) this.px[i] = this.rgba(hex, cells[i] ?? null)
    this.ctx.putImageData(this.img, 0, 0)
  }
  update(dirty: Iterable<number>, cells: ReadonlyArray<string | null>, hex: (c: string) => string): void {
    if (!this.ctx || !this.img || !this.px) return
    let n = 0
    for (const i of dirty) {
      if (i < 0 || i >= cells.length) continue
      this.px[i] = this.rgba(hex, cells[i] ?? null)
      n++
    }
    if (n > 2000) this.ctx.putImageData(this.img, 0, 0)
    else
      for (const i of dirty) {
        if (i < 0 || i >= cells.length) continue
        this.ctx.putImageData(this.img, 0, 0, i % this.width, Math.floor(i / this.width), 1, 1)
      }
  }
}

/** 單顆豆子的精靈圖（含高光），每個顏色、每個尺寸只畫一次。 */
export class SpriteCache {
  private map = new Map<string, HTMLCanvasElement>()
  private size = 0
  private key = ''
  get(hex: string, sizePx: number, highlight: string): HTMLCanvasElement | null {
    const s = Math.max(1, Math.round(sizePx))
    const key = s + highlight
    if (key !== this.key) {
      this.map.clear()
      this.key = key
      this.size = s
    }
    let c = this.map.get(hex)
    if (!c) {
      c = document.createElement('canvas')
      c.width = c.height = this.size
      const g = c.getContext('2d')
      if (!g) return null
      drawBeadShape(g, this.size / 2, this.size / 2, this.size, hex, highlight)
      this.map.set(hex, c)
    }
    return c
  }
}

/** 一顆豆（圓形＋小高光）。size＝格子邊長；半徑 0.44，與舊版 render.ts 的豆形一致。 */
export function drawBeadShape(ctx: Ctx, cx: number, cy: number, size: number, hex: string, highlight: string, scale = 1): void {
  ctx.fillStyle = hex
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.44 * scale, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = highlight
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.14 * scale, 0, Math.PI * 2)
  ctx.fill()
}

export interface BaseArgs {
  ctx: Ctx
  cam: Camera
  vp: Viewport
  grid: Grid
  cells: ReadonlyArray<string | null>
  hex: (code: string) => string
  theme: ViewTheme
  dpr: number
  overview: Overview
  sprites: SpriteCache
}

export interface BaseStats {
  mode: 'beads' | 'overview'
  drawn: number
}

/** 重畫底圖：只畫視口看得到的部分。縮小時畫縮圖，放大時逐顆畫豆。 */
export function drawBase(a: BaseArgs): BaseStats {
  const { ctx, cam, vp, grid, cells, hex, theme, dpr } = a
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, vp.w, vp.h)
  const rg = visibleRange(cam, vp, grid)
  if (rg.c1 < rg.c0 || rg.r1 < rg.r0) return { mode: 'overview', drawn: 0 }
  if (cam.cell < LOD_BEAD_MIN) {
    ctx.imageSmoothingEnabled = cam.cell < 1
    ctx.imageSmoothingQuality = 'high'
    const sx = rg.c0
    const sy = rg.r0
    const sw = rg.c1 - rg.c0 + 1
    const sh = rg.r1 - rg.r0 + 1
    ctx.drawImage(a.overview.canvas, sx, sy, sw, sh, cam.ox + sx * cam.cell, cam.oy + sy * cam.cell, sw * cam.cell, sh * cam.cell)
    return { mode: 'overview', drawn: sw * sh }
  }
  let drawn = 0
  const cs = cam.cell
  for (let r = rg.r0; r <= rg.r1; r++) {
    const y = cam.oy + r * cs
    for (let c = rg.c0; c <= rg.c1; c++) {
      const x = cam.ox + c * cs
      const code = cells[r * grid.width + c] ?? null
      if (code === null) {
        ctx.fillStyle = (r + c) % 2 ? theme.emptyB : theme.emptyA
        ctx.fillRect(x, y, cs, cs)
      } else {
        const sp = a.sprites.get(hex(code), cs * dpr, theme.highlight)
        if (sp) ctx.drawImage(sp, x, y, cs, cs)
      }
      drawn++
    }
  }
  return { mode: 'beads', drawn }
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const unionRect = (a: Rect | null, b: Rect | null): Rect | null => {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

/** 所有活動豆子的外框（含放大、陰影的外溢）。 */
export function fxBounds(fx: BeadFx[], cam: Camera, grid: Grid, vp: Viewport): Rect | null {
  if (!fx.length) return null
  const u = unit(cam.cell)
  // 另加色號小標（中心豆上方）的高度
  const margin = cam.cell * 0.5 + (HOVER_SPEC.center.blur + Math.abs(HOVER_SPEC.center.dy)) * u * 1.5 + 4 + (cam.cell >= TAG_MIN_CELL ? TAG_H + TAG_GAP + cam.cell : 0)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const f of fx) {
    const r = cellRectView(f.index, cam, grid)
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.w)
    y1 = Math.max(y1, r.y + r.h)
  }
  x0 = Math.max(0, Math.floor(x0 - margin))
  y0 = Math.max(0, Math.floor(y0 - margin))
  x1 = Math.min(vp.w, Math.ceil(x1 + margin))
  y1 = Math.min(vp.h, Math.ceil(y1 + margin))
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}

/** 中心豆上方的色號小標：格子太小（縮略）時不畫。 */
export const TAG_MIN_CELL = 8
const TAG_H = 24
const TAG_GAP = 6

/** 色號小標：白底圓角，左邊一顆豆色圓點，右邊色號。放不下時改放在豆子下方，左右夾在視口內。 */
export function drawCodeTag(ctx: Ctx, cx: number, beadTop: number, beadBottom: number, vp: Viewport, code: string, hex: string): Rect {
  ctx.save()
  ctx.font = '600 12px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
  const tw = Math.ceil(ctx.measureText(code).width)
  const w = tw + 12 + 8 + 8 + 8
  let x = Math.round(cx - w / 2)
  x = Math.max(2, Math.min(vp.w - w - 2, x))
  let y = Math.round(beadTop - TAG_GAP - TAG_H)
  if (y < 2) y = Math.round(beadBottom + TAG_GAP)
  ctx.shadowColor = 'rgba(0,0,0,0.25)'
  ctx.shadowBlur = 8
  ctx.shadowOffsetY = 2
  ctx.fillStyle = 'rgba(255,255,255,0.97)'
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, TAG_H, TAG_H / 2)
  else ctx.rect(x, y, w, TAG_H)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = hex
  ctx.beginPath()
  ctx.arc(x + 8 + 6, y + TAG_H / 2, 6, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.2)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = '#2b2724'
  ctx.textBaseline = 'middle'
  ctx.fillText(code, x + 8 + 12 + 8, y + TAG_H / 2 + 0.5)
  ctx.restore()
  return { x, y, w, h: TAG_H }
}

export interface OverlayArgs {
  ctx: Ctx
  cam: Camera
  vp: Viewport
  grid: Grid
  cells: ReadonlyArray<string | null>
  hex: (code: string) => string
  theme: ViewTheme
  dpr: number
  fx: BeadFx[]
  /** 要更新的矩形；null＝整個視口 */
  dirty: Rect | null
  reduced: boolean
}

/**
 * 懸停層。畫在底圖上方的獨立畫布：
 *  1. 髒矩形內鋪一層 rgba(0,0,0,1-0.45)，等於把底圖 RGB 乘以 0.45（色相不變）；
 *  2. 活動格子（9×9 內）先「挖掉」黑層，再依自己的 k 補上 1-k 的黑（k=0.75→0.25；k=1→不補）；
 *  3. 由外往內畫放大的豆子：先 3×3 外圈，最後中心；各自帶陰影與往上的位移，中心加亮邊。
 * 不逐像素運算，每幀只處理最多 81 格與一個髒矩形。
 */
export function drawOverlay(a: OverlayArgs): number {
  const { ctx, cam, vp, grid, cells, hex, theme, dpr, fx, reduced } = a
  const dirty = a.dirty ?? { x: 0, y: 0, w: vp.w, h: vp.h }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.save()
  ctx.beginPath()
  ctx.rect(dirty.x, dirty.y, dirty.w, dirty.h)
  ctx.clip()
  ctx.clearRect(dirty.x, dirty.y, dirty.w, dirty.h)
  if (!fx.length) {
    ctx.restore()
    return 0
  }
  ctx.fillStyle = `rgba(0,0,0,${1 - HOVER_SPEC.outside.k})`
  ctx.fillRect(dirty.x, dirty.y, dirty.w, dirty.h)

  // 2) 挖洞＋中間亮度
  for (const f of fx) {
    if (f.k <= HOVER_SPEC.outside.k + 0.002) continue
    const r = cellRectView(f.index, cam, grid)
    const x = Math.floor(r.x)
    const y = Math.floor(r.y)
    const w = Math.ceil(r.x + r.w) - x
    const h = Math.ceil(r.y + r.h) - y
    ctx.clearRect(x, y, w, h)
    if (f.k < 0.998) {
      ctx.fillStyle = `rgba(0,0,0,${(1 - f.k).toFixed(4)})`
      ctx.fillRect(x, y, w, h)
    }
  }

  // 3) 浮起的豆子
  const u = unit(cam.cell)
  let lifted = 0
  for (const f of fx) {
    const code = cells[f.index] ?? null
    if (code === null) continue
    const r = cellRectView(f.index, cam, grid)
    const cx = r.x + r.w / 2
    if (reduced) {
      if (f.target === 'center') {
        ctx.strokeStyle = theme.hover
        ctx.lineWidth = 2
        ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2)
      }
      continue
    }
    if (f.scale <= 1.004) continue
    const cy = r.y + r.h / 2 + f.dy * u
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.5)'
    ctx.shadowBlur = f.blur * u * dpr
    ctx.shadowOffsetY = (Math.abs(f.dy) * 0.6 + f.blur * 0.12) * u * dpr
    drawBeadShape(ctx, cx, cy, r.w, hex(code), theme.highlight, f.scale)
    ctx.restore()
    if (f.target === 'center' || f.scale > HOVER_SPEC.ring3.scale + 0.05) {
      ctx.strokeStyle = theme.rim
      ctx.lineWidth = Math.max(1, 1.5 * u)
      ctx.beginPath()
      ctx.arc(cx, cy, r.w * 0.44 * f.scale, 0, Math.PI * 2)
      ctx.stroke()
    }
    lifted++
  }
  // 4) 中心豆的色號小標（浮起到位一半以上才出現，避免掃過時閃爍）
  if (!reduced && cam.cell >= TAG_MIN_CELL) {
    const c = fx.find((f) => f.target === 'center' && f.scale > 1 + (HOVER_SPEC.center.scale - 1) * 0.5)
    const code = c ? (cells[c.index] ?? null) : null
    if (c && code !== null) {
      const r = cellRectView(c.index, cam, grid)
      const cy = r.y + r.h / 2 + c.dy * u
      const rad = r.w * 0.44 * c.scale
      drawCodeTag(ctx, r.x + r.w / 2, cy - rad, cy + rad, vp, code, hex(code))
    }
  }
  ctx.restore()
  return lifted
}

/** 視口座標下的格子 index（為了讓 PatternCanvas 與測試共用）。 */
export const indexAt = cellAtView
