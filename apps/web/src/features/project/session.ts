import { PROJECT_SCHEMA_VERSION, type BeadProject, type PartGroup } from '@ymzz/bead-domain'
import { newProjectId } from '@ymzz/bead-local-vault'
import { PatternEditor } from '../../editor/editor.ts'
import { brandById, loadPalette, PALETTE_SOURCE } from '../../engine/palettes.ts'
import { rgbToHex } from '@ymzz/bead-engine-adapter'
import type { PaletteEntry } from '../editor/EditorView.tsx'

/** 一件打開中的作品。editor 保存格子；其餘是寫回 BeadProject 需要的欄位。 */
export interface Session {
  projectId: string
  createdAt: string
  /** 上次存進作品庫時的 updatedAt；從沒存過為 null */
  savedUpdatedAt: string | null
  title: string
  brandId: string
  palette: PaletteEntry[]
  editor: PatternEditor
  sourceAssetId?: string
  history: BeadProject['history']
}

export const paletteIdFor = (brandId: string) => `${brandId}@${PALETTE_SOURCE.commit.slice(0, 7)}`

export function newSession(args: { title: string; brandId: string; width: number; height: number; cells: Array<string | null>; palette: PaletteEntry[]; now?: Date }): Session {
  const now = (args.now ?? new Date()).toISOString()
  return {
    projectId: newProjectId(),
    createdAt: now,
    savedUpdatedAt: null,
    title: args.title,
    brandId: args.brandId,
    palette: args.palette,
    editor: new PatternEditor({ width: args.width, height: args.height, cells: args.cells, hex: new Map(args.palette.map((p) => [p.code, p.hex])) }),
    history: [{ id: 'h-create', label: '从图片生成', createdAt: now }],
  }
}

export function toProject(s: Session): BeadProject {
  const brand = brandById(s.brandId)
  const body: PartGroup = {
    id: 'body',
    name: '主体',
    role: 'body',
    material: {
      brandId: brand.id,
      seriesId: brand.id,
      beadDiameterMm: brand.bead_mm,
      beadShape: 'cylinder',
      pegboardSystemId: `${brand.bead_mm}mm-square-29`,
      unitPerPack: null,
    },
    paletteId: paletteIdFor(brand.id),
    gridWidth: s.editor.width,
    gridHeight: s.editor.height,
    cells: s.editor.getCells().slice(),
    zIndex: 0,
    assemblyOrder: 0,
  }
  const project: BeadProject = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: s.projectId,
    title: s.title.trim() || '未命名作品',
    createdAt: s.createdAt,
    updatedAt: s.savedUpdatedAt ?? s.createdAt,
    partGroups: [body],
    pressProfileId: 'standard-paper',
    customPaletteIds: [],
    history: s.history,
  }
  if (s.sourceAssetId) project.sourceAssetId = s.sourceAssetId
  return project
}

export class UnsupportedProjectError extends Error {}

/** BeadProject → 可編輯的 Session。0.1.1 編輯器只編輯第一個部件。 */
export async function fromProject(p: BeadProject): Promise<Session> {
  const body = p.partGroups[0]
  if (!body) throw new UnsupportedProjectError('作品里没有部件')
  const brandId = body.material.brandId
  brandById(brandId) // 未知品牌會丟錯
  const palette: PaletteEntry[] = (await loadPalette(brandId)).map((c) => ({ code: c.code, name: c.name, hex: rgbToHex(c.rgb) }))
  const known = new Set(palette.map((c) => c.code))
  const unknown = [...new Set(body.cells.filter((c): c is string => c != null && !known.has(c)))]
  if (unknown.length) throw new UnsupportedProjectError(`作品用到当前色卡里没有的色号：${unknown.slice(0, 5).join('、')}`)
  const s: Session = {
    projectId: p.id,
    createdAt: p.createdAt,
    savedUpdatedAt: p.updatedAt,
    title: p.title,
    brandId,
    palette,
    editor: new PatternEditor({ width: body.gridWidth, height: body.gridHeight, cells: body.cells, hex: new Map(palette.map((c) => [c.code, c.hex])) }),
    history: p.history,
  }
  if (p.sourceAssetId) s.sourceAssetId = p.sourceAssetId
  return s
}
