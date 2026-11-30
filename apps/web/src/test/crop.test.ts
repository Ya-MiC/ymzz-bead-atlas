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
