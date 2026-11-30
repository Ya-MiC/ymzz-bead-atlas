import { hexToRgb, srgbToLab, type Lab, type Rgb } from './color.ts'

export type ColorOrigin = 'official' | 'user'

export interface EngineColor {
  code: string
  name: string
  rgb: Rgb
  origin: ColorOrigin
}

/** 與 convert.py read_palette_csv 相同規則：`代號,名稱,R,G,B[,來源]`，# 開頭與空行略過。 */
export function parsePaletteCsv(text: string): EngineColor[] {
  const entries: EngineColor[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue
    const row = line.split(',')
    if (row.length < 5) throw new Error('色卡資料列不完整：' + line)
    const rgb = [2, 3, 4].map((i) => {
      const cell = row[i]!.trim()
      if (!/^-?\d+$/.test(cell)) throw new Error('色卡 RGB 不是整數：' + row[0])
      return Number(cell)
    }) as [number, number, number]
    if (rgb.some((c) => c < 0 || c > 255)) throw new Error('色卡 RGB 超出範圍：' + row[0])
    entries.push({ code: row[0]!.trim(), name: row[1]!.trim(), rgb, origin: 'official' })
  }
  if (!entries.length) throw new Error('色卡為空')
  return entries
}

/** 與 convert.py apply_overrides 相同：覆寫既有色值；新增色若撞名則取代。 */
export function applyOverrides(
  entries: EngineColor[],
  overrides: Record<string, string>,
  extraColors: Record<string, { hex: string; name?: string }>,
): EngineColor[] {
  let result: EngineColor[] = entries.map((e) =>
    e.code in overrides ? { ...e, rgb: hexToRgb(overrides[e.code]!), origin: 'user' as const } : { ...e },
  )
  const seen = new Set(result.map((e) => e.code))
  for (const [code, value] of Object.entries(extraColors)) {
    const item: EngineColor = { code, name: value.name ?? code, rgb: hexToRgb(value.hex), origin: 'user' }
    if (seen.has(code)) result = result.map((e) => (e.code === code ? item : e))
    else {
      result.push(item)
      seen.add(code)
    }
  }
  return result
}

/** 預先算好 Lab，避免每格重算。 */
export interface PreparedColor extends EngineColor {
  lab: Lab
}
export const prepare = (palette: EngineColor[]): PreparedColor[] => palette.map((c) => ({ ...c, lab: srgbToLab(c.rgb) }))
