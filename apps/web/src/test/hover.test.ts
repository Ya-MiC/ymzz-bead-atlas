import { describe, expect, it } from 'vitest'
import { DECAY_RETAIN, dimRgb, FRAME_MS, HOVER_SPEC, HoverField, tierOf, unit } from '../editor/hover.ts'

const settle = (f: HoverField, frames = 60) => {
  for (let i = 0; i < frames; i++) f.step(FRAME_MS)
}
const byTier = (f: HoverField) => {
  const out: Record<string, number> = { center: 0, ring3: 0, ring9: 0, outside: 0 }
  for (const e of f.entries()) out[e.target]!++
  return out
}

describe('hover spec', () => {
  it('has the exact numbers the owner asked for', () => {
    expect(HOVER_SPEC.center).toEqual({ scale: 1.35, blur: 12, dy: -4, k: 1 })
    expect(HOVER_SPEC.ring3).toEqual({ scale: 1.15, blur: 6, dy: -2, k: 1 })
    expect(HOVER_SPEC.ring9.k).toBe(0.75)
    expect(HOVER_SPEC.ring9.scale).toBe(1)
    expect(HOVER_SPEC.outside.k).toBe(0.45)
    expect(DECAY_RETAIN).toBe(0.8)
  })
  it('tiers are Chebyshev rings: 1 centre, 8 lifted, 72 dimmed-0.75', () => {
    const f = new HoverField(100, 100)
    f.setCenter(50 * 100 + 50)
    expect(byTier(f)).toEqual({ center: 1, ring3: 8, ring9: 72, outside: 0 })
    expect(tierOf(0, 0)).toBe('center')
    expect(tierOf(1, -1)).toBe('ring3')
    expect(tierOf(4, 2)).toBe('ring9')
    expect(tierOf(5, 0)).toBe('outside')
  })
  it('clips at the grid edge instead of wrapping', () => {
    const f = new HoverField(10, 10)
    f.setCenter(0)
    expect(f.size).toBe(25) // 5×5 inside the grid
    expect(byTier(f).center).toBe(1)
  })
  it('settles to the spec values; centre is highest', () => {
    const f = new HoverField(50, 50)
    f.setCenter(25 * 50 + 25)
    settle(f, 120)
    const e = f.entries()
    const centre = e[e.length - 1]!
    expect(centre.target).toBe('center')
    expect(centre.scale).toBeCloseTo(1.35, 3)
    expect(centre.dy).toBeCloseTo(-4, 1)
    expect(centre.blur).toBeCloseTo(12, 1)
    const ring3 = e.filter((x) => x.target === 'ring3')
    expect(ring3.every((x) => Math.abs(x.scale - 1.15) < 0.01)).toBe(true)
    expect(Math.max(...e.map((x) => x.scale))).toBe(centre.scale)
  })
  it('draw order is outside → inside so the centre shadow lands on its neighbours', () => {
    const f = new HoverField(50, 50)
    f.setCenter(25 * 50 + 25)
    settle(f, 120)
    const order = f.entries().map((x) => x.target)
    expect(order.indexOf('center')).toBe(order.length - 1)
    expect(order.lastIndexOf('ring9')).toBeLessThan(order.indexOf('ring3'))
    expect(order.lastIndexOf('ring3')).toBeLessThan(order.indexOf('center'))
  })
  it('decays ×0.8 per frame after the pointer leaves, then frees the beads', () => {
    const f = new HoverField(50, 50)
    f.setCenter(25 * 50 + 25)
    settle(f, 120)
    f.setCenter(-1)
    const before = f.entries().find((x) => x.target === 'outside' && x.scale > 1.3)!
    const s0 = before.scale - 1
    f.step(FRAME_MS)
    const after = f.entries().find((x) => x.index === before.index)!
    expect((after.scale - 1) / s0).toBeCloseTo(0.8, 2)
    settle(f, 120)
    expect(f.size).toBe(0)
    expect(f.idle).toBe(true)
  })
  it('decay is frame-rate independent (120 Hz ≈ 60 Hz)', () => {
    const a = new HoverField(50, 50)
    const b = new HoverField(50, 50)
    for (const f of [a, b]) {
      f.setCenter(25 * 50 + 25)
      settle(f, 120)
      f.setCenter(-1)
    }
    a.step(FRAME_MS * 2)
    b.step(FRAME_MS)
    b.step(FRAME_MS)
    const ea = a.entries().map((x) => x.scale)
    const eb = b.entries().map((x) => x.scale)
    ea.forEach((v, i) => expect(v).toBeCloseTo(eb[i]!, 6))
  })
  it('reduced motion: no scale, no offset, no shadow; only the dimming levels', () => {
    const f = new HoverField(50, 50)
    f.setCenter(25 * 50 + 25)
    expect(f.step(FRAME_MS, true)).toBe(false)
    for (const e of f.entries()) {
      expect(e.scale).toBe(1)
      expect(e.dy).toBe(0)
      expect(e.blur).toBe(0)
    }
    expect(f.entries().find((e) => e.target === 'ring9')!.k).toBe(0.75)
  })
  it('moving to a neighbouring bead keeps shared beads (no reset)', () => {
    const f = new HoverField(50, 50)
    f.setCenter(25 * 50 + 25)
    settle(f, 120)
    f.setCenter(25 * 50 + 26)
    const old = f.entries().find((x) => x.index === 25 * 50 + 25)!
    expect(old.target).toBe('ring3')
    expect(old.scale).toBeCloseTo(1.35, 2) // 從高處開始往下，不是從 1 重來
  })
  it('dimming multiplies RGB (hue preserved) and never subtracts', () => {
    expect(dimRgb([200, 100, 50], 1)).toEqual([200, 100, 50])
    expect(dimRgb([200, 100, 50], 0.5)).toEqual([100, 50, 25])
    const [r, g, b] = dimRgb([255, 0, 128], 0.45)
    expect([r, g, b]).toEqual([115, 0, 58])
    // 色相：R:B 比例不變（容許四捨五入 ±1）
    const [r2, , b2] = dimRgb([240, 10, 120], 0.45)
    expect(Math.abs(r2 / b2 - 2)).toBeLessThan(0.1)
    // 黑色不會被「減」成負數或變色
    expect(dimRgb([0, 0, 0], 0.45)).toEqual([0, 0, 0])
  })
  it('unit scales the px values for small beads', () => {
    expect(unit(24)).toBe(1)
    expect(unit(12)).toBe(0.5)
    expect(unit(1)).toBe(0.15)
    expect(unit(200)).toBe(1.5)
  })
})
