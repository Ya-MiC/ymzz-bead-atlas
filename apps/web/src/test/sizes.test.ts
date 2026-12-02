import { describe, expect, it } from 'vitest'
import { boardCount, clampSize, findPreset, physicalCm, SIZE_MAX, SIZE_PRESETS, sizeWarning } from '../engine/sizes.ts'

describe('size presets', () => {
  it('ids are unique and every preset is within 1..2048', () => {
    expect(new Set(SIZE_PRESETS.map((p) => p.id)).size).toBe(SIZE_PRESETS.length)
    for (const p of SIZE_PRESETS) {
      expect(p.width).toBeGreaterThanOrEqual(1)
      expect(p.width).toBeLessThanOrEqual(SIZE_MAX)
      expect(p.height).toBeLessThanOrEqual(SIZE_MAX)
    }
  })
  it('contains the verified boards and the extremes the owner asked for', () => {
    for (const id of ['s29', 'm52', 'm104', 'a256', 'd2048']) expect(findPreset(id)).toBeDefined()
    expect(findPreset('d2048')).toMatchObject({ width: 2048, height: 2048 })
    expect(findPreset('s29')).toMatchObject({ width: 29, height: 29, physicalBoard: true })
  })
  it('does not invent a 54×54 board (it stays a custom size)', () => {
    expect(SIZE_PRESETS.some((p) => p.width === 54)).toBe(false)
  })
  it('converts cells to centimetres and board counts', () => {
    expect(physicalCm(29, 5)).toBeCloseTo(14.5, 6)
    expect(physicalCm(52, 2.6)).toBeCloseTo(13.52, 6)
    expect(boardCount(29, 29)).toEqual({ cols: 1, rows: 1, total: 1 })
    expect(boardCount(58, 58).total).toBe(4)
    expect(boardCount(40, 40).total).toBe(4)
    expect(boardCount(87, 87).total).toBe(9)
    expect(boardCount(104, 104).total).toBe(16)
  })
  it('clamps and warns', () => {
    expect(clampSize(0)).toBe(1)
    expect(clampSize(5000)).toBe(2048)
    expect(clampSize(Number.NaN)).toBe(1)
    expect(sizeWarning(48, 48)).toBe('')
    expect(sizeWarning(400, 400)).toMatch(/300/)
    expect(sizeWarning(2048, 2048)).toMatch(/百万/)
  })
})
