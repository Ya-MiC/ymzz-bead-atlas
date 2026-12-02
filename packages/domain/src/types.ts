// Beads, Yours 領域型別（規格 §27.6 起始契約，加上範圍約束與版本號）。
// 與 schemas/*.schema.json 一一對應；改這裡必須同步改 schema 並更新測試。

export type BrandId = string
export type SeriesId = string
export type PaletteId = string
export type GroupId = string
export type ProjectId = string
/** 色號；null 表示空背景，不放豆。色號的品牌／系列範圍由所屬 PartGroup 的 paletteId 決定。 */
export type CellCode = string | null

export const PROJECT_SCHEMA_VERSION = 1 as const
export const GRID_MIN = 1
/** 領域模型的上限。Python 引擎仍是 300；網頁版放寬到 2048（見 docs/BEAD_SIZES.md）。 */
export const GRID_MAX = 2048

export type BeadShape = 'cylinder' | 'square' | 'other'

export interface PhysicalMaterialSpec {
  brandId: BrandId
  seriesId: SeriesId
  /** 實際珠徑（mm），必須來自可驗證的品牌／系列資料，不可由品牌名猜測。範圍 (0, 20]。 */
  beadDiameterMm: number
  beadShape: BeadShape
  pegboardSystemId: string
  unitPerPack: number | null
}

export type ColorConfidence = 'manufacturer' | 'community-measured' | 'user-measured' | 'estimated'

export interface PaletteColor {
  code: string
  name: string
  /** #RRGGBB */
  hex: string
  lab?: [number, number, number]
  source: string
  confidence: ColorConfidence
}

export interface Palette {
  id: PaletteId
  brandId: BrandId
  seriesId: SeriesId
  version: string
  source: string
  license: string
  colors: PaletteColor[]
}

export type PartRole = 'body' | 'base' | 'decoration' | 'connector' | 'other'

export interface PartGroup {
  id: GroupId
  name: string
  role: PartRole
  material: PhysicalMaterialSpec
  paletteId: PaletteId
  gridWidth: number
  gridHeight: number
  /** 長度必須等於 gridWidth × gridHeight，列優先（row-major）。 */
  cells: CellCode[]
  zIndex: number
  assemblyOrder: number
  notes?: string
}

export type PressMode =
  | 'unfused'
  | 'standard-paper'
  | 'more-fused'
  | 'foil-look-preview'
  | 'towel-look-preview'
  | 'custom-measured'

export type PressSource = 'official-guidance' | 'user-measured' | 'community-sample' | 'visual-estimate'

export interface PressProfile {
  id: string
  name: string
  mode: PressMode
  /** 以下比例皆在 [0, 1]。 */
  fusionRatio: number
  holeRetention: number
  flattening: number
  gapClosure: number
  surfaceGloss: number
  surfaceRoughness: number
  colorShiftLab?: [number, number, number]
  source: PressSource
  confidence: 'low' | 'medium' | 'high'
}

export interface HistoryEntry {
  id: string
  label: string
  createdAt: string
}

export interface BeadProject {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION
  id: ProjectId
  title: string
  createdAt: string
  updatedAt: string
  sourceAssetId?: string
  partGroups: PartGroup[]
  pressProfileId: string
  customPaletteIds: PaletteId[]
  history: HistoryEntry[]
}
