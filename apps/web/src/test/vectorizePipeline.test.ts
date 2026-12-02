import { describe, expect, it, vi } from 'vitest'
import { EndpointError } from '../engine/vectorize/endpoint.ts'
import { vectorizeRaster, type VectorizeDeps } from '../engine/vectorize/pipeline.ts'
import { DEFAULT_SETTINGS, normalizeSettings } from '../engine/vectorize/settings.ts'
import { SvgError } from '../engine/svg.ts'

const original = new File([new Uint8Array([1, 2, 3])], 'cat.png', { type: 'image/png' })
const rasterized = new File([new Uint8Array([9])], 'cat.png', { type: 'image/png' })
const cropped = new File([new Uint8Array([8])], 'cat.png', { type: 'image/png' })
const geom = { x: 0, y: 512, w: 2048, h: 1024 }

function deps(over: Partial<VectorizeDeps> = {}): VectorizeDeps {
  return {
    trace: vi.fn(async () => '<svg viewBox="0 0 2 2"/>'),
    prepare: vi.fn(async () => ({ dataUrl: 'data:image/png;base64,AA', geometry: geom })),
    requestSvg: vi.fn(async () => '<svg viewBox="0 0 2048 2048"/>'),
    rasterize: vi.fn(async () => rasterized),
    crop: vi.fn(async () => cropped),
    ...over,
  }
}
const withMethod = (m: 'builtin' | 'tracer' | 'endpoint') => normalizeSettings({ ...DEFAULT_SETTINGS, method: m })

describe('vectorizeRaster', () => {
  it('builtin: returns the original file and touches nothing', async () => {
    const d = deps()
    const r = await vectorizeRaster(original, withMethod('builtin'), {}, d)
    expect(r).toEqual({ file: original, used: 'builtin', fellBack: false })
    expect(d.trace).not.toHaveBeenCalled()
    expect(d.prepare).not.toHaveBeenCalled()
    expect(d.requestSvg).not.toHaveBeenCalled()
  })
  it('tracer: traces, rasterises through the SVG sanitiser path, never contacts the endpoint', async () => {
    const d = deps()
    const r = await vectorizeRaster(original, withMethod('tracer'), {}, d)
    expect(r).toEqual({ file: rasterized, used: 'tracer', fellBack: false })
    expect(d.trace).toHaveBeenCalledWith(original, 16, 'standard', undefined)
    expect(d.requestSvg).not.toHaveBeenCalled()
  })
  it('endpoint: pads, requests, rasterises, then crops back to the original area', async () => {
    const d = deps()
    const r = await vectorizeRaster(original, withMethod('endpoint'), {}, d)
    expect(r).toEqual({ file: cropped, used: 'endpoint', fellBack: false })
    expect(d.crop).toHaveBeenCalledWith(rasterized, geom)
    expect(d.trace).not.toHaveBeenCalled()
  })
  it('endpoint unreachable → falls back to the ORIGINAL file with a reason, no throw', async () => {
    const d = deps({ requestSvg: vi.fn(async () => { throw new EndpointError('unreachable', 'x') }) })
    const r = await vectorizeRaster(original, withMethod('endpoint'), {}, d)
    expect(r.file).toBe(original)
    expect(r.fellBack).toBe(true)
    expect(r.used).toBe('builtin')
    expect(r.reason).toEqual({ key: 'vec.err.unreachable' })
    expect(d.crop).not.toHaveBeenCalled()
  })
  it.each([
    [new EndpointError('http', 'x', 502), { key: 'vec.err.http', vars: { status: 502 } }],
    [new EndpointError('timeout', 'x'), { key: 'vec.err.timeout' }],
    [new EndpointError('incomplete', 'x'), { key: 'vec.err.incomplete' }],
    [new EndpointError('bad-response', 'x'), { key: 'vec.err.incomplete' }],
    [new EndpointError('too-large', 'x'), { key: 'vec.err.tooLarge' }],
    [new EndpointError('remote-blocked', 'x'), { key: 'vec.err.remote' }],
  ])('maps %s to a friendly reason', async (err, reason) => {
    const d = deps({ requestSvg: vi.fn(async () => { throw err }) })
    const r = await vectorizeRaster(original, withMethod('endpoint'), {}, d)
    expect(r.fellBack).toBe(true)
    expect(r.reason).toEqual(reason)
  })
  it('an unusable SVG (sanitiser rejects it) falls back too', async () => {
    const d = deps({ rasterize: vi.fn(async () => { throw new SvgError('bad') }) })
    const r = await vectorizeRaster(original, withMethod('endpoint'), {}, d)
    expect(r).toMatchObject({ fellBack: true, reason: { key: 'vec.err.invalidSvg' } })
  })
  it('tracer failure falls back with the tracer reason', async () => {
    const d = deps({ trace: vi.fn(async () => { throw new Error('boom') }) })
    expect(await vectorizeRaster(original, withMethod('tracer'), {}, d)).toMatchObject({ fellBack: true, file: original, reason: { key: 'vec.err.tracer' } })
  })
  it('user cancel rejects with AbortError (the picture is NOT silently used)', async () => {
    const ctrl = new AbortController()
    const d = deps({ requestSvg: vi.fn(async () => { throw new EndpointError('aborted', 'x') }) })
    await expect(vectorizeRaster(original, withMethod('endpoint'), { signal: ctrl.signal }, d)).rejects.toMatchObject({ name: 'AbortError' })
    ctrl.abort()
    await expect(vectorizeRaster(original, withMethod('tracer'), { signal: ctrl.signal }, deps())).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('forwards progress characters from the endpoint', async () => {
    const d = deps({ requestSvg: vi.fn(async (_s, _u, hooks) => { hooks?.onChars?.(42); return '<svg/>' }) })
    const seen: number[] = []
    await vectorizeRaster(original, withMethod('endpoint'), { onEndpointChars: (n) => seen.push(n) }, d)
    expect(seen).toEqual([42])
  })
})
