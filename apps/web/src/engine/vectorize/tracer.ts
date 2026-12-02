/**
 * 瀏覽器內描摹（imagetracerjs 1.2.6，Unlicense／公共領域）。純函式，不碰 DOM，Worker 與單元測試都能用。
 * 它不是 AI：量化顏色、追輪廓、擬合曲線。
 */
import ImageTracer, { type TracerImageData } from 'imagetracerjs'
import type { TracerDetail } from './settings.ts'

/** 描摹前先縮到這個長邊；描摹時間大致隨像素數成長，768 在一般電腦上約 1–3 秒。 */
export const TRACE_LONG_EDGE = 768

export function tracerOptions(colors: number, detail: TracerDetail): Record<string, unknown> {
  const base = { numberofcolors: colors, colorsampling: 2, colorquantcycles: 3, strokewidth: 1, roundcoords: 1, viewbox: true, desc: false, scale: 1 }
  if (detail === 'smooth') return { ...base, ltres: 2, qtres: 2, pathomit: 24, blurradius: 2, blurdelta: 40 }
  if (detail === 'fine') return { ...base, ltres: 0.5, qtres: 0.5, pathomit: 2, roundcoords: 2 }
  return { ...base, ltres: 1, qtres: 1, pathomit: 8 }
}

export function traceImageData(img: TracerImageData, colors: number, detail: TracerDetail): string {
  if (img.width < 1 || img.height < 1 || img.data.length < img.width * img.height * 4) throw new Error('bad image data')
  const svg = ImageTracer.imagedataToSVG(img, tracerOptions(colors, detail))
  if (!/<svg[\s>]/.test(svg)) throw new Error('tracer returned no svg')
  return svg
}

/** 長邊縮小到不超過 TRACE_LONG_EDGE（不放大）。 */
export function traceSize(width: number, height: number, longEdge = TRACE_LONG_EDGE): { width: number; height: number } {
  const s = Math.min(1, longEdge / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) }
}
