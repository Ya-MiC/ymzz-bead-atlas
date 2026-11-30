import type { GenerateSettings, PipelineResult, Stage } from './pipeline.ts'
import type { WorkerRequest, WorkerResponse } from '../workers/protocol.ts'

export class CancelledError extends Error {
  constructor() {
    super('已取消')
  }
}
export class GenerateError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export interface GenerateJob {
  promise: Promise<{ result: PipelineResult; timings: Record<string, number> }>
  /** 立即 terminate Worker；promise 以 CancelledError 拒絕 */
  cancel(): void
}

let nextId = 1
export type WorkerFactory = () => Worker
const defaultFactory: WorkerFactory = () => new Worker(new URL('../workers/generate.worker.ts', import.meta.url), { type: 'module' })

/** 每個任務一個 Worker：取消時直接 terminate，不留半套計算。 */
export function startGenerate(file: Blob, settings: GenerateSettings, onStage: (s: Stage) => void, factory: WorkerFactory = defaultFactory): GenerateJob {
  const requestId = nextId++
  const worker = factory()
  let settle: { resolve: (v: { result: PipelineResult; timings: Record<string, number> }) => void; reject: (e: Error) => void } | null = null
  const promise = new Promise<{ result: PipelineResult; timings: Record<string, number> }>((resolve, reject) => (settle = { resolve, reject }))
  const finish = () => {
    worker.terminate()
    settle = null
  }
  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const m = event.data
    if (m.requestId !== requestId || !settle) return
    if (m.type === 'stage') onStage(m.stage)
    else if (m.type === 'done') {
      settle.resolve({ result: m.result, timings: m.timings })
      finish()
    } else {
      settle.reject(new GenerateError(m.code, m.message))
      finish()
    }
  }
  worker.onerror = (event) => {
    settle?.reject(new GenerateError('worker', event.message || 'Worker 发生错误'))
    finish()
  }
  const request: WorkerRequest = { type: 'generate', requestId, file, settings }
  worker.postMessage(request)
  return {
    promise,
    cancel() {
      if (!settle) return
      settle.reject(new CancelledError())
      finish()
    },
  }
}
