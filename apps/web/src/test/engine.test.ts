import { describe, expect, it, vi } from 'vitest'
import { checkDimensions, checkFile, sniffImage } from '../engine/fileCheck.ts'
import { runPipeline } from '../engine/pipeline.ts'
import { CancelledError, GenerateError, startGenerate } from '../engine/workerClient.ts'
import { parsePaletteCsv } from '@ymzz/bead-engine-adapter'

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

describe('file checks', () => {
  it('sniffs by magic bytes, not by extension', () => {
    expect(sniffImage(png)).toBe('png')
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg')
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp')
    expect(sniffImage(new TextEncoder().encode('GIF89a'))).toBe('gif')
    expect(sniffImage(new TextEncoder().encode('<svg xmlns='))).toBeNull()
  })
  it('rejects empty, oversized and unsupported files', () => {
    expect(() => checkFile(0, png)).toThrow(/空/)
    expect(() => checkFile(16 * 1024 * 1024, png)).toThrow(/15 MB/)
    expect(() => checkFile(10, new Uint8Array([1, 2, 3]))).toThrow(/PNG/)
    expect(checkFile(10, png)).toBe('png')
  })
  it('rejects too many pixels', () => {
    expect(() => checkDimensions(12001, 10)).toThrow()
    expect(() => checkDimensions(8000, 6000)).toThrow()
    expect(() => checkDimensions(6000, 6000)).not.toThrow()
  })
})

describe('pipeline', () => {
  const palette = parsePaletteCsv('K,Black,0,0,0\nW,White,255,255,255')
  it('resizes then matches, reporting real stages only', () => {
    const data = new Uint8Array(4 * 4 * 4)
    for (let i = 0; i < 16; i++) data.set(i < 8 ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4)
    const stages: string[] = []
    const r = runPipeline({ width: 4, height: 4, data }, { brandId: 'x', width: 2, height: 0, maxColors: 0, background: '#FFFFFF' }, palette, (s) => stages.push(s))
    expect(stages).toEqual(['resizing', 'matching'])
    expect([r.width, r.height]).toEqual([2, 2])
    expect(r.cells).toEqual(['K', 'K', 'W', 'W'])
    expect(r.palette.map((p) => p.hex)).toEqual(['#000000', '#FFFFFF'])
  })
})

class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  terminated = false
  posted: unknown[] = []
  postMessage(m: unknown) {
    this.posted.push(m)
  }
  terminate() {
    this.terminated = true
  }
  emit(data: unknown) {
    this.onmessage?.({ data } as MessageEvent)
  }
}

describe('worker client', () => {
  const settings = { brandId: 'mard', width: 0, height: 0, maxColors: 8, background: '#FFFFFF' }
  it('forwards stages and resolves, then terminates the worker', async () => {
    const w = new FakeWorker()
    const stages: string[] = []
    const job = startGenerate(new Blob(['x']), settings, (s) => stages.push(s), () => w as unknown as Worker)
    const { requestId } = w.posted[0] as { requestId: number }
    w.emit({ type: 'stage', requestId, stage: 'decoding' })
    w.emit({ type: 'done', requestId, result: { width: 1 }, timings: {} })
    await expect(job.promise).resolves.toMatchObject({ result: { width: 1 } })
    expect(stages).toEqual(['decoding'])
    expect(w.terminated).toBe(true)
  })
  it('cancel terminates immediately and ignores late messages', async () => {
    const w = new FakeWorker()
    const onStage = vi.fn()
    const job = startGenerate(new Blob(['x']), settings, onStage, () => w as unknown as Worker)
    job.cancel()
    await expect(job.promise).rejects.toBeInstanceOf(CancelledError)
    expect(w.terminated).toBe(true)
    const { requestId } = w.posted[0] as { requestId: number }
    w.emit({ type: 'stage', requestId, stage: 'matching' })
    expect(onStage).not.toHaveBeenCalled()
  })
  it('maps worker errors to GenerateError with a code', async () => {
    const w = new FakeWorker()
    const job = startGenerate(new Blob(['x']), settings, () => {}, () => w as unknown as Worker)
    const { requestId } = w.posted[0] as { requestId: number }
    w.emit({ type: 'error', requestId, code: 'unsupported', message: 'nope' })
    const err = await job.promise.catch((e) => e)
    expect(err).toBeInstanceOf(GenerateError)
    expect(err.code).toBe('unsupported')
  })
})
