/** PatternCanvas 需要的資料來源：讀格子、訂閱「哪些格變了」。BY-008 的編輯器實作這個介面。 */
export interface CellSource {
  readonly width: number
  readonly height: number
  getCells(): ReadonlyArray<string | null>
  hex(code: string): string
  /** listener 收到變動的格子 index；回傳取消訂閱函式 */
  subscribe(listener: (dirty: ReadonlySet<number>) => void): () => void
}

/** 不可編輯的來源（示範圖紙用）。 */
export function staticSource(width: number, height: number, cells: ReadonlyArray<string | null>, hex: ReadonlyMap<string, string>): CellSource {
  return { width, height, getCells: () => cells, hex: (c) => hex.get(c) ?? '#000000', subscribe: () => () => {} }
}
