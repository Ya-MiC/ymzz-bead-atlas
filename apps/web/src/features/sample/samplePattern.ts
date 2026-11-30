import { LocalTsAdapter, parsePaletteCsv, type GeneratePatternResult } from '@ymzz/bead-engine-adapter'
import mardCsv from '../../../../../scripts/data/mard.csv?raw'

/** 內建示例圖（程式繪製，無外部素材）：16×16 的小花。 */
export function sampleImage(size = 16): { width: number; height: number; data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(size * size * 4)
  const c = (size - 1) / 2
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const dx = x - c
      const dy = y - c
      const r = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx)
      const petal = 5.2 + 1.8 * Math.cos(5 * angle)
      let rgba: [number, number, number, number] = [0, 0, 0, 0]
      if (r < 2.2) rgba = [250, 200, 60, 255]
      else if (r < petal) rgba = [236, 120, 150, 255]
      else if (y > c + 3 && Math.abs(dx) < 0.8) rgba = [90, 150, 80, 255]
      data.set(rgba, i)
    }
  return { width: size, height: size, data }
}

export async function generateSample(signal?: AbortSignal): Promise<GeneratePatternResult & { hex: Map<string, string> }> {
  const palette = parsePaletteCsv(mardCsv)
  const adapter = new LocalTsAdapter(() => palette)
  const image = sampleImage()
  const result = await adapter.generate(
    { image, width: image.width, height: image.height, paletteId: 'mard', maxColors: 6, mode: 'pixel', transparentBackground: true },
    signal,
  )
  return { ...result, hex: new Map(result.materials.map((m) => [m.code, m.referenceHex])) }
}
