import { describe, expect, it } from 'vitest'
import { looksLikeSvg, rasterSize, sanitizeSvg, svgIntrinsicSize, SvgError } from '../engine/svg.ts'

const enc = (s: string) => new TextEncoder().encode(s)
describe('SVG input', () => {
  it('detects svg by content, not extension', () => {
    expect(looksLikeSvg(enc('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe(true)
    expect(looksLikeSvg(enc('<?xml version="1.0"?>\n<svg ></svg>'))).toBe(true)
    expect(looksLikeSvg(enc('\ufeff  <svg></svg>'))).toBe(true)
    expect(looksLikeSvg(enc('<html><svg></svg></html>'))).toBe(false)
    expect(looksLikeSvg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false)
  })
  it('strips scripts, foreignObject, event handlers and external references', () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)" width="10" height="10">
      <script>alert(1)</script>
      <foreignObject><iframe src="http://evil"/></foreignObject>
      <image href="http://evil/x.png" onerror="x()"/>
      <use xlink:href="#a"/>
      <rect id="a" width="5" height="5" style="fill:url(http://evil/p)" fill="red" onclick="x()"/>
      <style>@import url(http://evil/a.css); rect{fill:red}</style>
    </svg>`
    const clean = sanitizeSvg(dirty)
    expect(clean).not.toMatch(/script|foreignObject|iframe|onload|onerror|onclick|evil|@import/i)
    expect(clean).toMatch(/xlink:href="#a"/)
    expect(clean).toMatch(/fill="red"/)
  })
  it('rejects non-svg roots, broken xml and entity declarations', () => {
    expect(() => sanitizeSvg('<html></html>')).toThrow(SvgError)
    expect(() => sanitizeSvg('<svg><g></svg>')).toThrow(SvgError)
    expect(() => sanitizeSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>')).toThrow(/实体/)
  })
  it('reads intrinsic size from width/height, viewBox, or defaults', () => {
    expect(svgIntrinsicSize('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"/>')).toEqual({ width: 300, height: 150 })
    expect(svgIntrinsicSize('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"/>')).toEqual({ width: 40, height: 20 })
    expect(svgIntrinsicSize('<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"/>')).toEqual({ width: 1024, height: 1024 })
  })
  it('rasterises the long edge to 2048', () => {
    expect(rasterSize({ width: 40, height: 20 })).toEqual({ width: 2048, height: 1024 })
    expect(rasterSize({ width: 10, height: 30 })).toEqual({ width: 683, height: 2048 })
  })
})
