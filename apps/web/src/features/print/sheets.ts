/**
 * 列印分頁規劃（純函式，無 DOM）。
 * 1. 先按「底板」把整張圖紙切成 board×board 的區塊（最後一列／行可能不滿）。
 * 2. 每塊底板再切成每邊不超過 maxPerPage 格的小頁，保證 A4 上每格約 6 mm、色號印得清楚。
 * 頁碼、行列都從 1 開始，和畫面上的座標一致。
 */
export const BOARD_SIZES = [14, 29, 50, 52, 57, 78, 104] as const
export const MAX_CELLS_PER_PAGE = 30
/** 超過這個頁數就不建議列印（會提示改用 PNG）。 */
export const MAX_PRINT_PAGES = 120

export interface Tile {
  /** 第幾頁（不含封面），從 1 開始 */
  page: number
  /** 第幾塊底板，從 1 開始（由左到右、由上到下） */
  board: number
  boardRow: number
  boardCol: number
  /** 同一塊底板裡的第幾部分，從 1 開始；parts＝這塊底板共幾部分 */
  part: number
  parts: number
  /** 起點（0 起算）與大小，單位：格 */
  x0: number
  y0: number
  w: number
  h: number
}

export interface SheetPlan {
  board: number
  boardCols: number
  boardRows: number
  boards: number
  tiles: Tile[]
}

/** 把 n 平均切成每段不超過 max 的幾段（52→26+26；57→29+28）。 */
export function splitEven(n: number, max: number): number[] {
  if (n <= 0) return []
  const parts = Math.ceil(n / max)
  const base = Math.floor(n / parts)
  const extra = n % parts
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0))
}

export function planSheets(width: number, height: number, board: number, maxPerPage = MAX_CELLS_PER_PAGE): SheetPlan {
  if (!(width > 0 && height > 0 && board > 0)) throw new RangeError('尺寸必须大于 0')
  const boardCols = Math.ceil(width / board)
  const boardRows = Math.ceil(height / board)
  const tiles: Tile[] = []
  let page = 0
  for (let br = 0; br < boardRows; br++) {
    for (let bc = 0; bc < boardCols; bc++) {
      const bx = bc * board
      const by = br * board
      const bw = Math.min(board, width - bx)
      const bh = Math.min(board, height - by)
      const ws = splitEven(bw, maxPerPage)
      const hs = splitEven(bh, maxPerPage)
      const parts = ws.length * hs.length
      let part = 0
      let y = by
      for (const h of hs) {
        let x = bx
        for (const w of ws) {
          tiles.push({ page: ++page, board: br * boardCols + bc + 1, boardRow: br + 1, boardCol: bc + 1, part: ++part, parts, x0: x, y0: y, w, h })
          x += w
        }
        y += h
      }
    }
  }
  return { board, boardCols, boardRows, boards: boardCols * boardRows, tiles }
}

/**
 * 預設底板：先找剛好能整除寬高的常見底板（小豆優先 52／57／50，中豆優先 29／14），
 * 都不整除時，小豆用 52、中豆用 29。
 */
export function defaultBoard(width: number, height: number, beadMm: number): number {
  const order = beadMm < 4 ? [52, 57, 50, 78, 104, 29, 14] : [29, 14, 52, 57, 50, 78, 104]
  for (const b of order) if (width % b === 0 && height % b === 0) return b
  return beadMm < 4 ? 52 : 29
}

/** 某個區塊裡各色號的數量（多到少）。 */
export function tileMaterials(cells: ReadonlyArray<string | null>, width: number, t: Pick<Tile, 'x0' | 'y0' | 'w' | 'h'>): Array<{ code: string; count: number }> {
  const m = new Map<string, number>()
  for (let r = t.y0; r < t.y0 + t.h; r++) {
    for (let c = t.x0; c < t.x0 + t.w; c++) {
      const code = cells[r * width + c]
      if (code != null) m.set(code, (m.get(code) ?? 0) + 1)
    }
  }
  return [...m].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
}

/** 建議準備量：多備 10%（至少多 5 顆），用來補掉落、熨壞的豆。 */
export function withSpare(count: number): number {
  return count + Math.max(5, Math.ceil(count * 0.1))
}

/** 可直接貼給賣家或記事本的購物清單。 */
export function shoppingListText(args: {
  title: string
  brand: string
  width: number
  height: number
  materials: Array<{ code: string; count: number }>
  names?: ReadonlyMap<string, string>
  labels: { header: string; line: string; total: string; note: string }
}): string {
  const { labels } = args
  const total = args.materials.reduce((s, m) => s + m.count, 0)
  const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all))
  const lines = [fill(labels.header, { title: args.title, brand: args.brand, w: args.width, h: args.height })]
  for (const m of args.materials) {
    const name = args.names?.get(m.code)
    lines.push(fill(labels.line, { code: m.code, name: name && name !== m.code ? ` ${name}` : '', count: m.count, spare: withSpare(m.count) }))
  }
  lines.push(fill(labels.total, { colors: args.materials.length, total, spare: args.materials.reduce((s, m) => s + withSpare(m.count), 0) }))
  lines.push(labels.note)
  return lines.join('\n') + '\n'
}

/** 讓色號在豆色上看得清楚：亮色用深字，暗色用白字（相對亮度 WCAG）。 */
export function textOn(hex: string): '#1f1b17' | '#ffffff' {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
  if (!Number.isFinite(n)) return '#1f1b17'
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  const L = 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!
  return L > 0.36 ? '#1f1b17' : '#ffffff'
}
