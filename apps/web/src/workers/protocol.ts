import type { GenerateSettings, PipelineResult, Stage } from '../engine/pipeline.ts'

export type WorkerRequest = { type: 'generate'; requestId: number; file: Blob; settings: GenerateSettings }
export type WorkerResponse =
  | { type: 'stage'; requestId: number; stage: Stage }
  | { type: 'done'; requestId: number; result: PipelineResult; timings: Record<string, number> }
  | { type: 'error'; requestId: number; code: string; message: string }
