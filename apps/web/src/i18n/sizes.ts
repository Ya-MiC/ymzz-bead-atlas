import type { Locale } from './index.ts'
import { SIZE_GROUPS, SIZE_PRESETS, type SizePreset } from '../engine/sizes.ts'

/** 尺寸預設的繁中／英文名稱與說明（簡中是 engine/sizes.ts 本身，事實來源見 docs/BEAD_SIZES.md）。 */
const GROUPS: Record<'zh-Hant' | 'en', Record<SizePreset['group'], string>> = {
  'zh-Hant': { standard5: '5 mm 標準豆（底板 29×29）', mini26: '2.6 mm 迷你豆', art: '大幅作品（多塊底板拼接）', digital: '數位大圖（只看、不實拼）' },
  en: { standard5: '5 mm midi beads (29×29 board)', mini26: '2.6 mm mini beads', art: 'Large pieces (several boards)', digital: 'Digital only (view, not build)' },
}

const PRESETS: Record<'zh-Hant' | 'en', Record<string, [string, string]>> = {
  'zh-Hant': {
    s14: ['14×14 小方板', '5 mm 小方板，約 7 cm；吊飾、字母'],
    s29: ['29×29 大方板', 'Perler／Hama／MARD 5 mm 大方板，841 釘，約 14.5 cm'],
    s58: ['58×58（2×2 塊 29）', '4 塊 29×29 拼成，約 29 cm'],
    s87: ['87×87（3×3 塊 29）', '9 塊 29×29 拼成，約 43.5 cm'],
    m50: ['50×50 迷你（Artkal）', '2.6 mm，約 13 cm；與 52 釘距不同，不能互拼'],
    m52: ['52×52 迷你（MARD）', '2.6 mm，約 13.5 cm；國內最常見的小豆板'],
    m57: ['57×57 迷你（Hama／Perler）', '2.5／2.6 mm，約 15 cm；不同品牌釘距略有差異'],
    m78: ['78×78 迷你', '2.6 mm，約 20 cm；國內小豆中板'],
    m104: ['104×104 迷你', '2.6 mm，約 27 cm；國內小豆大板'],
    a128: ['128×128', '多塊底板拼接，2.6 mm 約 33 cm，5 mm 約 64 cm'],
    a256: ['256×256', '大型拼接作品；2.6 mm 約 67 cm，5 mm 約 1.3 m'],
    d512: ['512×512', '26 萬顆；主要用來看圖紙'],
    d1024: ['1024×1024', '105 萬顆；數位展示'],
    d2048: ['2048×2048', '419 萬顆；上限。5 mm 約 10 m，不可能實拼'],
  },
  en: {
    s14: ['14×14 small square', '5 mm small board, about 7 cm; charms, letters'],
    s29: ['29×29 large square', 'Perler / Hama / MARD 5 mm large board, 841 pegs, about 14.5 cm'],
    s58: ['58×58 (2×2 boards of 29)', 'Four 29×29 boards, about 29 cm'],
    s87: ['87×87 (3×3 boards of 29)', 'Nine 29×29 boards, about 43.5 cm'],
    m50: ['50×50 mini (Artkal)', '2.6 mm, about 13 cm; peg pitch differs from 52, boards do not mix'],
    m52: ['52×52 mini (MARD)', '2.6 mm, about 13.5 cm; the most common mini board in China'],
    m57: ['57×57 mini (Hama / Perler)', '2.5 / 2.6 mm, about 15 cm; pitch varies slightly by brand'],
    m78: ['78×78 mini', '2.6 mm, about 20 cm; medium mini board'],
    m104: ['104×104 mini', '2.6 mm, about 27 cm; large mini board'],
    a128: ['128×128', 'Several boards; about 33 cm at 2.6 mm, 64 cm at 5 mm'],
    a256: ['256×256', 'Large joined piece; about 67 cm at 2.6 mm, 1.3 m at 5 mm'],
    d512: ['512×512', '262k beads; mainly for viewing'],
    d1024: ['1024×1024', '1.05 M beads; digital display'],
    d2048: ['2048×2048', '4.19 M beads; the maximum. About 10 m at 5 mm, not buildable'],
  },
}

export function groupLabel(locale: Locale, g: SizePreset['group']): string {
  return locale === 'zh-CN' ? SIZE_GROUPS[g] : GROUPS[locale][g]
}
export function presetLabel(locale: Locale, p: SizePreset): string {
  return locale === 'zh-CN' ? p.label : (PRESETS[locale][p.id]?.[0] ?? p.label)
}
export function presetNote(locale: Locale, p: SizePreset): string {
  return locale === 'zh-CN' ? p.note : (PRESETS[locale][p.id]?.[1] ?? p.note)
}
/** 測試用：每個預設都有繁中與英文 */
export const SIZE_I18N_IDS = { 'zh-Hant': Object.keys(PRESETS['zh-Hant']), en: Object.keys(PRESETS.en), all: SIZE_PRESETS.map((p) => p.id) }
