/// <reference lib="webworker" />
import { checkDimensions, checkFile, InputError } from '../engine/fileCheck.ts'
import { loadPalette } from '../engine/palettes.ts'
import { runPipeline } from '../engine/pipeline.ts'
import { clampCrop, fullCrop } from '../engine/crop.ts'
import type { WorkerRequest, WorkerResponse } from './protocol.ts'

// 重運算在這裡做，不阻塞主執行緒。取消＝主執行緒 terminate 這個 Worker（真的停止計算）。
const post = (m: WorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { requestId, file, settings } = event.data
  const t0 = performance.now()
  const timings: Record<string, number> = {}
  const mark = (name: string) => (timings[name] = Math.round(performance.now() - t0))
  try {
    post({ type: 'stage', requestId, stage: 'reading' })
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
    checkFile(file.size, head)
    post({ type: 'stage', requestId, stage: 'decoding' })
    // 不讓瀏覽器做色彩空間轉換或預乘，盡量取得原始像素；EXIF 方向與 Pillow exif_transpose 一致
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    checkDimensions(bitmap.width, bitmap.height)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('无法建立画布')
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    // 只取裁切範圍的像素（getImageData 直接截取，不重新取樣）
    const crop = clampCrop(settings.crop ?? fullCrop(canvas.width, canvas.height), canvas.width, canvas.height)
    const pixels = ctx.getImageData(crop.x, crop.y, crop.width, crop.height)
    mark('decoded')
    const palette = await loadPalette(settings.brandId)
    const result = runPipeline(pixels, settings, palette, (stage) => {
      mark(stage)
      post({ type: 'stage', requestId, stage })
    })
    mark('done')
    post({ type: 'done', requestId, result, timings })
  } catch (error) {
    const code = error instanceof InputError ? error.code : 'failed'
    post({ type: 'error', requestId, code, message: error instanceof Error ? error.message : String(error) })
  }
}
