import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { BeadProject } from '@ymzz/bead-domain'
import { addImportedProject, checkEntryPath, exportByproj, importByproj, LIMITS, LocalVault } from '../src/index.ts'

const fixture = JSON.parse(readFileSync(new URL('../../domain/test/fixtures/multi-part.project.json', import.meta.url), 'utf8')) as BeadProject
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

async function sha(d: Uint8Array) {
  const h = await crypto.subtle.digest('SHA-256', d as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
/** 依需要手工組 ZIP（含合法 manifest）測試防護 */
async function craft(files: Record<string, Uint8Array>, manifestPatch: Record<string, unknown> = {}) {
  const list = await Promise.all(Object.entries(files).map(async ([path, d]) => ({ path, sha256: await sha(d), bytes: d.byteLength })))
  const manifest = { format: 'beads-yours.byproj', formatVersion: 1, createdBy: 't', projectId: 'x', files: list, ...manifestPatch }
  const z: Zippable = { 'manifest.json': strToU8(JSON.stringify(manifest)) }
  for (const [p, d] of Object.entries(files)) z[p] = d
  return zipSync(z)
}
const projectBytes = (p: unknown) => strToU8(JSON.stringify(p))

describe('.byproj export/import', () => {
  const withAsset = { ...fixture, sourceAssetId: 'asset-1' }
  it('round-trips project and assets', async () => {
    const zip = await exportByproj(withAsset, [{ id: 'asset-1', type: 'image/png', data: png }])
    const back = await importByproj(zip)
    expect(back.project).toEqual(withAsset)
    expect(back.assets).toEqual([{ id: 'asset-1', type: 'image/png', data: png }])
    expect(back.manifest.files.map((f) => f.path).sort()).toEqual(['assets/asset-1.png', 'project.json'])
  })
  it('is byte-deterministic for the same content', async () => {
    const a = await exportByproj(withAsset, [{ id: 'asset-1', type: 'image/png', data: png }])
    const b = await exportByproj(withAsset, [{ id: 'asset-1', type: 'image/png', data: png }])
    expect(await sha(a)).toBe(await sha(b))
  })
  it('skips non-image asset types on export', async () => {
    const zip = await exportByproj(fixture, [{ id: 'a', type: 'text/html', data: strToU8('<script>') }])
    expect((await importByproj(zip)).assets).toEqual([])
  })
})

describe('import guards', () => {
  it.each(['../evil.json', '/etc/passwd', 'assets/../../x.png', 'assets\\x.png', 'C:/x.png', 'assets/a.exe', 'assets/sub/a.png', 'project.json/', 'Project.json', 'assets/\u0000.png'])(
    'rejects path %j (zip-slip / whitelist)',
    (p) => {
      expect(() => checkEntryPath(p)).toThrow(/不允许的路径/)
    },
  )
  it('rejects an archive containing a traversal entry', async () => {
    const zip = await craft({ 'project.json': projectBytes(fixture), '../../evil.sh': strToU8('rm -rf') })
    await expect(importByproj(zip)).rejects.toMatchObject({ code: 'bad-path' })
  })
  it('stops a zip bomb by counting real inflated bytes', async () => {
    const zeros = new Uint8Array(LIMITS.maxEntryBytes + 1024)
    const zip = zipSync({ 'project.json': [zeros, { level: 9 }] })
    expect(zip.byteLength).toBeLessThan(200 * 1024)
    await expect(importByproj(zip)).rejects.toMatchObject({ code: 'bomb' })
  })
  it('rejects too many entries', async () => {
    const files: Record<string, Uint8Array> = { 'project.json': projectBytes(fixture) }
    for (let i = 0; i < LIMITS.maxEntries + 1; i++) files[`assets/a${i}.png`] = png
    await expect(importByproj(await craft(files))).rejects.toMatchObject({ code: 'bomb' })
  })
  it('rejects tampered content (sha256 mismatch)', async () => {
    const zip = await craft({ 'project.json': projectBytes(fixture) }, { files: [{ path: 'project.json', sha256: '0'.repeat(64), bytes: 1 }] })
    await expect(importByproj(zip)).rejects.toMatchObject({ code: 'checksum' })
  })
  it('rejects files not listed in the manifest, and listed files that are missing', async () => {
    const extra = zipSync({ 'manifest.json': strToU8(JSON.stringify({ format: 'beads-yours.byproj', formatVersion: 1, createdBy: 't', projectId: 'x', files: [] })), 'project.json': projectBytes(fixture) })
    await expect(importByproj(extra)).rejects.toMatchObject({ code: 'checksum' })
    const missing = await craft({ 'project.json': projectBytes(fixture) }, { files: [{ path: 'project.json', sha256: await sha(projectBytes(fixture)), bytes: projectBytes(fixture).byteLength }, { path: 'assets/a.png', sha256: 'x', bytes: 1 }] })
    await expect(importByproj(missing)).rejects.toMatchObject({ code: 'missing' })
  })
  it('rejects newer archive format and newer project schema', async () => {
    await expect(importByproj(await craft({ 'project.json': projectBytes(fixture) }, { formatVersion: 2 }))).rejects.toMatchObject({ code: 'newer' })
    await expect(importByproj(await craft({ 'project.json': projectBytes({ ...fixture, schemaVersion: 2 }) }))).rejects.toMatchObject({ code: 'newer' })
  })
  it('rejects invalid project data (unknown property)', async () => {
    await expect(importByproj(await craft({ 'project.json': projectBytes({ ...fixture, evil: true }) }))).rejects.toMatchObject({ code: 'invalid' })
  })
  it('rejects non-zip and missing project.json', async () => {
    await expect(importByproj(strToU8('hello world, this is not a zip file'))).rejects.toMatchObject({ code: 'bad-zip' })
    await expect(importByproj(await craft({}))).rejects.toMatchObject({ code: 'missing' })
  })
})

describe('addImportedProject', () => {
  it('imports as a copy when the id exists and remaps asset ids', async () => {
    const vault = await LocalVault.open('imp-' + Math.random())
    await vault.saveProject(fixture)
    const zip = await exportByproj({ ...fixture, sourceAssetId: 'asset-old' }, [{ id: 'asset-old', type: 'image/png', data: png }])
    const saved = await addImportedProject(vault, await importByproj(zip))
    expect(saved.id).not.toBe(fixture.id)
    expect(saved.title).toMatch(/导入副本/)
    expect(saved.sourceAssetId).toMatch(/^asset-/)
    expect(saved.sourceAssetId).not.toBe('asset-old')
    expect((await vault.getAsset(saved.sourceAssetId!))?.bytes).toBe(png.byteLength)
    expect(await vault.listProjects()).toHaveLength(2)
  })
})
