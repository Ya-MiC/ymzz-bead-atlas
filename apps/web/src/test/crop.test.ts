import { describe, expect, it } from 'vitest'
import { centerSquare, clampCrop, cropFromPoints, isFull, moveCrop, resizeCrop } from '../engine/crop.ts'
import { runPipeline } from '../engine/pipeline.ts'
import { parsePaletteCsv } from '@ymzz/bead-engine-adapter'

describe('crop geometry', () => {
  it('clamps to the image and rounds', () => {
    expect(clampCrop({ x: -5, y: 2.4, width: 500, height: 0 }, 100, 50)).toEqual({ x: 0, y: 2, width: 100, height: 1 })
    expect(clampCrop({ x: 120, y: 60, width: 10, height: 10 }, 100, 50)).toEqual({ x: 99, y: 49, width: 1, height: 1 })
  })
  it('builds from two points in any direction; square stays inside', () => {
    expect(cropFromPoints(50, 40, 10, 10, false, 100, 50)).toEqual({ x: 10, y: 10, width: 40, height: 30 })
    expect(cropFromPoints(90, 10, 100, 50, true, 100, 50)).toEqual({ x: 90, y: 10, width: 10, height: 10 })
    // 小數座標：正方形仍是正方形
    const sq = cropFromPoints(10.6, 10.6, 40.4, 60.2, true, 100, 100)
    expect(sq.width).toBe(sq.height)
    expect(sq).toEqual({ x: 11, y: 11, width: 29, height: 29 })
  })
  it('moves without leaving the image and resizes from the corner', () => {
    const c = { x: 10, y: 10, width: 20, height: 20 }
    expect(moveCrop(c, 1000, -1000, 100, 50)).toEqual({ x: 80, y: 0, width: 20, height: 20 })
    expect(resizeCrop(c, 500, 5, false, 100, 50)).toEqual({ x: 10, y: 10, width: 90, height: 25 })
    expect(resizeCrop(c, 30, 5, true, 100, 50)).toEqual({ x: 10, y: 10, width: 25, height: 25 })
  })
  it('center square and full detection', () => {
    expect(centerSquare(100, 60)).toEqual({ x: 20, y: 0, width: 60, height: 60 })
    expect(isFull({ x: 0, y: 0, width: 4, height: 3 }, 4, 3)).toBe(true)
  })
})

describe('cropped pipeline', () => {
  it('a cropped region gives the same pattern as an image of just that region', () => {
    const palette = parsePaletteCsv('K,black,0,0,0\nW,white,255,255,255\nR,red,255,0,0')
    // 8×4：左半紅、右半白；裁右半 → 應全白
    const W = 8, H = 4
    const data = new Uint8ClampedArray(W * H * 4)
    for (let i = 0; i < W * H; i++) {
      const red = i % W < 4
      data.set(red ? [255, 0, 0, 255] : [255, 255, 255, 255], i * 4)
    }
    const right = new Uint8ClampedArray(4 * H * 4)
    for (let y = 0; y < H; y++) right.set(data.subarray((y * W + 4) * 4, (y * W + 8) * 4), y * 16)
    const settings = { brandId: 'x', width: 4, height: 0, maxColors: 0, background: '#FFFFFF' }
    const r = runPipeline({ width: 4, height: H, data: right }, settings, palette)
    expect(new Set(r.cells)).toEqual(new Set(['W']))
  })
})

import { applyAspect, centerAspect, cropFromPointsAspect, resizeCropAspect, scaleCropToPercent } from '../engine/crop.ts'
describe('aspect-locked crop (board W:H)', () => {
  const ratio = (c: { width: number; height: number }) => c.width / c.height
  it('centerAspect: largest centred box with the ratio', () => {
    expect(centerAspect(1000, 500, 1)).toEqual({ x: 250, y: 0, width: 500, height: 500 })
    const c = centerAspect(1000, 500, 29 / 29)
    expect(ratio(c)).toBe(1)
    const wide = centerAspect(1000, 1000, 2)
    expect(wide).toEqual({ x: 0, y: 250, width: 1000, height: 500 })
  })
  it('dragging keeps the ratio and stays inside the image', () => {
    for (const [ax, ay, bx, by] of [[10, 10, 400, 100], [900, 900, 100, 500], [50, 50, 60, 700]] as const) {
      const c = cropFromPointsAspect(ax, ay, bx, by, 2, 1000, 1000)
      expect(Math.abs(ratio(c) - 2)).toBeLessThan(0.1)
      expect(c.x).toBeGreaterThanOrEqual(0)
      expect(c.y).toBeGreaterThanOrEqual(0)
      expect(c.x + c.width).toBeLessThanOrEqual(1000)
      expect(c.y + c.height).toBeLessThanOrEqual(1000)
    }
  })
  it('resize keeps the ratio and the box inside the image', () => {
    const c = resizeCropAspect({ x: 100, y: 100, width: 200, height: 100 }, 5000, 5000, 2, 1000, 600)
    expect(c.x + c.width).toBeLessThanOrEqual(1000)
    expect(c.y + c.height).toBeLessThanOrEqual(600)
    expect(Math.abs(ratio(c) - 2)).toBeLessThan(0.1)
  })
  it('applyAspect keeps the centre; scaleCropToPercent zooms about the centre', () => {
    const a = applyAspect({ x: 100, y: 100, width: 400, height: 200 }, 1, 1000, 1000)
    expect(a.width).toBe(a.height)
    expect(Math.abs(a.x + a.width / 2 - 300)).toBeLessThanOrEqual(1)
    const half = scaleCropToPercent({ x: 0, y: 0, width: 1000, height: 1000 }, 50, 1, 1000, 1000)
    expect(half).toEqual({ x: 250, y: 250, width: 500, height: 500 })
  })
})

describe('applyAspect keeps the largest box when it already was the largest', () => {
  it('full image → centred max box of the new ratio (no off-by-one)', () => {
    expect(applyAspect({ x: 0, y: 0, width: 600, height: 600 }, 2, 600, 600)).toEqual({ x: 0, y: 150, width: 600, height: 300 })
    expect(applyAspect({ x: 0, y: 150, width: 600, height: 300 }, 80 / 54, 600, 600)).toEqual(centerAspect(600, 600, 80 / 54))
  })
})
