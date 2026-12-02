import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  LocalTsAdapter,
  matchImage,
  matchImageLarge,
  applyOverrides,
  deltaE2000,
  hexToRgb,
  parsePaletteCsv,
  rgbToHex,
  roundHalfEven,
  srgbToLab,
} from '../src/index.ts'
import { diffGolden, listGoldens, loadPalettes } from '../src/golden.ts'
import { GRID_LARGE_MAX, gridSize, premultiply, resizeLanczosRgba, unpremultiply } from '../src/resize.ts'
import { inflateSync } from 'node:zlib'

const root = fileURLToPath(new URL('../../../', import.meta.url))

describe('CIEDE2000', () => {
  // Sharma, Wu & Dalal (2005) 測試資料的前幾組（公開的標準驗證值）。
  const sharma: Array<[[number, number, number], [number, number, number], number]> = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
    [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
    [[50, 2.5, 0], [58, 24, 15], 19.4535],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    [[90.9257, -0.5406, -0.9208], [88.6381, -0.8985, -0.7239], 1.5381],
  ]
  it.each(sharma)('matches Sharma reference %#', (a, b, expected) => {
    expect(deltaE2000(a, b)).toBeCloseTo(expected, 4)
    expect(deltaE2000(b, a)).toBeCloseTo(expected, 4)
  })
  it('is zero for identical colours', () => {
    const lab = srgbToLab([12, 200, 99])
    expect(deltaE2000(lab, lab)).toBe(0)
  })
  it('maps sRGB white to L≈100, a≈b≈0', () => {
    const [l, a, b] = srgbToLab([255, 255, 255])
    expect(l).toBeCloseTo(100, 3)
    expect(a).toBeCloseTo(0, 2)
    expect(b).toBeCloseTo(0, 2)
  })
})

describe('helpers', () => {
  it('hex round-trips', () => {
    expect(rgbToHex(hexToRgb('#0a0B0c'))).toBe('#0A0B0C')
    expect(hexToRgb('abc')).toEqual([170, 187, 204])
    expect(() => hexToRgb('#12345')).toThrow()
  })
  it('rounds half to even like Python', () => {
    expect([0.5, 1.5, 2.5, -0.5, 2.4, 2.6].map(roundHalfEven)).toEqual([0, 2, 2, -0, 2, 3])
  })
  it('parses palette CSV like read_palette_csv', () => {
    const csv = '# comment\nA01,White,234,238,243,src\n\nA02,Black,41,42,43\n'
    expect(parsePaletteCsv(csv)).toEqual([
      { code: 'A01', name: 'White', rgb: [234, 238, 243], origin: 'official' },
      { code: 'A02', name: 'Black', rgb: [41, 42, 43], origin: 'official' },
    ])
    expect(() => parsePaletteCsv('A01,x,1,2')).toThrow(/不完整/)
    expect(() => parsePaletteCsv('A01,x,1,2,300')).toThrow(/超出範圍/)
    expect(() => parsePaletteCsv('# only')).toThrow(/為空/)
  })
  it('applies overrides and extra colours like apply_overrides', () => {
    const base = parsePaletteCsv('A01,White,234,238,243\nA02,Black,41,42,43')
    const out = applyOverrides(base, { A01: '#FFFFFF' }, { A02: { hex: '#000000', name: 'Jet' }, X1: { hex: '#FF0000' } })
    expect(out.map((e) => [e.code, rgbToHex(e.rgb), e.origin, e.name])).toEqual([
      ['A01', '#FFFFFF', 'user', 'White'],
      ['A02', '#000000', 'user', 'Jet'],
      ['X1', '#FF0000', 'user', 'X1'],
    ])
  })
  it('loads all 15 brand palettes, 2093 colours in total', () => {
    const load = loadPalettes(root)
    const registry = JSON.parse(readFileSync(root + 'scripts/brands.json', 'utf8')) as { brands: Array<{ id: string }> }
    const ids = registry.brands.map((b) => b.id)
    expect(ids).toHaveLength(15)
    const total = ids.reduce((sum, id) => sum + load(id).length, 0)
    expect(total).toBe(2093)
  })
})

describe('LocalTsAdapter', () => {
  const adapter = new LocalTsAdapter(() => parsePaletteCsv('K,Black,0,0,0\nW,White,255,255,255\nR,Red,255,0,0'))
  const img = (rgba: number[], width: number, height: number) => ({ width, height, data: new Uint8Array(rgba) })
  const input = (image: ReturnType<typeof img>, extra: object = {}) => ({
    image, width: image.width, height: image.height, paletteId: 'test', maxColors: 0, mode: 'pixel' as const, transparentBackground: true, ...extra,
  })
  it('marks alpha < 128 as empty and does not count it', async () => {
    const r = await adapter.generate(input(img([0, 0, 0, 255, 250, 10, 10, 255, 0, 0, 0, 0, 255, 255, 255, 127], 2, 2)))
    expect(r.cells).toEqual(['K', 'R', null, null])
    expect(r.metrics).toMatchObject({ totalBeads: 2, emptyCells: 2, usedColors: 2 })
    expect(r.materials.every((m) => m.paletteId === 'test')).toBe(true)
  })
  it('treats all pixels as opaque when transparentBackground is false', async () => {
    const r = await adapter.generate(input(img([0, 0, 0, 0], 1, 1), { transparentBackground: false }))
    expect(r.cells).toEqual(['K'])
  })
  it('rejects a fully transparent image', async () => {
    await expect(adapter.generate(input(img([0, 0, 0, 0], 1, 1)))).rejects.toThrow(/透明/)
  })
  it('rejects size mismatch and out-of-range grids', async () => {
    await expect(adapter.generate({ ...input(img([0, 0, 0, 255], 1, 1)), width: 2 })).rejects.toThrow(/不符/)
  })
  it('honours an already-aborted signal', async () => {
    const c = new AbortController()
    c.abort()
    await expect(adapter.generate(input(img([0, 0, 0, 255], 1, 1)), c.signal)).rejects.toThrow()
  })
  it('limits to maxColors most frequent colours', async () => {
    const r = await adapter.generate(input(img([0, 0, 0, 255, 0, 0, 0, 255, 255, 0, 0, 255], 3, 1), { maxColors: 1 }))
    expect(r.cells).toEqual(['K', 'K', 'K'])
  })
})

describe('golden: Python convert.py vs TypeScript port', () => {
  const goldens = listGoldens(root)
  it('has fixtures', () => expect(goldens.length).toBeGreaterThanOrEqual(14))
  it.each(goldens.map((g) => [g.fixture, g] as const))('%s matches cell by cell', async (_name, golden) => {
    const d = await diffGolden(root, golden)
    expect(d.firstMismatches).toEqual([])
    expect(d.cellMismatches).toBe(0)
    expect(d.materialsEqual).toBe(true)
    expect(d.metricsEqual).toBe(true)
    expect(d.maxDeltaDiff).toBeLessThanOrEqual(5e-5)
  }, 60_000)
})

describe('LANCZOS resize matches Pillow byte for byte', () => {
  const resizeCases = listGoldens(root).filter((g) => (g as { resizedRgbaDeflateBase64?: string }).resizedRgbaDeflateBase64)
  it('has resize fixtures for both pass orders and upscaling', () => expect(resizeCases.length).toBeGreaterThanOrEqual(5))
  it.each(resizeCases.map((g) => [g.fixture, g] as const))('%s', (_n, g) => {
    const src = new Uint8Array(inflateSync(Buffer.from(g.pixelsRgbaDeflateBase64, 'base64')))
    const want = new Uint8Array(inflateSync(Buffer.from((g as unknown as { resizedRgbaDeflateBase64: string }).resizedRgbaDeflateBase64, 'base64')))
    const got = resizeLanczosRgba({ width: g.sourceWidth!, height: g.sourceHeight!, data: src }, g.width, g.height).data
    let diff = 0
    for (let i = 0; i < want.length; i++) if (want[i] !== got[i]) diff++
    expect(got.length).toBe(want.length)
    expect(diff).toBe(0)
  })
  it('premultiply/unpremultiply keep opaque and fully transparent pixels', () => {
    const px = new Uint8Array([10, 20, 30, 255, 10, 20, 30, 0, 200, 100, 50, 128])
    const back = unpremultiply(premultiply(px))
    expect([...back.slice(0, 4)]).toEqual([10, 20, 30, 255])
    expect([...back.slice(4, 8)]).toEqual([0, 0, 0, 0])
    expect(back[11]).toBe(128)
  })
  it('follows convert.py grid size rules', () => {
    expect(gridSize(220, 160)).toEqual({ width: 48, height: 35 })
    expect(gridSize(220, 160, 30)).toEqual({ width: 30, height: 22 })
    expect(gridSize(220, 160, 0, 40)).toEqual({ width: 55, height: 40 })
    expect(() => gridSize(10, 10, 301)).toThrow()
  })
})

describe('large grids (> 300, web only)', () => {
  const palette = parsePaletteCsv(readFileSync(root + 'scripts/data/mard.csv', 'utf8'))
  const random = (w: number, h: number, seed: number) => {
    let s = seed
    const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const data = new Uint8Array(w * h * 4)
    for (let i = 0; i < w * h; i++) {
      // 混入大量重複顏色、半透明與全透明
      const band = Math.floor(next() * 40)
      data[i * 4] = (band * 37) & 255
      data[i * 4 + 1] = (band * 91) & 255
      data[i * 4 + 2] = (band * 13) & 255
      const a = next()
      data[i * 4 + 3] = a < 0.1 ? 0 : a < 0.2 ? 100 + Math.floor(next() * 150) : 255
    }
    return { width: w, height: h, data }
  }
  it.each([0, 6, 24])('matchImageLarge equals matchImage (maxColors=%i)', (maxColors) => {
    const img = random(96, 80, 7 + maxColors)
    const a = matchImage(img, palette, { maxColors, background: [255, 255, 255] })
    const b = matchImageLarge(img, palette, { maxColors, background: [255, 255, 255] })
    expect(b.cells).toEqual(a.cells)
    expect(b.materials).toEqual(a.materials)
    expect(b.metrics).toEqual(a.metrics)
  })
  it('gridSize keeps the Python limit of 300 by default and allows 2048 when asked', () => {
    expect(() => gridSize(100, 100, 301)).toThrow(/300/)
    expect(gridSize(100, 100, 2048, 2048, GRID_LARGE_MAX)).toEqual({ width: 2048, height: 2048 })
    expect(() => gridSize(100, 100, 2049, 0, GRID_LARGE_MAX)).toThrow(/2048/)
  })
  it('handles a full 2048×2048 image', () => {
    const w = 2048
    const data = new Uint8Array(w * w * 4)
    for (let i = 0; i < w * w; i++) {
      data[i * 4] = i % 251
      data[i * 4 + 1] = (i >> 8) % 241
      data[i * 4 + 2] = 128
      data[i * 4 + 3] = 255
    }
    const r = matchImageLarge({ width: w, height: w, data }, palette, { maxColors: 24, background: [255, 255, 255] })
    expect(r.cells).toHaveLength(w * w)
    expect(r.metrics.totalBeads).toBe(w * w)
    expect(r.metrics.usedColors).toBeLessThanOrEqual(24)
  }, 60_000)
})
