import { parsePaletteCsv, type EngineColor } from '@ymzz/bead-engine-adapter'
import registry from '../../../../scripts/brands.json'

export interface BrandInfo {
  id: string
  name: string
  display: string
  file: string
  bead_mm: number
  family: string
}

export const BRANDS: BrandInfo[] = (registry as { brands: BrandInfo[] }).brands
export const PALETTE_SOURCE = { source: (registry as { data_source: string }).data_source, commit: (registry as { data_commit: string }).data_commit }

// 每個品牌色卡按需載入（Vite 會拆成獨立 chunk）
const loaders = import.meta.glob<string>('../../../../scripts/data/*.csv', { query: '?raw', import: 'default' })
const cache = new Map<string, EngineColor[]>()

export function brandById(id: string): BrandInfo {
  const brand = BRANDS.find((b) => b.id === id)
  if (!brand) throw new Error('未知品牌：' + id)
  return brand
}

export async function loadPalette(brandId: string): Promise<EngineColor[]> {
  const hit = cache.get(brandId)
  if (hit) return hit
  const brand = brandById(brandId)
  const key = Object.keys(loaders).find((k) => k.endsWith('/' + brand.file))
  if (!key) throw new Error('找不到色卡檔：' + brand.file)
  const palette = parsePaletteCsv(await loaders[key]!())
  cache.set(brandId, palette)
  return palette
}
