import { DEFAULT_LOCALE, isLocale, type Locale } from '../../i18n/index.ts'

/**
 * 向量化設定（只存本機 localStorage，不上傳、不統計）。
 * builtin：不轉換（SVG 上傳照舊消毒＋點陣化）；tracer：瀏覽器內描摹；endpoint：使用者自己啟動的本機服務。
 * VTracer／Potrace 命令列只是指南，不是可選的方法（沒有設定）。
 */
export const SETTINGS_KEY = 'bead-atlas.vectorize.v1'

export type MethodId = 'builtin' | 'tracer' | 'endpoint'
export const METHOD_IDS: readonly MethodId[] = ['builtin', 'tracer', 'endpoint']
export type TracerDetail = 'smooth' | 'standard' | 'fine'
export const TRACER_DETAILS: readonly TracerDetail[] = ['smooth', 'standard', 'fine']

export interface VectorizeSettings {
  version: 1
  method: MethodId
  locale: Locale
  tracer: { colors: number; detail: TracerDetail }
  endpoint: { url: string; model: string; temperature: number; timeoutMin: number; allowRemote: boolean }
}

export const ENDPOINT_DEFAULT_URL = 'http://127.0.0.1:10000/v1'
export const ENDPOINT_DEFAULT_MODEL = 'Unlimited-SVG'

export const DEFAULT_SETTINGS: VectorizeSettings = {
  version: 1,
  method: 'builtin',
  locale: DEFAULT_LOCALE,
  tracer: { colors: 16, detail: 'standard' },
  endpoint: { url: ENDPOINT_DEFAULT_URL, model: ENDPOINT_DEFAULT_MODEL, temperature: 0, timeoutMin: 10, allowRemote: false },
}

const clamp = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const str = (v: unknown, fallback: string, max = 300): string => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback)

/** 把任何東西（舊版本、被手改過、壞掉的 JSON）整理成合法設定；永遠不丟例外。 */
export function normalizeSettings(raw: unknown): VectorizeSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const t = (o.tracer && typeof o.tracer === 'object' ? o.tracer : {}) as Record<string, unknown>
  const e = (o.endpoint && typeof o.endpoint === 'object' ? o.endpoint : {}) as Record<string, unknown>
  const d = DEFAULT_SETTINGS
  return {
    version: 1,
    method: METHOD_IDS.includes(o.method as MethodId) ? (o.method as MethodId) : d.method,
    locale: isLocale(o.locale) ? o.locale : d.locale,
    tracer: {
      colors: Math.round(clamp(t.colors, 2, 64, d.tracer.colors)),
      detail: TRACER_DETAILS.includes(t.detail as TracerDetail) ? (t.detail as TracerDetail) : d.tracer.detail,
    },
    endpoint: {
      url: str(e.url, d.endpoint.url, 500),
      model: str(e.model, d.endpoint.model, 120),
      temperature: Math.round(clamp(e.temperature, 0, 2, d.endpoint.temperature) * 100) / 100,
      timeoutMin: Math.round(clamp(e.timeoutMin, 1, 60, d.endpoint.timeoutMin)),
      allowRemote: e.allowRemote === true,
    },
  }
}

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function loadSettings(storage: KeyValueStorage | null): VectorizeSettings {
  if (!storage) return normalizeSettings(null)
  try {
    const text = storage.getItem(SETTINGS_KEY)
    return normalizeSettings(text ? JSON.parse(text) : null)
  } catch {
    return normalizeSettings(null)
  }
}

/** 回傳是否寫入成功（隱私模式或容量滿時 localStorage 會丟例外；設定仍在記憶體裡有效）。 */
export function saveSettings(storage: KeyValueStorage | null, settings: VectorizeSettings): boolean {
  if (!storage) return false
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    return true
  } catch {
    return false
  }
}
