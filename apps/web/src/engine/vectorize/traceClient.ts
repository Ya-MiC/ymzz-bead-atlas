import type { TraceRequest, TraceResponse } from './trace.worker.ts'
import type { TracerDetail } from './settings.ts'

export type TraceWorkerFactory = () => Worker
// 描摹程式（imagetracerjs）只在這個 Worker 裡；Worker 在第一次真的要描摹時才建立，之前不會載入。
const defaultFactory: TraceWorkerFactory = () => new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' })

let nextId = 1

/** 在背景執行緒描摹，回傳 SVG 字串。signal 中止時 terminate Worker（真的停止計算）。 */
export function traceInWorker(file: Blob, colors: number, detail: TracerDetail, signal?: AbortSignal, factory: TraceWorkerFactory = defaultFactory): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const requestId = nextId++
    const worker = factory()
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort)
      worker.terminate()
    }
    const onAbort = () => {
      cleanup()
      reject(new DOMException('aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    worker.onmessage = (event: MessageEvent<TraceResponse>) => {
      const m = event.data
      if (m.requestId !== requestId) return
      cleanup()
      if (m.type === 'done') resolve(m.svg)
      else reject(new Error(m.message))
    }
    worker.onerror = (event) => {
      cleanup()
      reject(new Error(event.message || 'worker error'))
    }
    const req: TraceRequest = { requestId, file, colors, detail }
    worker.postMessage(req)
  })
}
