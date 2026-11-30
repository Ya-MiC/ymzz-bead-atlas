import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../app/App.tsx'
import { getVault } from '../features/library/vaultClient.ts'
import { fromProject, newSession, toProject } from '../features/project/session.ts'
import { loadPalette } from '../engine/palettes.ts'
import { rgbToHex } from '@ymzz/bead-engine-adapter'

afterEach(cleanup)

async function mardPalette() {
  return (await loadPalette('mard')).map((c) => ({ code: c.code, name: c.name, hex: rgbToHex(c.rgb) }))
}

describe('session ↔ project', () => {
  it('round-trips through the domain model with brand material data', async () => {
    const palette = await mardPalette()
    const s = newSession({ title: '猫', brandId: 'mard', width: 2, height: 2, cells: [palette[0]!.code, null, null, palette[1]!.code], palette })
    const p = toProject(s)
    expect(p.partGroups[0]!.material).toMatchObject({ brandId: 'mard', beadDiameterMm: 5 })
    expect(p.partGroups[0]!.paletteId).toMatch(/^mard@[0-9a-f]{7}$/)
    const back = await fromProject(p)
    expect(back.editor.getCells()).toEqual(s.editor.getCells())
    expect(back.title).toBe('猫')
  })

  it('refuses projects with colour codes missing from the palette', async () => {
    const palette = await mardPalette()
    const p = toProject(newSession({ title: 'x', brandId: 'mard', width: 1, height: 1, cells: [palette[0]!.code], palette }))
    p.partGroups[0]!.cells = ['NOPE']
    await expect(fromProject(p)).rejects.toThrow(/NOPE/)
  })
})

describe('library in the app', () => {
  it('lists a saved project and opens it into the editor', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const palette = await mardPalette()
    const vault = await getVault()
    await vault.saveProject(toProject(newSession({ title: '已存的花', brandId: 'mard', width: 2, height: 1, cells: [palette[0]!.code, null], palette })))
    render(<App />)
    await waitFor(() => expect(screen.getByText('已存的花')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '打开' }))
    await waitFor(() => expect((screen.getByLabelText('作品名称') as HTMLInputElement).value).toBe('已存的花'))
    expect(screen.getByTestId('save-status').textContent).toBe('已保存')
    // 改名後顯示未保存，保存後恢復
    fireEvent.change(screen.getByLabelText('作品名称'), { target: { value: '改名的花' } })
    expect(screen.getByTestId('save-status').textContent).toBe('有未保存的修改')
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(screen.getByTestId('save-status').textContent).toMatch(/^已保存 /))
    expect((await vault.listProjects())[0]!.title).toBe('改名的花')
  })

  it('deletes only after confirmation', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<App />)
    await waitFor(() => expect(screen.getByText('改名的花')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '删除 改名的花' }))
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
    await waitFor(() => expect(screen.getByText('还没有保存的作品。')).toBeTruthy())
  })
})
