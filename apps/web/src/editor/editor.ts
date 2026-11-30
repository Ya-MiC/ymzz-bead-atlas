import { cellsOnLine } from './geometry.ts'
import type { CellSource } from './source.ts'

export type Tool = 'brush' | 'eraser' | 'eyedropper'

/** 一次可撤銷的動作：同一筆劃（按下到放開）內所有改動合成一條。 */
export interface Command {
  label: string
  /** index → [改前, 改後] */
  changes: Map<number, [string | null, string | null]>
}

export interface EditorOptions {
  width: number
  height: number
  cells: ReadonlyArray<string | null>
  hex: ReadonlyMap<string, string>
  /** 歷史上限，預設 200 步 */
  historyLimit?: number
}

export interface HistoryState {
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
  /** 每次內容改變都 +1，React 用它決定何時重算材料表、是否有未儲存改動 */
  revision: number
}

/**
 * 編輯器狀態（不用 React state，避免拖動時整頁重繪）。
 * - 筆刷、橡皮擦改格子，一筆劃一條歷史，可撤銷、重做。
 * - 吸管只讀，回傳色號給工具列，不改圖紙，所以不進歷史。
 */
export class PatternEditor implements CellSource {
  readonly width: number
  readonly height: number
  private cells: Array<string | null>
  private readonly hexMap: Map<string, string>
  private readonly limit: number
  private undoStack: Command[] = []
  private redoStack: Command[] = []
  private stroke: { code: string | null; label: string; changes: Map<number, [string | null, string | null]>; last: number } | null = null
  private cellListeners = new Set<(dirty: ReadonlySet<number>) => void>()
  private historyListeners = new Set<(h: HistoryState) => void>()
  private revision = 0

  constructor(opts: EditorOptions) {
    if (opts.cells.length !== opts.width * opts.height) throw new Error('cells 長度與網格不符')
    this.width = opts.width
    this.height = opts.height
    this.cells = opts.cells.slice()
    this.hexMap = new Map(opts.hex)
    this.limit = opts.historyLimit ?? 200
  }

  getCells(): ReadonlyArray<string | null> { return this.cells }
  hex(code: string): string { return this.hexMap.get(code) ?? '#000000' }
  hasColor(code: string): boolean { return this.hexMap.has(code) }

  subscribe(listener: (dirty: ReadonlySet<number>) => void): () => void {
    this.cellListeners.add(listener)
    return () => this.cellListeners.delete(listener)
  }
  onHistory(listener: (h: HistoryState) => void): () => void {
    this.historyListeners.add(listener)
    return () => this.historyListeners.delete(listener)
  }
  history(): HistoryState {
    return {
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoLabel: this.undoStack.at(-1)?.label ?? null,
      redoLabel: this.redoStack.at(-1)?.label ?? null,
      revision: this.revision,
    }
  }

  /** 開始一筆劃。code = null 表示擦除。 */
  begin(tool: Exclude<Tool, 'eyedropper'>, code: string | null): void {
    if (tool === 'brush' && (code == null || !this.hexMap.has(code))) throw new Error('筆刷需要色卡內的色號')
    this.stroke = { code: tool === 'eraser' ? null : code, label: tool === 'eraser' ? '擦除' : `画 ${code}`, changes: new Map(), last: -1 }
  }

  /** 筆劃經過一格；和上一格之間的格子也補上（快速拖動不跳格）。 */
  paint(index: number): void {
    const s = this.stroke
    if (!s || index < 0 || index >= this.cells.length) return
    const path = s.last >= 0 ? cellsOnLine(s.last, index, this.width) : [index]
    s.last = index
    const dirty = new Set<number>()
    for (const i of path) {
      const before = this.cells[i] ?? null
      if (before === s.code) continue
      const prev = s.changes.get(i)
      s.changes.set(i, [prev ? prev[0] : before, s.code])
      this.cells[i] = s.code
      dirty.add(i)
    }
    if (dirty.size) this.emitCells(dirty)
  }

  /** 結束筆劃；沒有實際改動就不留歷史。回傳是否新增了一步。 */
  end(): boolean {
    const s = this.stroke
    this.stroke = null
    if (!s) return false
    for (const [i, [b, a]] of s.changes) if (b === a) s.changes.delete(i)
    if (s.changes.size === 0) return false
    this.push({ label: s.label, changes: s.changes })
    return true
  }

  /** 筆劃被系統取消（pointercancel）：還原這一筆。 */
  cancel(): void {
    const s = this.stroke
    this.stroke = null
    if (!s || s.changes.size === 0) return
    const dirty = new Set<number>()
    for (const [i, [b]] of s.changes) { this.cells[i] = b; dirty.add(i) }
    this.emitCells(dirty)
  }

  /** 吸管：回傳該格色號（空格回 null），不改內容。 */
  pick(index: number): string | null {
    return this.cells[index] ?? null
  }

  undo(): boolean {
    if (this.stroke) this.end()
    const cmd = this.undoStack.pop()
    if (!cmd) return false
    this.apply(cmd, 0)
    this.redoStack.push(cmd)
    this.emitHistory()
    return true
  }

  redo(): boolean {
    if (this.stroke) this.end()
    const cmd = this.redoStack.pop()
    if (!cmd) return false
    this.apply(cmd, 1)
    this.undoStack.push(cmd)
    this.emitHistory()
    return true
  }

  /** 各色號用量（不含空格），依數量多到少。 */
  counts(): Array<{ code: string; count: number }> {
    const m = new Map<string, number>()
    for (const c of this.cells) if (c != null) m.set(c, (m.get(c) ?? 0) + 1)
    return [...m].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
  }

  private push(cmd: Command): void {
    this.undoStack.push(cmd)
    if (this.undoStack.length > this.limit) this.undoStack.shift()
    this.redoStack = []
    this.emitHistory()
  }

  private apply(cmd: Command, side: 0 | 1): void {
    const dirty = new Set<number>()
    for (const [i, pair] of cmd.changes) { this.cells[i] = pair[side]; dirty.add(i) }
    this.emitCells(dirty)
  }

  private emitCells(dirty: ReadonlySet<number>): void {
    for (const l of this.cellListeners) l(dirty)
  }
  private emitHistory(): void {
    this.revision++
    const h = this.history()
    for (const l of this.historyListeners) l(h)
  }
}
