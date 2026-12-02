/**
 * 上傳點陣圖後、裁切前的「向量化」步驟。
 * 原則：使用者沒有選就什麼都不做；選了但失敗，退回原圖並說明原因（絕不卡住、絕不丟掉圖片）；使用者取消則整個取消。
 * 所有 SVG（不論來自描摹或本機服務）都再走一次 sanitizeSvg + 點陣化（engine/svg.ts），和使用者自己上傳的 SVG 同一條路。
 */
import { rasterizeSvg, SvgError } from '../svg.ts'
import { EndpointError, requestSvg, type EndpointErrorKind } from './endpoint.ts'
import type { MessageKey } from '../../i18n/messages.ts'
import type { VectorizeSettings } from './settings.ts'

export type VectorizeUsed = 'builtin' | 'tracer' | 'endpoint'
export interface VectorizeOutcome {
  /** 後面要拿去裁切的檔案（成功時是 PNG，退回時是原檔） */
  file: File
  /** 實際用了哪個方法 */
  used: VectorizeUsed
  /** 是否因失敗而退回原圖 */
  fellBack: boolean
  /** 退回原因的訊息鍵與參數（給介面翻譯） */
  reason?: { key: MessageKey; vars?: Record<string, string | number> }
}

export interface VectorizeHooks {
  signal?: AbortSignal
  onEndpointChars?: (n: number) => void
}

/** 可替換的外部依賴（單元測試用）。 */
export interface VectorizeDeps {
  trace(file: Blob, colors: number, detail: VectorizeSettings['tracer']['detail'], signal?: AbortSignal): Promise<string>
  prepare(file: Blob): Promise<{ dataUrl: string; geometry: { x: number; y: number; w: number; h: number } }>
  requestSvg: typeof requestSvg
  rasterize(svg: string, name: string): Promise<File>
  crop(png: File, geometry: { x: number; y: number; w: number; h: number }): Promise<File>
}

export async function defaultDeps(): Promise<VectorizeDeps> {
  const [{ traceInWorker }, prep] = await Promise.all([import('./traceClient.ts'), import('./prepare.ts')])
  return {
    trace: (file, colors, detail, signal) => traceInWorker(file, colors, detail, signal),
    prepare: prep.prepareForEndpoint,
    requestSvg,
    rasterize: (svg, name) => rasterizeSvg(new File([svg], name.replace(/\.[^.]+$/, '') + '.svg', { type: 'image/svg+xml' })),
    crop: prep.cropToGeometry,
  }
}

const isAbort = (e: unknown): boolean => (e instanceof DOMException && e.name === 'AbortError') || (e instanceof EndpointError && e.kind === 'aborted')

function endpointReason(kind: EndpointErrorKind, status?: number): VectorizeOutcome['reason'] {
  switch (kind) {
    case 'http':
      return { key: 'vec.err.http', vars: { status: status ?? 0 } }
    case 'timeout':
      return { key: 'vec.err.timeout' }
    case 'incomplete':
    case 'bad-response':
      return { key: 'vec.err.incomplete' }
    case 'too-large':
      return { key: 'vec.err.tooLarge' }
    case 'remote-blocked':
    case 'invalid-url':
      return { key: 'vec.err.remote' }
    default:
      return { key: 'vec.err.unreachable' }
  }
}

/** 對一張點陣圖（PNG/JPEG/WebP/GIF）套用目前選的向量化方法。SVG 上傳不經過這裡。 */
export async function vectorizeRaster(file: File, settings: VectorizeSettings, hooks: VectorizeHooks = {}, deps?: VectorizeDeps): Promise<VectorizeOutcome> {
  if (settings.method === 'builtin') return { file, used: 'builtin', fellBack: false }
  const d = deps ?? (await defaultDeps())
  const fallback = (reason: VectorizeOutcome['reason']): VectorizeOutcome => ({ file, used: 'builtin', fellBack: true, ...(reason ? { reason } : {}) })
  try {
    if (hooks.signal?.aborted) throw new DOMException('aborted', 'AbortError')
    if (settings.method === 'tracer') {
      const svg = await d.trace(file, settings.tracer.colors, settings.tracer.detail, hooks.signal)
      return { file: await d.rasterize(svg, file.name), used: 'tracer', fellBack: false }
    }
    const prepared = await d.prepare(file)
    const svg = await d.requestSvg(settings.endpoint, prepared.dataUrl, { ...(hooks.signal ? { signal: hooks.signal } : {}), ...(hooks.onEndpointChars ? { onChars: hooks.onEndpointChars } : {}) })
    const png = await d.rasterize(svg, file.name)
    return { file: await d.crop(png, prepared.geometry), used: 'endpoint', fellBack: false }
  } catch (e) {
    if (isAbort(e)) throw new DOMException('aborted', 'AbortError')
    if (e instanceof EndpointError) return fallback(endpointReason(e.kind, e.status))
    if (e instanceof SvgError) return fallback({ key: 'vec.err.invalidSvg' })
    return fallback({ key: settings.method === 'tracer' ? 'vec.err.tracer' : 'vec.err.decode' })
  }
}
