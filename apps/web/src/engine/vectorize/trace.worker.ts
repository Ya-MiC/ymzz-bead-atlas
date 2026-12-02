/// <reference lib="webworker" />
import { traceImageData, traceSize } from './tracer.ts'
import type { TracerDetail } from './settings.ts'

export interface TraceRequest {
  requestId: number
  file: Blob
  colors: number
  detail: TracerDetail
}
export type TraceResponse = { requestId: number; type: 'done'; svg: string } | { requestId: number; type: 'error'; message: string }

const post = (m: TraceResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)

// 描摹在這裡做，不阻塞主執行緒；取消＝主執行緒 terminate 這個 Worker。
self.onmessage = async (event: MessageEvent<TraceRequest>) => {
  const { requestId, file, colors, detail } = event.data
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const size = traceSize(bitmap.width, bitmap.height)
    const canvas = new OffscreenCanvas(size.width, size.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('no canvas')
    // 透明處先墊白（和 Unlimited-SVG 官方前處理一致），避免透明像素被當成黑色
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, size.width, size.height)
    bitmap.close()
    const pixels = ctx.getImageData(0, 0, size.width, size.height)
    post({ requestId, type: 'done', svg: traceImageData(pixels, colors, detail) })
  } catch (e) {
    post({ requestId, type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
}
