/**
 * 本機向量化服務（百度 Unlimited-SVG 的 vLLM／OpenAI 相容介面）。
 * 介面與提示詞取自官方 README（https://github.com/baidu/Unlimited-SVG ，2026-12-02 查證）：
 *   POST {base}/chat/completions，內容＝一張 2048×2048 PNG（長邊縮到 2048、置中、灰底 127）＋文字 "<image> SVG:"，
 *   temperature 預設 0、max_tokens 30000、串流輸出；回傳文字中含 <svg>…</svg>。
 * 這個模組不碰 DOM：圖片前處理在 prepare.ts。所有網路呼叫都只打使用者填的位址，且位址檢查在送出前做。
 */
import type { VectorizeSettings } from './settings.ts'

export const ENDPOINT_PROMPT = '<image> SVG:'
export const ENDPOINT_PAD = 2048
export const ENDPOINT_MAX_TOKENS = 30000
/** 回傳文字上限：超過就中止（正常輸出約 10k–30k 詞元，不會到這麼大）。 */
export const ENDPOINT_MAX_CHARS = 8 * 1024 * 1024
export const HEALTH_TIMEOUT_MS = 6000

export type EndpointErrorKind = 'invalid-url' | 'remote-blocked' | 'unreachable' | 'http' | 'bad-response' | 'timeout' | 'incomplete' | 'too-large' | 'aborted'
export class EndpointError extends Error {
  readonly kind: EndpointErrorKind
  readonly status: number | undefined
  constructor(kind: EndpointErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'EndpointError'
    this.kind = kind
    this.status = status
  }
}

export interface ParsedEndpoint {
  /** 規範化後的 base（結尾沒有斜線，路徑至少是 /v1） */
  base: string
  host: string
  loopback: boolean
}

export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost')) return true
  if (h === '::1') return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  return Boolean(m && Number(m[1]) === 127 && m.slice(1).every((p) => Number(p) <= 255))
}

/** 檢查並規範化位址。只收 http／https；不收帶使用者名稱密碼、查詢字串或片段的位址。 */
export function parseEndpointUrl(input: string): ParsedEndpoint {
  let u: URL
  try {
    u = new URL(input.trim())
  } catch {
    throw new EndpointError('invalid-url', 'invalid url')
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || u.search || u.hash) throw new EndpointError('invalid-url', 'invalid url')
  let path = u.pathname.replace(/\/+$/, '')
  if (path === '') path = '/v1'
  return { base: `${u.origin}${path}`, host: u.host, loopback: isLoopbackHost(u.hostname) }
}

/** 送出前的總檢查：非本機位址必須由使用者明確允許。 */
export function resolveEndpoint(s: VectorizeSettings['endpoint']): ParsedEndpoint {
  const p = parseEndpointUrl(s.url)
  if (!p.loopback && !s.allowRemote) throw new EndpointError('remote-blocked', 'remote endpoint not allowed')
  return p
}

export type HealthResult =
  | { state: 'ok'; models: string[] }
  | { state: 'ok-no-model'; models: string[] }
  | { state: 'empty' }
  | { state: 'error'; kind: Exclude<EndpointErrorKind, 'incomplete' | 'too-large'>; status?: number }

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** 健康檢查：GET {base}/models（vLLM 的 OpenAI 相容清單）。不送任何圖片。 */
export async function checkHealth(s: VectorizeSettings['endpoint'], fetchImpl: FetchLike = fetch, timeoutMs = HEALTH_TIMEOUT_MS): Promise<HealthResult> {
  let target: ParsedEndpoint
  try {
    target = resolveEndpoint(s)
  } catch (e) {
    return { state: 'error', kind: e instanceof EndpointError && e.kind === 'remote-blocked' ? 'remote-blocked' : 'invalid-url' }
  }
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, timeoutMs)
  try {
    const res = await fetchImpl(`${target.base}/models`, { method: 'GET', signal: ctrl.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
    if (!res.ok) return { state: 'error', kind: 'http', status: res.status }
    let body: unknown
    try {
      body = await res.json()
    } catch {
      return { state: 'error', kind: 'bad-response' }
    }
    const data = (body as { data?: unknown } | null)?.data
    if (!Array.isArray(data)) return { state: 'error', kind: 'bad-response' }
    const models = data.map((m) => (m as { id?: unknown })?.id).filter((id): id is string => typeof id === 'string')
    if (models.length === 0) return { state: 'empty' }
    return models.includes(s.model) ? { state: 'ok', models } : { state: 'ok-no-model', models }
  } catch {
    return { state: 'error', kind: timedOut ? 'timeout' : 'unreachable' }
  } finally {
    clearTimeout(timer)
  }
}

/** ImageOps.pad 的幾何：長邊縮到 size，置中。回傳圖片在 size×size 畫布裡的位置。 */
export function padGeometry(width: number, height: number, size = ENDPOINT_PAD): { x: number; y: number; w: number; h: number } {
  const scale = size / Math.max(width, height)
  const w = Math.max(1, Math.min(size, Math.round(width * scale)))
  const h = Math.max(1, Math.min(size, Math.round(height * scale)))
  return { x: Math.round((size - w) / 2), y: Math.round((size - h) / 2), w, h }
}

/** 從模型輸出取出 <svg>…</svg>；沒有完整標籤就丟 incomplete。 */
export function extractSvg(raw: string): string {
  const m = /<svg\b[\s\S]*?<\/svg>/i.exec(raw)
  if (!m) throw new EndpointError('incomplete', 'incomplete svg')
  return m[0]
}

export function buildRequestBody(model: string, temperature: number, dataUrl: string): Record<string, unknown> {
  return {
    model,
    messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: dataUrl } }, { type: 'text', text: ENDPOINT_PROMPT }] }],
    temperature,
    top_p: 1,
    max_tokens: ENDPOINT_MAX_TOKENS,
    stream: true,
    top_k: 0,
    repetition_penalty: 1,
  }
}

/** 解析 SSE（data: {...}\n\n），累積 choices[0].delta.content；遇到 [DONE] 停止。 */
export async function readSseText(body: ReadableStream<Uint8Array>, onChars?: (n: number) => void, maxChars = ENDPOINT_MAX_CHARS): Promise<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let out = ''
  let done = false
  const handleLine = (line: string) => {
    if (!line.startsWith('data:')) return
    const payload = line.slice(5).trim()
    if (payload === '') return
    if (payload === '[DONE]') {
      done = true
      return
    }
    try {
      const chunk = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string }; text?: string; message?: { content?: string } }> }
      const c = chunk.choices?.[0]
      const piece = c?.delta?.content ?? c?.message?.content ?? c?.text
      if (typeof piece === 'string' && piece) {
        out += piece
        onChars?.(out.length)
      }
    } catch {
      /* 忽略不是 JSON 的行（例如註解心跳） */
    }
  }
  try {
    while (!done) {
      const { value, done: end } = await reader.read()
      if (end) break
      buffer += decoder.decode(value, { stream: true })
      let nl: number
      while (!done && (nl = buffer.indexOf('\n')) >= 0) {
        handleLine(buffer.slice(0, nl).replace(/\r$/, ''))
        buffer = buffer.slice(nl + 1)
      }
      if (out.length > maxChars) throw new EndpointError('too-large', 'reply too large')
    }
    if (buffer && !done) handleLine(buffer.replace(/\r$/, ''))
  } finally {
    try {
      await reader.cancel()
    } catch {
      /* 已結束 */
    }
  }
  return out
}

export interface RequestHooks {
  onChars?: (n: number) => void
  signal?: AbortSignal
  fetchImpl?: FetchLike
}

/** 把一張已前處理好的 PNG（data URL）送去轉成 SVG 字串。失敗丟 EndpointError；使用者取消丟 kind='aborted'。 */
export async function requestSvg(s: VectorizeSettings['endpoint'], dataUrl: string, hooks: RequestHooks = {}): Promise<string> {
  const target = resolveEndpoint(s)
  const fetchImpl = hooks.fetchImpl ?? fetch
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, s.timeoutMin * 60_000)
  const onAbort = () => ctrl.abort()
  if (hooks.signal) {
    if (hooks.signal.aborted) ctrl.abort()
    else hooks.signal.addEventListener('abort', onAbort, { once: true })
  }
  try {
    let res: Response
    try {
      res = await fetchImpl(`${target.base}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify(buildRequestBody(s.model, s.temperature, dataUrl)),
        signal: ctrl.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
    } catch {
      throw new EndpointError(timedOut ? 'timeout' : hooks.signal?.aborted ? 'aborted' : 'unreachable', 'request failed')
    }
    if (!res.ok) throw new EndpointError('http', `http ${res.status}`, res.status)
    let text: string
    try {
      if ((res.headers.get('content-type') ?? '').includes('application/json')) {
        // 伺服器沒有串流、一次回完整 JSON
        const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
        const c = j.choices?.[0]?.message?.content
        if (typeof c !== 'string') throw new EndpointError('bad-response', 'no content')
        if (c.length > ENDPOINT_MAX_CHARS) throw new EndpointError('too-large', 'reply too large')
        text = c
      } else {
        if (!res.body) throw new EndpointError('bad-response', 'no body')
        text = await readSseText(res.body, hooks.onChars)
      }
    } catch (e) {
      if (e instanceof EndpointError) throw e
      throw new EndpointError(timedOut ? 'timeout' : hooks.signal?.aborted ? 'aborted' : 'unreachable', 'stream failed')
    }
    return extractSvg(text)
  } finally {
    clearTimeout(timer)
    hooks.signal?.removeEventListener('abort', onAbort)
  }
}

/** 目前設定下，圖片會被送去哪個主機；沒選本機服務或位址無效時回 null（給介面的隱私說明用）。 */
export function activeEndpointHost(method: string, s: VectorizeSettings['endpoint']): string | null {
  if (method !== 'endpoint') return null
  try {
    const p = parseEndpointUrl(s.url)
    return p.loopback || s.allowRemote ? p.host : null
  } catch {
    return null
  }
}
