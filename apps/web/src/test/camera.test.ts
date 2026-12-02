import { describe, expect, it } from 'vitest'
import { CELL_MAX, cellAtView, cellRectView, clampCamera, ensureVisible, fitCamera, initialCell, minCell, panBy, viewportFor, visibleRange, zoomAt } from '../editor/camera.ts'

const g2048 = { width: 2048, height: 2048 }
describe('camera', () => {
  it('fits the whole grid; viewport equals the grid when it fits', () => {
    const cell = initialCell(900, 648, { width: 32, height: 23 })
    expect(cell).toBe(24)
    expect(viewportFor(cell, 900, 648, { width: 32, height: 23 })).toEqual({ w: 768, h: 552 })
  })
  it('2048×2048 fits in an 1100×700 viewport at ~0.34 px per bead', () => {
    const cell = initialCell(1100, 700, g2048)
    expect(cell).toBeCloseTo(700 / 2048, 5)
    const vp = viewportFor(cell, 1100, 700, g2048)
    const cam = fitCamera(vp, g2048)
    expect(cam.cell).toBeCloseTo(minCell(vp, g2048), 5)
    expect(visibleRange(cam, vp, g2048)).toMatchObject({ c0: 0, r0: 0, r1: 2047 })
  })
  it('zoom keeps the point under the cursor fixed, and clamps to [fit, 64]', () => {
    const vp = { w: 1000, h: 700 }
    let cam = fitCamera(vp, g2048)
    const px = 500, py = 300
    const before = cellAtView(px, py, cam, g2048)
    cam = zoomAt(cam, 20, px, py, vp, g2048)
    expect(cellAtView(px, py, cam, g2048)).toBe(before)
    cam = zoomAt(cam, 1e6, px, py, vp, g2048)
    expect(cam.cell).toBe(CELL_MAX)
    cam = zoomAt(cam, 1e-9, px, py, vp, g2048)
    expect(cam.cell).toBeCloseTo(minCell(vp, g2048), 6)
  })
  it('visible range is small when zoomed in (viewport-only drawing)', () => {
    const vp = { w: 1000, h: 700 }
    const cam = clampCamera({ cell: 20, ox: -20 * 1000, oy: -20 * 500 }, vp, g2048)
    const r = visibleRange(cam, vp, g2048)
    expect((r.c1 - r.c0 + 1) * (r.r1 - r.r0 + 1)).toBeLessThan(51 * 36 + 100)
    expect(r.c0).toBe(1000)
    expect(r.r0).toBe(500)
  })
  it('pan cannot leave the grid', () => {
    const vp = { w: 400, h: 300 }
    const cam = panBy({ cell: 10, ox: 0, oy: 0 }, 1000, 1000, vp, { width: 100, height: 100 })
    expect(cam.ox).toBe(0)
    expect(cam.oy).toBe(0)
    const far = panBy(cam, -1e6, -1e6, vp, { width: 100, height: 100 })
    expect(far.ox).toBe(400 - 1000)
    expect(far.oy).toBe(300 - 1000)
  })
  it('maps cells and rects both ways, and ensureVisible scrolls the cursor into view', () => {
    const g = { width: 100, height: 100 }
    const vp = { w: 400, h: 300 }
    const cam = { cell: 10, ox: 0, oy: 0 }
    expect(cellRectView(105, cam, g)).toEqual({ x: 50, y: 10, w: 10, h: 10 })
    expect(cellAtView(55, 15, cam, g)).toBe(105)
    expect(cellAtView(-1, 0, cam, g)).toBe(-1)
    const next = ensureVisible(cam, 99 * 100 + 99, vp, g)
    const r = cellRectView(99 * 100 + 99, next, g)
    expect(r.x + r.w).toBeLessThanOrEqual(400)
    expect(r.y + r.h).toBeLessThanOrEqual(300)
  })
})
