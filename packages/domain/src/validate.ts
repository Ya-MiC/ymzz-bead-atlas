import {
  type Palette,
  GRID_MAX,
  GRID_MIN,
  PROJECT_SCHEMA_VERSION,
  type BeadProject,
  type PartGroup,
  type PressProfile,
} from './types.ts'

export interface ValidationIssue {
  path: string
  message: string
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; issues: ValidationIssue[] }

const HEX = /^#[0-9A-Fa-f]{6}$/
// ISO 8601 with time and zone, e.g. 2026-11-30T07:00:00.000Z or +09:00
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/
const ROLES = new Set(['body', 'base', 'decoration', 'connector', 'other'])
const SHAPES = new Set(['cylinder', 'square', 'other'])
const PRESS_MODES = new Set(['unfused', 'standard-paper', 'more-fused', 'foil-look-preview', 'towel-look-preview', 'custom-measured'])
const PRESS_SOURCES = new Set(['official-guidance', 'user-measured', 'community-sample', 'visual-estimate'])
const CONFIDENCE = new Set(['low', 'medium', 'high'])

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isLab = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)

/** 與 JSON Schema 的 additionalProperties:false 對齊：未知欄位視為錯誤，避免靜默丟資料。 */
function rejectUnknown(rec: Rec, allowed: readonly string[], path: string, issues: ValidationIssue[]): void {
  for (const key of Object.keys(rec)) if (!allowed.includes(key)) issues.push({ path: `${path}/${key}`, message: 'unknown property' })
}
const GROUP_KEYS = ['id', 'name', 'role', 'material', 'paletteId', 'gridWidth', 'gridHeight', 'cells', 'zIndex', 'assemblyOrder', 'notes'] as const
const MATERIAL_KEYS = ['brandId', 'seriesId', 'beadDiameterMm', 'beadShape', 'pegboardSystemId', 'unitPerPack'] as const
const PROJECT_KEYS = ['schemaVersion', 'id', 'title', 'createdAt', 'updatedAt', 'sourceAssetId', 'partGroups', 'pressProfileId', 'customPaletteIds', 'history'] as const
const PRESS_KEYS = ['id', 'name', 'mode', 'fusionRatio', 'holeRetention', 'flattening', 'gapClosure', 'surfaceGloss', 'surfaceRoughness', 'colorShiftLab', 'source', 'confidence'] as const
const PALETTE_KEYS = ['id', 'brandId', 'seriesId', 'version', 'source', 'license', 'colors'] as const
const COLOR_KEYS = ['code', 'name', 'hex', 'lab', 'source', 'confidence'] as const
const HISTORY_KEYS = ['id', 'label', 'createdAt'] as const

function checkGroup(g: unknown, path: string, issues: ValidationIssue[]): void {
  const add = (p: string, message: string): void => {
    issues.push({ path: `${path}${p}`, message })
  }
  if (!isRec(g)) return add('', 'must be an object')
  rejectUnknown(g, GROUP_KEYS, path, issues)
  if (!isNonEmptyString(g.id)) add('/id', 'must be a non-empty string')
  if (typeof g.name !== 'string') add('/name', 'must be a string')
  if (!ROLES.has(g.role as string)) add('/role', 'invalid role')
  if (!isNonEmptyString(g.paletteId)) add('/paletteId', 'must be a non-empty string')
  const m = g.material
  if (!isRec(m)) add('/material', 'must be an object')
  else {
    rejectUnknown(m, MATERIAL_KEYS, `${path}/material`, issues)
    if (!isNonEmptyString(m.brandId)) add('/material/brandId', 'must be a non-empty string')
    if (!isNonEmptyString(m.seriesId)) add('/material/seriesId', 'must be a non-empty string')
    if (!isFiniteNum(m.beadDiameterMm) || m.beadDiameterMm <= 0 || m.beadDiameterMm > 20)
      add('/material/beadDiameterMm', 'must be a number in (0, 20]')
    if (!SHAPES.has(m.beadShape as string)) add('/material/beadShape', 'invalid shape')
    if (!isNonEmptyString(m.pegboardSystemId)) add('/material/pegboardSystemId', 'must be a non-empty string')
    if (!(m.unitPerPack === null || (isInt(m.unitPerPack) && m.unitPerPack >= 1)))
      add('/material/unitPerPack', 'must be null or an integer >= 1')
  }
  const wOk = isInt(g.gridWidth) && g.gridWidth >= GRID_MIN && g.gridWidth <= GRID_MAX
  const hOk = isInt(g.gridHeight) && g.gridHeight >= GRID_MIN && g.gridHeight <= GRID_MAX
  if (!wOk) add('/gridWidth', `must be an integer in [${GRID_MIN}, ${GRID_MAX}]`)
  if (!hOk) add('/gridHeight', `must be an integer in [${GRID_MIN}, ${GRID_MAX}]`)
  if (!Array.isArray(g.cells)) add('/cells', 'must be an array')
  else {
    if (wOk && hOk && g.cells.length !== (g.gridWidth as number) * (g.gridHeight as number))
      add('/cells', 'length must equal gridWidth × gridHeight')
    const bad = g.cells.findIndex((c) => !(c === null || isNonEmptyString(c)))
    if (bad >= 0) add(`/cells/${bad}`, 'must be null or a non-empty string')
  }
  if (!isInt(g.zIndex)) add('/zIndex', 'must be an integer')
  if (!isInt(g.assemblyOrder) || g.assemblyOrder < 0) add('/assemblyOrder', 'must be an integer >= 0')
  if (g.notes !== undefined && typeof g.notes !== 'string') add('/notes', 'must be a string')
}

export function validateProject(input: unknown): ValidationResult<BeadProject> {
  const issues: ValidationIssue[] = []
  const add = (path: string, message: string): void => {
    issues.push({ path, message })
  }
  if (!isRec(input)) return { ok: false, issues: [{ path: '', message: 'must be an object' }] }
  const p = input
  rejectUnknown(p, PROJECT_KEYS, '', issues)
  if (p.schemaVersion !== PROJECT_SCHEMA_VERSION) add('/schemaVersion', `must be ${PROJECT_SCHEMA_VERSION}`)
  if (!isNonEmptyString(p.id)) add('/id', 'must be a non-empty string')
  if (typeof p.title !== 'string') add('/title', 'must be a string')
  for (const k of ['createdAt', 'updatedAt'] as const)
    if (typeof p[k] !== 'string' || !ISO_DATETIME.test(p[k] as string)) add(`/${k}`, 'must be an ISO 8601 date-time')
  if (p.sourceAssetId !== undefined && !isNonEmptyString(p.sourceAssetId)) add('/sourceAssetId', 'must be a non-empty string')
  if (!isNonEmptyString(p.pressProfileId)) add('/pressProfileId', 'must be a non-empty string')
  if (!Array.isArray(p.customPaletteIds) || !p.customPaletteIds.every(isNonEmptyString))
    add('/customPaletteIds', 'must be an array of non-empty strings')
  if (!Array.isArray(p.history)) add('/history', 'must be an array')
  else
    p.history.forEach((h, i) => {
      if (isRec(h)) rejectUnknown(h, HISTORY_KEYS, `/history/${i}`, issues)
      if (!isRec(h) || !isNonEmptyString(h.id) || typeof h.label !== 'string' || typeof h.createdAt !== 'string' || !ISO_DATETIME.test(h.createdAt))
        add(`/history/${i}`, 'must be {id, label, createdAt(ISO)}')
    })
  if (!Array.isArray(p.partGroups) || p.partGroups.length < 1) add('/partGroups', 'must be a non-empty array')
  else {
    const seen = new Set<string>()
    p.partGroups.forEach((g, i) => {
      checkGroup(g, `/partGroups/${i}`, issues)
      if (isRec(g) && typeof g.id === 'string') {
        if (seen.has(g.id)) add(`/partGroups/${i}/id`, 'duplicate group id')
        seen.add(g.id)
      }
    })
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: p as unknown as BeadProject }
}

export function validatePartGroup(input: unknown): ValidationResult<PartGroup> {
  const issues: ValidationIssue[] = []
  checkGroup(input, '', issues)
  return issues.length ? { ok: false, issues } : { ok: true, value: input as PartGroup }
}

export function validatePressProfile(input: unknown): ValidationResult<PressProfile> {
  const issues: ValidationIssue[] = []
  const add = (path: string, message: string): void => {
    issues.push({ path, message })
  }
  if (!isRec(input)) return { ok: false, issues: [{ path: '', message: 'must be an object' }] }
  const p = input
  rejectUnknown(p, PRESS_KEYS, '', issues)
  if (!isNonEmptyString(p.id)) add('/id', 'must be a non-empty string')
  if (typeof p.name !== 'string') add('/name', 'must be a string')
  if (!PRESS_MODES.has(p.mode as string)) add('/mode', 'invalid mode')
  for (const k of ['fusionRatio', 'holeRetention', 'flattening', 'gapClosure', 'surfaceGloss', 'surfaceRoughness'])
    if (!isFiniteNum(p[k]) || (p[k] as number) < 0 || (p[k] as number) > 1) add(`/${k}`, 'must be a number in [0, 1]')
  if (p.colorShiftLab !== undefined && !isLab(p.colorShiftLab)) add('/colorShiftLab', 'must be [L, a, b]')
  if (!PRESS_SOURCES.has(p.source as string)) add('/source', 'invalid source')
  if (!CONFIDENCE.has(p.confidence as string)) add('/confidence', 'invalid confidence')
  return issues.length ? { ok: false, issues } : { ok: true, value: p as unknown as PressProfile }
}

const COLOR_CONFIDENCE = new Set(['manufacturer', 'community-measured', 'user-measured', 'estimated'])

export function validatePalette(input: unknown): ValidationResult<Palette> {
  const issues: ValidationIssue[] = []
  const add = (path: string, message: string): void => {
    issues.push({ path, message })
  }
  if (!isRec(input)) return { ok: false, issues: [{ path: '', message: 'must be an object' }] }
  rejectUnknown(input, PALETTE_KEYS, '', issues)
  for (const k of ['id', 'brandId', 'seriesId', 'version', 'source', 'license'])
    if (!isNonEmptyString(input[k])) add(`/${k}`, 'must be a non-empty string')
  if (!Array.isArray(input.colors) || input.colors.length < 1) add('/colors', 'must be a non-empty array')
  else {
    const seen = new Set<string>()
    input.colors.forEach((c, i) => {
      const at = `/colors/${i}`
      if (!isRec(c)) return add(at, 'must be an object')
      rejectUnknown(c, COLOR_KEYS, at, issues)
      if (!isNonEmptyString(c.code)) add(`${at}/code`, 'must be a non-empty string')
      else if (seen.has(c.code)) add(`${at}/code`, 'duplicate colour code')
      else seen.add(c.code)
      if (typeof c.name !== 'string') add(`${at}/name`, 'must be a string')
      if (typeof c.hex !== 'string' || !HEX.test(c.hex)) add(`${at}/hex`, 'must be #RRGGBB')
      if (c.lab !== undefined && !isLab(c.lab)) add(`${at}/lab`, 'must be [L, a, b]')
      if (!isNonEmptyString(c.source)) add(`${at}/source`, 'must be a non-empty string')
      if (!COLOR_CONFIDENCE.has(c.confidence as string)) add(`${at}/confidence`, 'invalid confidence')
    })
  }
  return issues.length ? { ok: false, issues } : { ok: true, value: input as unknown as Palette }
}
