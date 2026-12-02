import { GRID_LARGE_MAX, GRID_PARITY_MAX, gridSize, hexToRgb, matchImage, matchImageLarge, resizeLanczosRgba, rgbToHex, type EngineColor } from '@ymzz/bead-engine-adapter'

export interface GenerateSettings {
  brandId: string
  /** 0 表示依比例 */
  width: number
  height: number
  maxColors: number
  background: string
  /** 原圖像素座標的裁切框；省略＝整張 */
  crop?: import('./crop.ts').Crop
}

export type Stage = 'reading' | 'decoding' | 'resizing' | 'matching'

export interface PipelineResult {
  brandId: string
  width: number
  height: number
  sourceWidth: number
  sourceHeight: number
  cells: Array<string | null>
  /** 本色卡全部色號 → 參考色，編輯器換色時用 */
  palette: Array<{ code: string; name: string; hex: string }>
  materials: Array<{ code: string; count: number; referenceHex: string }>
  metrics: { totalBeads: number; emptyCells: number; usedColors: number; meanDeltaE00?: number; maxDeltaE00?: number }
}

/** 純函式管線（Worker 與 Node 測試共用）：RGBA 原圖 → LANCZOS 縮放 → CIEDE2000 匹配。 */
export function runPipeline(
  source: { width: number; height: number; data: Uint8Array | Uint8ClampedArray },
  settings: GenerateSettings,
  palette: EngineColor[],
  onStage: (stage: Stage) => void = () => {},
  signal?: AbortSignal,
): PipelineResult {
  const size = gridSize(source.width, source.height, settings.width, settings.height, GRID_LARGE_MAX)
  onStage('resizing')
  const resized = resizeLanczosRgba(source, size.width, size.height)
  signal?.throwIfAborted()
  onStage('matching')
  // ≤ 300×300：與 Python 逐格對照過的路徑；更大的圖用不建立逐像素陣列的大圖路徑
  const match = size.width > GRID_PARITY_MAX || size.height > GRID_PARITY_MAX ? matchImageLarge : matchImage
  const result = match(resized, palette, {
    maxColors: settings.maxColors,
    background: hexToRgb(settings.background),
    ...(signal ? { signal } : {}),
  })
  return {
    brandId: settings.brandId,
    width: size.width,
    height: size.height,
    sourceWidth: source.width,
    sourceHeight: source.height,
    cells: result.cells,
    palette: palette.map((c) => ({ code: c.code, name: c.name, hex: rgbToHex(c.rgb) })),
    materials: result.materials,
    metrics: result.metrics,
  }
}
