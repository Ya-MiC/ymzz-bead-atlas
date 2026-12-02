/**
 * 拼豆尺寸預設（格數）。資料來源與查證見 docs/BEAD_SIZES.md。
 * 規則：品牌宣稱的「大板」不是尺寸，要看豆徑＋可用釘數；2.6mm 小豆板有 50／52／57 三種釘距，不能互拼。
 */
export interface SizePreset {
  id: string
  label: string
  width: number
  height: number
  group: 'standard5' | 'mini26' | 'art' | 'digital'
  /** 這個尺寸是否對應一塊真實存在的底板 */
  physicalBoard: boolean
  note: string
}

export const SIZE_GROUPS: Record<SizePreset['group'], string> = {
  standard5: '5 mm 标准豆（底板 29×29）',
  mini26: '2.6 mm 迷你豆',
  art: '大幅作品（多块底板拼接）',
  digital: '数码大图（只看、不实拼）',
}

export const SIZE_PRESETS: readonly SizePreset[] = [
  { id: 's14', label: '14×14 小方板', width: 14, height: 14, group: 'standard5', physicalBoard: true, note: '5 mm 小方板，约 7 cm；挂件、字母' },
  { id: 's29', label: '29×29 大方板', width: 29, height: 29, group: 'standard5', physicalBoard: true, note: 'Perler／Hama／MARD 5 mm 大方板，841 钉，约 14.5 cm' },
  { id: 's58', label: '58×58（2×2 块 29）', width: 58, height: 58, group: 'standard5', physicalBoard: false, note: '4 块 29×29 拼成，约 29 cm' },
  { id: 's87', label: '87×87（3×3 块 29）', width: 87, height: 87, group: 'standard5', physicalBoard: false, note: '9 块 29×29 拼成，约 43.5 cm' },
  { id: 'm50', label: '50×50 迷你（Artkal）', width: 50, height: 50, group: 'mini26', physicalBoard: true, note: '2.6 mm，约 13 cm；与 52 钉距不同，不能互拼' },
  { id: 'm52', label: '52×52 迷你（MARD）', width: 52, height: 52, group: 'mini26', physicalBoard: true, note: '2.6 mm，约 13.5 cm；国内最常见的小豆板' },
  { id: 'm57', label: '57×57 迷你（Hama／Perler）', width: 57, height: 57, group: 'mini26', physicalBoard: true, note: '2.5／2.6 mm，约 15 cm；不同品牌钉距略有差异' },
  { id: 'm78', label: '78×78 迷你', width: 78, height: 78, group: 'mini26', physicalBoard: true, note: '2.6 mm，约 20 cm；国内小豆中板' },
  { id: 'm104', label: '104×104 迷你', width: 104, height: 104, group: 'mini26', physicalBoard: true, note: '2.6 mm，约 27 cm；国内小豆大板' },
  { id: 'a128', label: '128×128', width: 128, height: 128, group: 'art', physicalBoard: false, note: '多块底板拼接，2.6 mm 约 33 cm，5 mm 约 64 cm' },
  { id: 'a256', label: '256×256', width: 256, height: 256, group: 'art', physicalBoard: false, note: '大型拼接作品；2.6 mm 约 67 cm，5 mm 约 1.3 m' },
  { id: 'd512', label: '512×512', width: 512, height: 512, group: 'digital', physicalBoard: false, note: '26 万颗；主要用来看图纸' },
  { id: 'd1024', label: '1024×1024', width: 1024, height: 1024, group: 'digital', physicalBoard: false, note: '105 万颗；数码展示' },
  { id: 'd2048', label: '2048×2048', width: 2048, height: 2048, group: 'digital', physicalBoard: false, note: '419 万颗；上限。5 mm 约 10 m，不可能实拼' },
]

export const SIZE_MIN = 1
export const SIZE_MAX = 2048
export const SIZE_DEFAULT_WIDTH = 48

export const findPreset = (id: string): SizePreset | undefined => SIZE_PRESETS.find((p) => p.id === id)

/** 成品尺寸（厘米）＝ 格数 × 豆径(mm) / 10。不含熨烫後 2–5% 的收縮。 */
export function physicalCm(cells: number, beadMm: number): number {
  return (cells * beadMm) / 10
}

/** 5 mm 豆需要幾塊 29×29 底板拼出 width×height（向上取整）。 */
export function boardCount(width: number, height: number, boardSize = 29): { cols: number; rows: number; total: number } {
  const cols = Math.ceil(width / boardSize)
  const rows = Math.ceil(height / boardSize)
  return { cols, rows, total: cols * rows }
}

export function clampSize(n: number): number {
  if (!Number.isFinite(n)) return SIZE_MIN
  return Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(n)))
}

/** 每條邊的格數對應的記憶體與繪製提醒，顯示在尺寸旁。 */
export function sizeWarning(width: number, height: number): string {
  const n = width * height
  if (n > 1_000_000) return `${(n / 1e6).toFixed(1)} 百万颗：生成需要数秒到数十秒；只适合在屏幕上查看，不建议编辑或保存`
  if (n > 90_000) return '超过 300×300：网页版的 TypeScript 引擎直接处理，没有 Python 对照；生成较慢'
  return ''
}
