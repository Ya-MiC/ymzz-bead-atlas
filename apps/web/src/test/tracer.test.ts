import { describe, expect, it } from 'vitest'
import { traceImageData, tracerOptions, traceSize } from '../engine/vectorize/tracer.ts'

function twoBlocks(w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const left = x < w / 2
      data[i] = left ? 220 : 20
      data[i + 1] = left ? 30 : 60
      data[i + 2] = left ? 30 : 200
      data[i + 3] = 255
    }
  return { width: w, height: h, data }
}

describe('in-browser tracer', () => {
  it('turns a two-colour picture into an SVG with both colours as paths', () => {
    const svg = traceImageData(twoBlocks(40, 24), 4, 'standard')
    expect(svg).toMatch(/^<svg[\s>]/)
    expect(svg).toMatch(/viewBox="0 0 40 24"/)
    expect(svg).toMatch(/<path/)
    expect(svg).toMatch(/rgb\(2[0-9]{2},\d+,\d+\)|rgb\(\d+,\d+,2[0-9]{2}\)/)
    expect(svg).not.toMatch(/<script|on\w+=|href=/i)
  })
  it('detail presets change how much is traced, colours option reaches the tracer', () => {
    const o = (d: 'smooth' | 'standard' | 'fine') => tracerOptions(8, d)
    expect(o('smooth').pathomit as number).toBeGreaterThan(o('standard').pathomit as number)
    expect(o('fine').pathomit as number).toBeLessThan(o('standard').pathomit as number)
    expect(o('standard').numberofcolors).toBe(8)
    expect(o('standard').viewbox).toBe(true)
  })
  it('rejects broken input instead of returning garbage', () => {
    expect(() => traceImageData({ width: 0, height: 0, data: new Uint8ClampedArray(0) }, 4, 'standard')).toThrow()
    expect(() => traceImageData({ width: 10, height: 10, data: new Uint8ClampedArray(8) }, 4, 'standard')).toThrow()
  })
  it('shrinks big pictures to the trace size and never enlarges', () => {
    expect(traceSize(4000, 2000)).toEqual({ width: 768, height: 384 })
    expect(traceSize(100, 50)).toEqual({ width: 100, height: 50 })
    expect(traceSize(1, 5000)).toEqual({ width: 1, height: 768 })
  })
})
