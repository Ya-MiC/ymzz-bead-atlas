/**
 * 懸停浮起模型（純邏輯，無 DOM）。規格見 docs/HOVER_SPEC.md。
 *
 *   中心 1×1：放大 1.35、陰影 12、往上 4、亮度 k=1
 *   外圍 3×3（8 顆）：放大 1.15、陰影 6、往上 2、k=1
 *   9×9 圈（其餘 72 顆）：不浮起，k=0.75
 *   其餘所有格：k=0.45
 *   「壓暗」＝把 RGB 乘以 k，色相與飽和度不變；絕不做 RGB 減法。
 *   離開時每幀 ×0.8 衰減（以 60 fps 為基準，依實際 dt 換算）。
 */
export type Tier = 'center' | 'ring3' | 'ring9' | 'outside'

export interface FxParams {
  scale: number
  /** 陰影模糊（px，以 24 px 的格子為基準，依格子大小等比縮放） */
  blur: number
  /** 垂直位移（px，負＝往上） */
  dy: number
  /** 亮度係數 */
  k: number
}

export const HOVER_SPEC: Record<Tier, FxParams> = {
  center: { scale: 1.35, blur: 12, dy: -4, k: 1 },
  ring3: { scale: 1.15, blur: 6, dy: -2, k: 1 },
  ring9: { scale: 1, blur: 0, dy: 0, k: 0.75 },
  outside: { scale: 1, blur: 0, dy: 0, k: 0.45 },
}
/** 上升時每幀保留的比例（越小越快到位）與離開時每幀保留的比例（規格：×0.8）。 */
export const RISE_RETAIN = 0.5
export const DECAY_RETAIN = 0.8
export const FRAME_MS = 1000 / 60
/** 基準格子大小：spec 的 px 數值對應這個大小，格子更小就等比縮小。 */
export const REF_CELL = 24

export const unit = (cell: number): number => Math.max(0.15, Math.min(1.5, cell / REF_CELL))

export function tierOf(dx: number, dy: number): Tier {
  const d = Math.max(Math.abs(dx), Math.abs(dy))
  return d === 0 ? 'center' : d === 1 ? 'ring3' : d <= 4 ? 'ring9' : 'outside'
}

/** 等比例壓暗：R'=R·k。四捨五入到整數，k=1 時原樣返回。 */
export function dimRgb(rgb: readonly [number, number, number], k: number): [number, number, number] {
  return [Math.round(rgb[0] * k), Math.round(rgb[1] * k), Math.round(rgb[2] * k)]
}

export interface BeadFx extends FxParams {
  index: number
  col: number
  row: number
  target: Tier
}

const RANK: Record<Tier, number> = { outside: 0, ring9: 1, ring3: 2, center: 3 }
const score = (p: FxParams) => (p.scale - 1) * 4 + p.k

export class HoverField {
  readonly width: number
  readonly height: number
  private fx = new Map<number, BeadFx>()
  private center = -1
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }

  get target(): number {
    return this.center
  }

  /** 設定中心格（-1＝沒有）。回傳是否有變化。 */
  setCenter(index: number): boolean {
    if (index === this.center) return false
    this.center = index
    for (const f of this.fx.values()) f.target = 'outside'
    if (index >= 0) {
      const cc = index % this.width
      const cr = Math.floor(index / this.width)
      for (let dr = -4; dr <= 4; dr++) {
        const r = cr + dr
        if (r < 0 || r >= this.height) continue
        for (let dc = -4; dc <= 4; dc++) {
          const c = cc + dc
          if (c < 0 || c >= this.width) continue
          const i = r * this.width + c
          const tier = tierOf(dc, dr)
          const cur = this.fx.get(i)
          if (cur) cur.target = tier
          else this.fx.set(i, { index: i, col: c, row: r, target: tier, ...HOVER_SPEC.outside })
        }
      }
    }
    return true
  }

  /** 推進動畫。reduced＝減少動態效果：不位移不放大，直接到位。回傳是否還在動畫中。 */
  step(dtMs: number, reduced = false): boolean {
    const frames = Math.max(0, dtMs) / FRAME_MS
    let moving = false
    for (const f of [...this.fx.values()]) {
      const t = reduced ? { ...HOVER_SPEC[f.target], scale: 1, blur: 0, dy: 0 } : HOVER_SPEC[f.target]
      if (reduced) {
        f.scale = t.scale
        f.blur = t.blur
        f.dy = t.dy
        f.k = t.k
      } else {
        const rising = score(t) > score(f)
        const a = 1 - Math.pow(rising ? RISE_RETAIN : DECAY_RETAIN, frames)
        f.scale += (t.scale - f.scale) * a
        f.blur += (t.blur - f.blur) * a
        f.dy += (t.dy - f.dy) * a
        f.k += (t.k - f.k) * a
        if (Math.abs(f.scale - t.scale) < 0.002 && Math.abs(f.blur - t.blur) < 0.05 && Math.abs(f.dy - t.dy) < 0.05 && Math.abs(f.k - t.k) < 0.002) {
          f.scale = t.scale
          f.blur = t.blur
          f.dy = t.dy
          f.k = t.k
        } else moving = true
      }
      if (f.target === 'outside' && f.k === HOVER_SPEC.outside.k && f.scale === 1) this.fx.delete(f.index)
    }
    return moving
  }

  /** 由外往內排序（先畫外圈，最後畫中心，陰影才會正確投射）。 */
  entries(): BeadFx[] {
    return [...this.fx.values()].sort((a, b) => score(a) - score(b) || RANK[a.target] - RANK[b.target] || a.index - b.index)
  }

  get size(): number {
    return this.fx.size
  }
  get idle(): boolean {
    return this.center < 0 && this.fx.size === 0
  }
}
