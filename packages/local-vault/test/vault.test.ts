import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import type { BeadProject } from '@ymzz/bead-domain'
import { LocalVault, VaultError } from '../src/index.ts'

const fixture = JSON.parse(readFileSync(new URL('../../domain/test/fixtures/multi-part.project.json', import.meta.url), 'utf8')) as BeadProject
let vault: LocalVault
let n = 0
const tick = () => new Date(Date.UTC(2026, 10, 30, 8, 0, n++))

beforeEach(async () => {
  vault = await LocalVault.open('test-' + Math.random())
})

describe('LocalVault', () => {
  it('saves, lists and reads back a project through validation', async () => {
    const saved = await vault.saveProject(fixture, { now: tick })
    expect(saved.updatedAt).not.toBe(fixture.updatedAt)
    const list = await vault.listProjects()
    expect(list).toEqual([{ id: fixture.id, title: fixture.title, updatedAt: saved.updatedAt, gridWidth: 3, gridHeight: 2, beadCount: 6, brandIds: ['mard', 'hama'] }])
    expect(await vault.getProject(fixture.id)).toEqual(saved)
  })

  it('survives close and reopen (same database name)', async () => {
    const a = await LocalVault.open('persist')
    await a.saveProject(fixture, { now: tick })
    a.close()
    const b = await LocalVault.open('persist')
    expect((await b.getProject(fixture.id)).title).toBe(fixture.title)
  })

  it('rejects invalid projects without writing', async () => {
    const bad = { ...fixture, partGroups: [{ ...fixture.partGroups[0]!, cells: ['A01'] }] }
    await expect(vault.saveProject(bad)).rejects.toMatchObject({ code: 'invalid' })
    expect(await vault.listProjects()).toEqual([])
  })

  it('detects a conflicting save from another tab', async () => {
    const first = await vault.saveProject(fixture, { now: tick })
    await vault.saveProject({ ...first, title: '别的窗口' }, { now: tick })
    await expect(vault.saveProject({ ...first, title: '我' }, { expectedUpdatedAt: first.updatedAt, now: tick })).rejects.toBeInstanceOf(VaultError)
    expect((await vault.getProject(fixture.id)).title).toBe('别的窗口')
  })

  it('lists newest first', async () => {
    await vault.saveProject({ ...fixture, id: 'p-old' }, { now: tick })
    await vault.saveProject({ ...fixture, id: 'p-new' }, { now: tick })
    expect((await vault.listProjects()).map((p) => p.id)).toEqual(['p-new', 'p-old'])
  })

  it('deletes a project together with its assets', async () => {
    await vault.saveProject(fixture, { now: tick })
    const assetId = await vault.putAsset(fixture.id, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }))
    await vault.putAsset('other', new Blob(['x']))
    expect((await vault.getAsset(assetId))?.bytes).toBe(3)
    await vault.deleteProject(fixture.id)
    expect(await vault.listProjects()).toEqual([])
    expect(await vault.getAsset(assetId)).toBeUndefined()
    expect(await vault.listAssets('other')).toHaveLength(1)
  })

  it('reports missing projects', async () => {
    await expect(vault.getProject('missing')).rejects.toMatchObject({ code: 'not-found' })
  })

  it('reports corrupt stored data instead of opening it', async () => {
    const name = 'corrupt-' + Math.random()
    const v = await LocalVault.open(name)
    v.close()
    const raw = await openDB(name, 1)
    await raw.put('projects', { id: 'x', title: 'x', updatedAt: 'z', gridWidth: 1, gridHeight: 1, beadCount: 0, brandIds: [], json: '{"schemaVersion":1,"id":"x"}' })
    raw.close()
    const w = await LocalVault.open(name)
    await expect(w.getProject('x')).rejects.toMatchObject({ code: 'corrupt' })
    await expect((async () => { const r = await openDB(name, 1); await r.put('projects', { id: 'y', title: 'y', updatedAt: 'z', gridWidth: 1, gridHeight: 1, beadCount: 0, brandIds: [], json: '{"schemaVersion":9}' }); r.close(); return w.getProject('y') })()).rejects.toThrow(/newer version/)
  })
})
