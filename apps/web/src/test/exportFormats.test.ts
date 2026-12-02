import { describe, expect, it } from 'vitest'
import { buildCsv, buildJson, drawPatternPng, materialsOf, pngOrigin, PNG_LAYOUT, printTheme, type PatternSnapshot } from '../features/export/formats.ts'

const palette = new Map([
  ['A1', { code: 'A1', name: '=cmd|evil', hex: '#ff0000' }],
  ['B2', { code: 'B2', name: '绿, "草"', hex: '#00ff00' }],
])
const cells = ['A1', 'B2', null, 'B2', 'B2', null]
const snap: PatternSnapshot = {
  title: '测试',
  brand: { id: 'mard', name: 'MARD', beadDiameterMm: 5 },
  paletteId: 'mard@f97ff42',
  width: 3,
  height: 2,
  cells,
  materials: materialsOf(cells),
  palette,
}

describe('CSV', () => {
  it('has BOM, header, rows in on-screen order, escapes quotes/commas and blocks formula injection', () => {
    const csv = buildCsv(snap)
    expect(csv.startsWith('\ufeffbrand,code,name,reference_hex,count\r\n')).toBe(true)
    const lines = csv.slice(1).trim().split('\r\n')
    expect(lines[1]).toBe('MARD,B2,"绿, ""草""",#00ff00,3')
    expect(lines[2]).toBe("MARD,A1,'=cmd|evil,#ff0000,1")
  })
})

describe('JSON', () => {
  it('matches the editor cells and materials exactly', () => {
    const j = buildJson(snap)
    expect(j.cells).toEqual(cells)
    expect(j.totalBeads).toBe(4)
    expect(j.materials.map((m) => [m.code, m.count])).toEqual([['B2', 3], ['A1', 1]])
    expect(j.grid).toEqual({ width: 3, height: 2 })
  })
})

describe('PNG layout', () => {
  it('sizes the canvas to fit grid + legend and draws every cell', () => {
    const calls: string[] = []
    const canvas = { width: 0, height: 0 }
    const ctx = new Proxy({ canvas } as Record<string, unknown>, {
      get(t, k) {
        if (k in t) return t[k as string]
        return (...args: unknown[]) => calls.push(`${String(k)}:${args.length}`)
      },
      set(t, k, v) {
        t[k as string] = v
        return true
      },
    }) as unknown as CanvasRenderingContext2D
    const size = drawPatternPng(ctx, snap, printTheme('sans-serif'))
    const o = pngOrigin()
    expect(size.width).toBeGreaterThanOrEqual(o.x + 3 * PNG_LAYOUT.cell)
    expect(size.height).toBeGreaterThan(o.y + 2 * PNG_LAYOUT.cell)
    expect(canvas).toEqual(size)
    // 不留透明：不呼叫 clearRect；6 格各先塗底色（fillRect）
    expect(calls.filter((c) => c.startsWith('clearRect')).length).toBe(0)
    expect(calls.filter((c) => c.startsWith('arc')).length).toBeGreaterThanOrEqual(4 * 2)
  })
})

import { pngCellFor } from '../features/export/formats.ts'
describe('PNG cell size for big grids', () => {
  it('keeps 20 px up to 400 cells and shrinks so the canvas stays under 8000 px', () => {
    expect(pngCellFor(32, 23)).toBe(20)
    expect(pngCellFor(400, 400)).toBe(20)
    expect(pngCellFor(2048, 2048)).toBe(3)
    expect(pngCellFor(2048, 2048) * 2048).toBeLessThan(8000)
  })
})
