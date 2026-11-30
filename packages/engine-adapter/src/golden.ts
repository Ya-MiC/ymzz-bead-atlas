// golden fixture 比對工具：測試與報告腳本共用。只在 Node 執行。
import { readFileSync, readdirSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { join } from 'node:path'
import { parsePaletteCsv, type EngineColor } from './palette.ts'
import { LocalTsAdapter, type GeneratePatternResult } from './adapter.ts'
import { resizeLanczosRgba } from './resize.ts'

export interface Golden {
  fixture: string
  brand: string
  maxColors: number
  background: string
  width: number
  height: number
  sourceWidth?: number
  sourceHeight?: number
  pixelsRgbaDeflateBase64: string
  cells: Array<string | null>
  deltaE00: Array<number | null>
  materials: Array<{ code: string; count: number; referenceHex: string }>
  metrics: { totalBeads: number; emptyCells: number; usedColors: number; meanDeltaE00: number; maxDeltaE00: number }
}

export interface GoldenDiff {
  fixture: string
  brand: string
  size: string
  cells: number
  cellMismatches: number
  firstMismatches: Array<{ index: number; python: string | null; ts: string | null }>
  maxDeltaDiff: number
  materialsEqual: boolean
  metricsEqual: boolean
  ts: GeneratePatternResult
  python: Golden
}

export function loadPalettes(repoRoot: string): (brandId: string) => EngineColor[] {
  const registry = JSON.parse(readFileSync(join(repoRoot, 'scripts/brands.json'), 'utf8')) as { brands: Array<{ id: string; file: string }> }
  const files = new Map(registry.brands.map((b) => [b.id, b.file]))
  return (brandId) => {
    const file = files.get(brandId)
    if (!file) throw new Error('未知品牌：' + brandId)
    return parsePaletteCsv(readFileSync(join(repoRoot, 'scripts/data', file), 'utf8'))
  }
}

export function listGoldens(repoRoot: string): Golden[] {
  const dir = join(repoRoot, 'tests/golden')
  return readdirSync(dir)
    .filter((f) => f.endsWith('.golden.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Golden)
}

const close = (a: number, b: number, tol = 5e-5) => Math.abs(a - b) <= tol

export async function diffGolden(repoRoot: string, golden: Golden): Promise<GoldenDiff> {
  const adapter = new LocalTsAdapter(loadPalettes(repoRoot))
  const raw0 = new Uint8Array(inflateSync(Buffer.from(golden.pixelsRgbaDeflateBase64, 'base64')))
  const sw = golden.sourceWidth ?? golden.width
  const sh = golden.sourceHeight ?? golden.height
  const data = resizeLanczosRgba({ width: sw, height: sh, data: raw0 }, golden.width, golden.height).data
  const ts = await adapter.generate({
    image: { width: golden.width, height: golden.height, data },
    width: golden.width,
    height: golden.height,
    paletteId: golden.brand,
    maxColors: golden.maxColors,
    mode: 'pixel',
    transparentBackground: true,
    background: golden.background,
  })
  const mismatches: GoldenDiff['firstMismatches'] = []
  let cellMismatches = 0
  let maxDeltaDiff = 0
  // 用與 TS 相同的 match 流程取得 deltas（adapter 不輸出逐格 ΔE）
  const { matchImage } = await import('./match.ts')
  const { hexToRgb } = await import('./color.ts')
  const raw = matchImage({ width: golden.width, height: golden.height, data }, loadPalettes(repoRoot)(golden.brand), {
    maxColors: golden.maxColors,
    background: hexToRgb(golden.background),
  })
  golden.cells.forEach((code, i) => {
    if (code !== ts.cells[i]) {
      cellMismatches++
      if (mismatches.length < 10) mismatches.push({ index: i, python: code, ts: ts.cells[i] ?? null })
    }
    const p = golden.deltaE00[i]
    const t = raw.deltas[i]
    if (p != null && t != null) maxDeltaDiff = Math.max(maxDeltaDiff, Math.abs(p - t))
  })
  const materialsEqual =
    ts.materials.length === golden.materials.length &&
    ts.materials.every((m, i) => {
      const g = golden.materials[i]!
      return g.code === m.code && g.count === m.count && g.referenceHex === m.referenceHex
    })
  const gm = golden.metrics
  const tm = ts.metrics
  const metricsEqual =
    gm.totalBeads === tm.totalBeads &&
    gm.emptyCells === tm.emptyCells &&
    gm.usedColors === tm.usedColors &&
    close(gm.meanDeltaE00, tm.meanDeltaE00 ?? NaN) &&
    close(gm.maxDeltaE00, tm.maxDeltaE00 ?? NaN)
  return {
    fixture: golden.fixture,
    brand: golden.brand,
    size: sw === golden.width && sh === golden.height ? `${golden.width}×${golden.height}` : `${sw}×${sh}→${golden.width}×${golden.height}`,
    cells: golden.cells.length,
    cellMismatches,
    firstMismatches: mismatches,
    maxDeltaDiff,
    materialsEqual,
    metricsEqual,
    ts,
    python: golden,
  }
}
