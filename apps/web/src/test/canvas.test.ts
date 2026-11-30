import { describe, expect, it } from 'vitest'
import { cellAt, cellRect, cellsOnLine, fitCell } from '../editor/geometry.ts'
import { drawAll, drawDirty, drawHover, type Ctx2D } from '../editor/render.ts'

class CountingCtx implements Ctx2D {
  fillStyle: string | CanvasGradient | CanvasPattern = ''
  strokeStyle: string | CanvasGradient | CanvasPattern = ''
  lineWidth = 1
  calls = { clearRect: 0, fillRect: 0, strokeRect: 0, arc: 0, fill: 0, beginPath: 0 }
  cleared: Array<[number, number, number, number]> = []
  clearRect(x: number, y: number, w: number, h: number) { this.calls.clearRect++; this.cleared.push([x, y, w, h]) }
  fillRect() { this.calls.fillRect++ }
  strokeRect() { this.calls.strokeRect++ }
  beginPath() { this.calls.beginPath++ }
  arc() { this.calls.arc++ }
  fill() { this.calls.fill++ }
}
const theme = { emptyA: 'a', emptyB: 'b', highlight: 'h', hover: 'x' }

describe('geometry', () => {
  const view = { width: 10, height: 5, cell: 8 }
  it('maps pixels to cells and back', () => {
    expect(cellAt(0, 0, view)).toBe(0)
    expect(cellAt(79.9, 39.9, view)).toBe(49)
    expect(cellAt(80, 0, view)).toBe(-1)
    expect(cellAt(-1, 3, view)).toBe(-1)
    expect(cellRect(13, view)).toEqual({ x: 24, y: 8, w: 8, h: 8 })
  })
  it('fills gaps between fast pointer moves', () => {
    expect(cellsOnLine(0, 4, 10)).toEqual([0, 1, 2, 3, 4])
    expect(cellsOnLine(0, 22, 10)).toEqual([0, 11, 22])
  })
  it('fits a cell size between 4 and 24 px', () => {
    expect(fitCell(390, 200)).toBe(4)
    expect(fitCell(800, 20)).toBe(24)
    expect(fitCell(544, 48)).toBe(11)
  })
})

describe('200×200 rendering', () => {
  const W = 200
  const cells: Array<string | null> = Array.from({ length: W * W }, (_, i) => (i % 7 === 0 ? null : 'A' + (i % 5)))
  const view = { width: W, height: W, cell: 4 }
  it('draws every cell once on full draw without creating DOM nodes', () => {
    const ctx = new CountingCtx()
    const before = document.body.querySelectorAll('*').length
    drawAll(ctx, cells, () => '#000000', view, theme)
    expect(ctx.calls.clearRect).toBe(W * W)
    expect(ctx.calls.fillRect).toBe(W * W) // cell < 6 → 方塊
    expect(document.body.querySelectorAll('*').length).toBe(before)
  })
  it('redraws only dirty cells and only clears their rects', () => {
    const ctx = new CountingCtx()
    const n = drawDirty(ctx, new Set([0, 201, 39999, -5, 40000]), cells, () => '#000000', view, theme)
    expect(n).toBe(3)
    expect(ctx.calls.clearRect).toBe(3)
    expect(ctx.cleared).toContainEqual([4, 4, 4, 4])
    expect(ctx.cleared.every(([, , w, h]) => w === 4 && h === 4)).toBe(true)
  })
  it('draws round beads with highlight when cells are large enough', () => {
    const ctx = new CountingCtx()
    drawAll(ctx, ['A', null], () => '#123456', { width: 2, height: 1, cell: 12 }, theme)
    expect(ctx.calls.arc).toBe(2)
    expect(ctx.calls.fillRect).toBe(1)
  })
  it('hover only clears the previous hover cell', () => {
    const ctx = new CountingCtx()
    const shown = drawHover(ctx, 5, 6, { width: 10, height: 10, cell: 10 }, theme)
    expect(shown).toBe(6)
    expect(ctx.cleared).toEqual([[49, -1, 12, 12]])
    expect(ctx.calls.strokeRect).toBe(1)
  })
})
