import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EditorView } from '../features/editor/EditorView.tsx'
import { PatternEditor } from '../editor/editor.ts'

afterEach(cleanup)
const palette = [
  { code: 'A1', name: '红', hex: '#ff0000' },
  { code: 'B2', name: '绿', hex: '#00ff00' },
]
const make = () => new PatternEditor({ width: 3, height: 2, cells: ['A1', 'A1', null, null, 'B2', null], hex: new Map(palette.map((p) => [p.code, p.hex])) })

describe('EditorView', () => {
  it('keyboard painting is undoable and updates the materials table', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const editor = make()
    render(<EditorView editor={editor} palette={palette} brandLabel="MARD" />)
    const canvas = screen.getByLabelText(/图纸画布/)
    const undo = screen.getByRole('button', { name: '撤销' }) as HTMLButtonElement
    expect(undo.disabled).toBe(true)
    fireEvent.keyDown(canvas, { key: 'ArrowRight' }) // 游標到 (0,1)? 第一次從 0 開始
    fireEvent.keyDown(canvas, { key: 'ArrowRight' })
    fireEvent.change(screen.getByLabelText('画笔颜色'), { target: { value: 'B2' } })
    fireEvent.keyDown(canvas, { key: 'Enter' })
    expect(editor.getCells()[2]).toBe('B2')
    expect(undo.disabled).toBe(false)
    expect(screen.getByText(/共 /).textContent).toMatch(/4 颗/)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(editor.getCells()[2]).toBeNull()
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true })
    expect(editor.getCells()[2]).toBe('B2')
  })

  it('eyedropper picks a colour, switches back to brush and does not add history', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const editor = make()
    render(<EditorView editor={editor} palette={palette} brandLabel="MARD" />)
    fireEvent.click(screen.getByRole('radio', { name: '吸管' }))
    const canvas = screen.getByLabelText(/图纸画布/)
    fireEvent.keyDown(canvas, { key: 'ArrowDown' })
    fireEvent.keyDown(canvas, { key: 'ArrowRight' })
    fireEvent.keyDown(canvas, { key: 'Enter' })
    expect((screen.getByLabelText('画笔颜色') as HTMLSelectElement).value).toBe('B2')
    expect(screen.getByRole('radio', { name: '画笔' }).getAttribute('aria-checked')).toBe('true')
    expect(editor.history().canUndo).toBe(false)
  })

  it('eraser via shortcut E', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const editor = make()
    render(<EditorView editor={editor} palette={palette} brandLabel="MARD" />)
    fireEvent.keyDown(window, { key: 'e' })
    const canvas = screen.getByLabelText(/图纸画布/)
    fireEvent.keyDown(canvas, { key: 'Enter' }) // 游標出現在 0
    fireEvent.keyDown(canvas, { key: 'Enter' })
    expect(editor.getCells()[0]).toBeNull()
    expect(editor.history().undoLabel).toBe('擦除')
  })
})
