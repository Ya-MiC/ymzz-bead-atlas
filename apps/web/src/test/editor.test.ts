import { describe, expect, it } from 'vitest'
import { PatternEditor } from '../editor/editor.ts'

const hex = new Map([['A', '#ff0000'], ['B', '#00ff00']])
const make = () => new PatternEditor({ width: 4, height: 3, cells: ['A', 'A', null, null, 'B', null, null, null, null, null, null, 'B'], hex })

describe('PatternEditor', () => {
  it('brush stroke is one undo step and fills skipped cells', () => {
    const e = make()
    const dirty: number[][] = []
    e.subscribe((d) => dirty.push([...d]))
    e.begin('brush', 'B')
    e.paint(0)
    e.paint(3) // 跳過 1、2，也要補上
    expect(e.end()).toBe(true)
    expect(e.getCells().slice(0, 4)).toEqual(['B', 'B', 'B', 'B'])
    expect(dirty.flat().sort()).toEqual([0, 1, 2, 3])
    expect(e.history()).toMatchObject({ canUndo: true, canRedo: false, undoLabel: '画 B', revision: 1 })
    e.undo()
    expect(e.getCells().slice(0, 4)).toEqual(['A', 'A', null, null])
    e.redo()
    expect(e.getCells().slice(0, 4)).toEqual(['B', 'B', 'B', 'B'])
  })

  it('eraser is undoable; painting over the same cell twice keeps the original before-value', () => {
    const e = make()
    e.begin('eraser', null)
    e.paint(0); e.paint(1); e.paint(0)
    e.end()
    expect(e.getCells()[0]).toBeNull()
    e.undo()
    expect(e.getCells()[0]).toBe('A')
    expect(e.getCells()[1]).toBe('A')
  })

  it('no-op strokes do not create history', () => {
    const e = make()
    e.begin('brush', 'A')
    e.paint(0)
    expect(e.end()).toBe(false)
    expect(e.history().canUndo).toBe(false)
  })

  it('eyedropper reads without changing anything', () => {
    const e = make()
    expect(e.pick(4)).toBe('B')
    expect(e.pick(2)).toBeNull()
    expect(e.history().revision).toBe(0)
  })

  it('a new stroke clears redo; history is capped', () => {
    const e = new PatternEditor({ width: 2, height: 1, cells: [null, null], hex, historyLimit: 3 })
    for (let k = 0; k < 5; k++) { e.begin('brush', k % 2 ? 'A' : 'B'); e.paint(0); e.end() }
    let n = 0
    while (e.undo()) n++
    expect(n).toBe(3)
    e.redo()
    e.begin('brush', 'A'); e.paint(1); e.end()
    expect(e.history().canRedo).toBe(false)
  })

  it('pointercancel rolls back the unfinished stroke', () => {
    const e = make()
    e.begin('brush', 'B'); e.paint(0); e.cancel()
    expect(e.getCells()[0]).toBe('A')
    expect(e.history().canUndo).toBe(false)
  })

  it('rejects brush colors outside the palette', () => {
    expect(() => make().begin('brush', 'Z')).toThrow()
  })

  it('counts materials', () => {
    expect(make().counts()).toEqual([{ code: 'A', count: 2 }, { code: 'B', count: 2 }])
  })
})
