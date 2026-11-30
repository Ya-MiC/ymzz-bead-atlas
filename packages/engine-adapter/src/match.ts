import { deltaE2000, rgbToHex, srgbToLab, type Rgb } from './color.ts'
import { prepare, type EngineColor, type PreparedColor } from './palette.ts'

export const ALPHA_THRESHOLD = 128

/** Python round()：四捨六入五成雙。 */
export function roundHalfEven(x: number): number {
  const r = Math.round(x)
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}

export function nearest(rgb: Rgb, palette: PreparedColor[]): { entry: PreparedColor; delta: number } {
  const source = srgbToLab(rgb)
  let best: PreparedColor | undefined
  let bestDelta = Infinity
  for (const entry of palette) {
    const delta = deltaE2000(source, entry.lab)
    if (best === undefined || delta < bestDelta) {
      best = entry
      bestDelta = delta
    }
  }
  if (!best) throw new Error('色卡為空')
  return { entry: best, delta: bestDelta }
}

/** 與 convert.py choose_candidates 相同：每像素先在全色卡找最近色，取最常用的 maxColors 個（同數量時依首次出現順序）。 */
export function chooseCandidates(pixels: Array<Rgb | null>, palette: PreparedColor[], maxColors: number): PreparedColor[] {
  if (maxColors <= 0 || maxColors >= palette.length) return palette
  const counter = new Map<string, number>()
  const cache = new Map<number, string>()
  for (const pixel of pixels) {
    if (pixel === null) continue
    const key = (pixel[0] << 16) | (pixel[1] << 8) | pixel[2]
    let code = cache.get(key)
    if (code === undefined) {
      code = nearest(pixel, palette).entry.code
      cache.set(key, code)
    }
    counter.set(code, (counter.get(code) ?? 0) + 1)
  }
  // Array.prototype.sort 是穩定排序，與 Counter.most_common 的同分順序一致。
  const selected = [...counter.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxColors).map(([code]) => code)
  const lookup = new Map(palette.map((e) => [e.code, e]))
  const chosen = selected.map((c) => lookup.get(c)).filter((e): e is PreparedColor => e !== undefined)
  return chosen.length ? chosen : palette.slice(0, maxColors)
}

export interface RgbaImage {
  width: number
  height: number
  /** RGBA，列優先，長度 width*height*4 */
  data: Uint8Array | Uint8ClampedArray
}

/** 與 convert.py 相同的透明處理：alpha < 128 → 空格；128–254 → 與背景色合成。 */
export function toPixels(image: RgbaImage, background: Rgb): Array<Rgb | null> {
  const { data, width, height } = image
  if (data.length !== width * height * 4) throw new Error('RGBA 資料長度與尺寸不符')
  const pixels: Array<Rgb | null> = []
  for (let i = 0; i < data.length; i += 4) {
    let red = data[i]!
    let green = data[i + 1]!
    let blue = data[i + 2]!
    const alpha = data[i + 3]!
    if (alpha < ALPHA_THRESHOLD) {
      pixels.push(null)
      continue
    }
    if (alpha < 255) {
      red = roundHalfEven((red * alpha + background[0] * (255 - alpha)) / 255)
      green = roundHalfEven((green * alpha + background[1] * (255 - alpha)) / 255)
      blue = roundHalfEven((blue * alpha + background[2] * (255 - alpha)) / 255)
    }
    pixels.push([red, green, blue])
  }
  return pixels
}

export interface MatchResult {
  width: number
  height: number
  cells: Array<string | null>
  deltas: Array<number | null>
  materials: Array<{ code: string; count: number; referenceHex: string }>
  metrics: { totalBeads: number; emptyCells: number; usedColors: number; meanDeltaE00?: number; maxDeltaE00?: number }
}

export interface MatchOptions {
  maxColors: number
  background: Rgb
  signal?: AbortSignal
}

export function matchImage(image: RgbaImage, palette: EngineColor[], options: MatchOptions): MatchResult {
  const prepared = prepare(palette)
  const pixels = toPixels(image, options.background)
  if (pixels.every((p) => p === null)) throw new Error('圖片所有格都是透明，無法生成圖紙')
  options.signal?.throwIfAborted()
  const candidates = chooseCandidates(pixels, prepared, options.maxColors)
  const cache = new Map<number, { entry: PreparedColor; delta: number }>()
  const cells: Array<string | null> = []
  const deltas: Array<number | null> = []
  const counter = new Map<string, number>()
  for (let index = 0; index < pixels.length; index++) {
    if ((index & 4095) === 0) options.signal?.throwIfAborted()
    const pixel = pixels[index]!
    if (pixel === null) {
      cells.push(null)
      deltas.push(null)
      continue
    }
    const key = (pixel[0] << 16) | (pixel[1] << 8) | pixel[2]
    let hit = cache.get(key)
    if (!hit) {
      hit = nearest(pixel, candidates)
      cache.set(key, hit)
    }
    cells.push(hit.entry.code)
    deltas.push(hit.delta)
    counter.set(hit.entry.code, (counter.get(hit.entry.code) ?? 0) + 1)
  }
  const lookup = new Map(prepared.map((e) => [e.code, e]))
  const materials = [...counter.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([code, count]) => ({ code, count, referenceHex: rgbToHex(lookup.get(code)!.rgb) }))
  const placed = deltas.filter((d): d is number => d !== null)
  const totalBeads = placed.length
  return {
    width: image.width,
    height: image.height,
    cells,
    deltas,
    materials,
    metrics: {
      totalBeads,
      emptyCells: image.width * image.height - totalBeads,
      usedColors: counter.size,
      meanDeltaE00: placed.reduce((s, d) => s + d, 0) / totalBeads,
      maxDeltaE00: placed.reduce((m, d) => Math.max(m, d), -Infinity),
    },
  }
}
