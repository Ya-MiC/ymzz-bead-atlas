import { describe, expect, it } from 'vitest'
import { buildPdf, pdfString } from '../features/print/pdf.ts'
import { defaultBoard, planSheets, shoppingListText, splitEven, textOn, tileMaterials, withSpare } from '../features/print/sheets.ts'

describe('print sheet planning', () => {
  it('splits evenly so A4 cells stay readable (≤ 30 per side)', () => {
    expect(splitEven(52, 30)).toEqual([26, 26])
    expect(splitEven(57, 30)).toEqual([29, 28])
    expect(splitEven(29, 30)).toEqual([29])
    expect(splitEven(0, 30)).toEqual([])
  })

  it('52×52 on one MARD mini board → 1 board, 4 pages covering every cell exactly once', () => {
    const plan = planSheets(52, 52, 52)
    expect(plan).toMatchObject({ boards: 1, boardCols: 1, boardRows: 1 })
    expect(plan.tiles).toHaveLength(4)
    const seen = new Uint8Array(52 * 52)
    for (const t of plan.tiles) for (let r = t.y0; r < t.y0 + t.h; r++) for (let c = t.x0; c < t.x0 + t.w; c++) seen[r * 52 + c]!++
    expect([...seen].every((v) => v === 1)).toBe(true)
    expect(plan.tiles.map((t) => t.part)).toEqual([1, 2, 3, 4])
  })

  it('58×58 on 29×29 boards → 4 boards, one page each, numbered left→right, top→bottom', () => {
    const plan = planSheets(58, 58, 29)
    expect(plan.boards).toBe(4)
    expect(plan.tiles.map((t) => [t.board, t.boardRow, t.boardCol, t.x0, t.y0, t.w, t.h])).toEqual([
      [1, 1, 1, 0, 0, 29, 29],
      [2, 1, 2, 29, 0, 29, 29],
      [3, 2, 1, 0, 29, 29, 29],
      [4, 2, 2, 29, 29, 29, 29],
    ])
  })

  it('ragged edges: 40×20 on 29 → partial second board', () => {
    const plan = planSheets(40, 20, 29)
    expect(plan.tiles.map((t) => [t.w, t.h])).toEqual([
      [29, 20],
      [11, 20],
    ])
  })

  it('picks a board that divides the pattern, else a sensible default', () => {
    expect(defaultBoard(52, 52, 5)).toBe(52)
    expect(defaultBoard(58, 87, 5)).toBe(29)
    expect(defaultBoard(57, 57, 2.6)).toBe(57)
    expect(defaultBoard(40, 33, 5)).toBe(29)
    expect(defaultBoard(40, 33, 2.6)).toBe(52)
    expect(() => planSheets(0, 1, 29)).toThrow()
  })

  it('counts materials per tile and suggests 10% spare (at least 5)', () => {
    const cells = ['A', 'A', 'B', null, 'A', 'B']
    expect(tileMaterials(cells, 3, { x0: 0, y0: 0, w: 2, h: 2 })).toEqual([{ code: 'A', count: 3 }])
    expect(withSpare(10)).toBe(15)
    expect(withSpare(100)).toBe(110)
    expect(withSpare(1289)).toBe(1418)
  })

  it('shopping list text is plain and complete', () => {
    const txt = shoppingListText({
      title: '猫',
      brand: 'MARD',
      width: 2,
      height: 1,
      materials: [{ code: 'A1', count: 2 }],
      names: new Map([['A1', '白']]),
      labels: { header: '{title}|{brand}|{w}×{h}', line: '{code}{name}:{count}/{spare}', total: '{colors}|{total}|{spare}', note: 'note' },
    })
    expect(txt).toBe('猫|MARD|2×1\nA1 白:2/7\n1|2|7\nnote\n')
  })

  it('code text is readable on light and dark beads', () => {
    expect(textOn('#FFFFFF')).toBe('#1f1b17')
    expect(textOn('#000000')).toBe('#ffffff')
    expect(textOn('#F29C4A')).toBe('#1f1b17')
    expect(textOn('#2B2420')).toBe('#ffffff')
  })
})

describe('minimal PDF writer', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
  it('writes a valid PDF skeleton with a correct xref table', () => {
    const pdf = buildPdf([{ jpeg, width: 1240, height: 1754 }, { jpeg, width: 1240, height: 1754 }], { title: '范例-橘猫' })
    const text = new TextDecoder('latin1').decode(pdf)
    expect(text.startsWith('%PDF-1.4\n')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(text).toContain('/Count 2')
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]')
    expect(text).toContain('/Filter /DCTDecode')
    // 每個 xref 偏移都要指向「n 0 obj」
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1])
    const table = text.slice(xrefAt).split('\n')
    const count = Number(table[1]!.split(' ')[1])
    for (let n = 1; n < count; n++) {
      const off = Number(table[2 + n]!.slice(0, 10))
      expect(text.slice(off, off + `${n} 0 obj`.length)).toBe(`${n} 0 obj`)
    }
    expect(text).toContain('/Title <FEFF')
  })
  it('escapes PDF strings', () => {
    expect(pdfString('a(b)')).toBe('(a\\(b\\))')
    expect(pdfString('猫')).toBe('<FEFF732B>')
    expect(() => buildPdf([])).toThrow()
  })
})
