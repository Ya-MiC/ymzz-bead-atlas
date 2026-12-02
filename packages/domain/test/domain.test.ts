import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import Ajv2020 from 'ajv/dist/2020.js'
import {
  migrateProject,
  parseProject,
  serializeProject,
  validatePalette,
  validatePartGroup,
  validateProject,
  validatePressProfile,
  type BeadProject,
} from '../src/index.ts'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const readJson = (rel: string): unknown => JSON.parse(readFileSync(root + rel, 'utf8'))
const fixture = () => readJson('packages/domain/test/fixtures/multi-part.project.json') as BeadProject

const ajv = new Ajv2020({ allErrors: true, strict: true })
for (const name of ['part-group', 'press-profile', 'palette', 'project'])
  ajv.addSchema(readJson(`schemas/${name}.schema.json`) as object)
const schemaCheck = (name: string, data: unknown) =>
  ajv.validate(`https://github.com/Ya-MiC/ymzz-bead-atlas/schemas/${name}.schema.json`, data)

const clone = <T>(v: T): T => structuredClone(v)

describe('project fixture', () => {
  it('passes both the TS validator and the JSON Schema', () => {
    const project = fixture()
    expect(validateProject(project)).toEqual({ ok: true, value: project })
    expect(schemaCheck('project', project)).toBe(true)
  })

  it('keeps several part groups with different bead diameters', () => {
    const project = fixture()
    const diameters = project.partGroups.map((g) => g.material.beadDiameterMm)
    expect(diameters).toEqual([5, 2.6])
  })

  it('round-trips through serialize/parse without loss', () => {
    const project = fixture()
    const text = serializeProject(project)
    expect(text.endsWith('\n')).toBe(true)
    const parsed = parseProject(text)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.value).toEqual(project)
  })
})

type Mutation = [label: string, mutate: (p: any) => void]
const invalid: Mutation[] = [
  ['wrong schemaVersion', (p) => (p.schemaVersion = 2)],
  ['missing id', (p) => delete p.id],
  ['bad createdAt', (p) => (p.createdAt = '2026-11-30')],
  ['no groups', (p) => (p.partGroups = [])],
  ['empty-string cell', (p) => (p.partGroups[0].cells[0] = '')],
  ['grid too wide', (p) => (p.partGroups[0].gridWidth = 2049)],
  ['non-integer grid', (p) => (p.partGroups[0].gridHeight = 1.5)],
  ['diameter zero', (p) => (p.partGroups[0].material.beadDiameterMm = 0)],
  ['diameter > 20', (p) => (p.partGroups[0].material.beadDiameterMm = 25)],
  ['bad role', (p) => (p.partGroups[0].role = 'hat')],
  ['bad shape', (p) => (p.partGroups[0].material.beadShape = 'round')],
  ['unitPerPack 0', (p) => (p.partGroups[0].material.unitPerPack = 0)],
  ['unknown top-level key', (p) => (p.extra = 1)],
  ['unknown material key', (p) => (p.partGroups[0].material.colour = 'red')],
  ['bad history entry', (p) => (p.history[0].createdAt = 'yesterday')],
]
const tsOnly: Mutation[] = [
  ['duplicate group id', (p) => (p.partGroups[1].id = 'body')],
  ['cells length mismatch', (p) => p.partGroups[0].cells.pop()],
]

describe('invalid projects', () => {
  it.each(invalid)('rejects %s in both TS validator and JSON Schema', (_label, mutate) => {
    const p = clone(fixture())
    mutate(p)
    expect(validateProject(p).ok).toBe(false)
    expect(schemaCheck('project', p)).toBe(false)
  })
  it.each(tsOnly)('rejects %s (TS-only rule documented in $comment)', (_label, mutate) => {
    const p = clone(fixture())
    mutate(p)
    expect(validateProject(p).ok).toBe(false)
  })
  it('reports a path for each issue', () => {
    const p = clone(fixture()) as any
    p.partGroups[0].material.beadDiameterMm = -1
    const r = validateProject(p)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.issues.map((i) => i.path)).toContain('/partGroups/0/material/beadDiameterMm')
  })
})

describe('migration', () => {
  it('refuses projects from a newer schema version with a clear message', () => {
    const p = { ...fixture(), schemaVersion: 9 }
    const r = migrateProject(p)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.issues[0]?.message).toMatch(/newer version/)
  })
  it('returns an error (not a throw) for broken JSON', () => {
    const r = parseProject('{"schemaVersion":')
    expect(r.ok).toBe(false)
  })
  it('serializeProject throws on invalid input instead of writing it', () => {
    const p = clone(fixture()) as any
    p.partGroups = []
    expect(() => serializeProject(p)).toThrow(/invalid project/)
  })
})

describe('part group, press profile, palette', () => {
  it('validates a part group on its own', () => {
    const g = fixture().partGroups[0]
    expect(validatePartGroup(g).ok).toBe(true)
    expect(schemaCheck('part-group', g)).toBe(true)
  })
  const press = {
    id: 'standard-paper', name: '標準熨燙紙', mode: 'standard-paper',
    fusionRatio: 0.5, holeRetention: 0.6, flattening: 0.3, gapClosure: 0.4, surfaceGloss: 0.2, surfaceRoughness: 0.3,
    source: 'visual-estimate', confidence: 'low',
  }
  it('accepts a visual-estimate press profile and rejects out-of-range ratios', () => {
    expect(validatePressProfile(press).ok).toBe(true)
    expect(schemaCheck('press-profile', press)).toBe(true)
    const bad = { ...press, fusionRatio: 1.2 }
    expect(validatePressProfile(bad).ok).toBe(false)
    expect(schemaCheck('press-profile', bad)).toBe(false)
  })
  const palette = {
    id: 'mard@f97ff42', brandId: 'mard', seriesId: 'mard-5mm', version: 'f97ff42', source: 'maxcleme/beadcolors', license: 'MIT',
    colors: [{ code: 'A01', name: 'White', hex: '#EAEEF3', source: 'maxcleme/beadcolors', confidence: 'community-measured' }],
  }
  it('accepts a palette and rejects bad hex in both validators', () => {
    expect(validatePalette(palette).ok).toBe(true)
    expect(schemaCheck('palette', palette)).toBe(true)
    const bad = clone(palette)
    bad.colors[0]!.hex = 'EAEEF3'
    expect(validatePalette(bad).ok).toBe(false)
    expect(schemaCheck('palette', bad)).toBe(false)
  })
  it('rejects duplicate colour codes (TS-only rule)', () => {
    const dup = clone(palette)
    dup.colors.push({ ...dup.colors[0]! })
    expect(validatePalette(dup).ok).toBe(false)
  })
})
