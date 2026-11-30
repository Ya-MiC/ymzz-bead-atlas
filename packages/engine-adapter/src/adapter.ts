import { hexToRgb } from './color.ts'
import { matchImage, type RgbaImage } from './match.ts'
import type { EngineColor } from './palette.ts'

// 規格 §27.7：產品領域只依賴這個自有接口，不直接呼叫任何上游函數名。

export type GenerateMode = 'cartoon' | 'detail' | 'photo' | 'line-art' | 'pixel'

export interface GeneratePatternInput {
  /** 已縮放到網格尺寸的 RGBA 影像（縮放由 BY-006 Worker 負責）。 */
  image: RgbaImage
  width: number
  height: number
  paletteId: string
  maxColors: number
  mode: GenerateMode
  transparentBackground: boolean
  /** 半透明像素合成背景，預設 #FFFFFF（與 Python 引擎相同）。 */
  background?: string
}

export interface GeneratePatternResult {
  width: number
  height: number
  /** 色號只在 paletteId 範圍內有意義；null＝空背景。 */
  paletteId: string
  cells: Array<string | null>
  materials: Array<{ paletteId: string; code: string; count: number; referenceHex: string }>
  metrics: { totalBeads: number; emptyCells: number; usedColors: number; meanDeltaE00?: number; maxDeltaE00?: number }
  engine: { name: string; version: string }
}

export interface BeadEngineAdapter {
  generate(input: GeneratePatternInput, signal?: AbortSignal): Promise<GeneratePatternResult>
}

export type PaletteResolver = (paletteId: string) => EngineColor[] | Promise<EngineColor[]>

export const LOCAL_ENGINE = { name: 'ymzz-ts-ciede2000', version: '0.1.1' } as const

/**
 * 自有 TypeScript 引擎（移植自 scripts/convert.py）。目前只支援與 Python 引擎相同的行為：
 * mode 尚未影響結果；transparentBackground=false 時把 alpha 全部視為不透明。
 */
export class LocalTsAdapter implements BeadEngineAdapter {
  private readonly resolvePalette: PaletteResolver
  constructor(resolvePalette: PaletteResolver) {
    this.resolvePalette = resolvePalette
  }

  async generate(input: GeneratePatternInput, signal?: AbortSignal): Promise<GeneratePatternResult> {
    signal?.throwIfAborted()
    const { image, width, height } = input
    if (image.width !== width || image.height !== height)
      throw new Error(`影像尺寸 ${image.width}×${image.height} 與網格 ${width}×${height} 不符；請先縮放`)
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 300 || height > 300)
      throw new Error('網格寬高必須各在 1 與 300 格之間')
    if (!Number.isInteger(input.maxColors) || input.maxColors < 0) throw new Error('maxColors 必須是 ≥ 0 的整數')
    const palette = await this.resolvePalette(input.paletteId)
    signal?.throwIfAborted()
    let source = image
    if (!input.transparentBackground) {
      const data = new Uint8Array(image.data)
      for (let i = 3; i < data.length; i += 4) data[i] = 255
      source = { width, height, data }
    }
    const result = matchImage(source, palette, {
      maxColors: input.maxColors,
      background: hexToRgb(input.background ?? '#FFFFFF'),
      ...(signal ? { signal } : {}),
    })
    return {
      width,
      height,
      paletteId: input.paletteId,
      cells: result.cells,
      materials: result.materials.map((m) => ({ paletteId: input.paletteId, ...m })),
      metrics: result.metrics,
      engine: { ...LOCAL_ENGINE },
    }
  }
}
