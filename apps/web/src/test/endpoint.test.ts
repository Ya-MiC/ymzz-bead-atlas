import { describe, expect, it, vi } from 'vitest'
import { buildRequestBody, checkHealth, EndpointError, ENDPOINT_PROMPT, extractSvg, isLoopbackHost, padGeometry, parseEndpointUrl, readSseText, requestSvg, resolveEndpoint } from '../engine/vectorize/endpoint.ts'
import { DEFAULT_SETTINGS } from '../engine/vectorize/settings.ts'

const ep = DEFAULT_SETTINGS.endpoint
const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init })
const sseStream = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      const enc = new TextEncoder()
      for (const ch of chunks) c.enqueue(enc.encode(ch))
      c.close()
    },
  })
const sseResponse = (text: string[], init?: ResponseInit) => new Response(sseStream(text), { status: 200, headers: { 'content-type': 'text/event-stream' }, ...init })
const delta = (s: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`

describe('endpoint address rules', () => {
  it('recognises loopback hosts only', () => {
    for (const h of ['localhost', 'LOCALHOST', 'foo.localhost', '127.0.0.1', '127.8.9.10', '::1', '[::1]']) expect(isLoopbackHost(h), h).toBe(true)
    for (const h of ['example.com', '192.168.1.5', '10.0.0.1', '127.0.0.1.evil.com', '128.0.0.1', '0.0.0.0', 'localhost.evil.com']) expect(isLoopbackHost(h), h).toBe(false)
  })
  it('normalises the base URL (adds /v1, strips trailing slashes) and rejects unsafe shapes', () => {
    expect(parseEndpointUrl('http://127.0.0.1:10000').base).toBe('http://127.0.0.1:10000/v1')
    expect(parseEndpointUrl(' http://localhost:8000/v1/ ').base).toBe('http://localhost:8000/v1')
    expect(parseEndpointUrl('http://localhost:8000/custom/v1').base).toBe('http://localhost:8000/custom/v1')
    expect(parseEndpointUrl('https://gpu.example.com/v1').loopback).toBe(false)
    for (const bad of ['', 'not a url', 'ftp://127.0.0.1/v1', 'javascript:alert(1)', 'file:///etc/passwd', 'http://user:pw@127.0.0.1:1/v1', 'http://127.0.0.1:1/v1?key=1', 'http://127.0.0.1:1/v1#x']) {
      expect(() => parseEndpointUrl(bad), bad).toThrow(EndpointError)
    }
  })
  it('refuses a non-local host unless the user allowed it', () => {
    const remote = { ...ep, url: 'http://gpu.example.com:8000/v1' }
    expect(() => resolveEndpoint(remote)).toThrow(/remote/)
    expect(resolveEndpoint({ ...remote, allowRemote: true }).host).toBe('gpu.example.com:8000')
    expect(resolveEndpoint(ep).loopback).toBe(true)
  })
})

describe('health check', () => {
  it('ok: lists models and finds the configured one; sends no body and no credentials', async () => {
    const f = vi.fn(async () => json({ object: 'list', data: [{ id: 'Unlimited-SVG' }] }))
    expect(await checkHealth(ep, f)).toEqual({ state: 'ok', models: ['Unlimited-SVG'] })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:10000/v1/models')
    expect(init.method).toBe('GET')
    expect(init.body).toBeUndefined()
    expect(init.credentials).toBe('omit')
  })
  it('reachable but the model name differs, or no models at all', async () => {
    expect(await checkHealth(ep, async () => json({ data: [{ id: 'other' }] }))).toEqual({ state: 'ok-no-model', models: ['other'] })
    expect(await checkHealth(ep, async () => json({ data: [] }))).toEqual({ state: 'empty' })
  })
  it('classifies failures: http error, not an OpenAI list, network error, timeout', async () => {
    expect(await checkHealth(ep, async () => new Response('nope', { status: 404 }))).toEqual({ state: 'error', kind: 'http', status: 404 })
    expect(await checkHealth(ep, async () => json({ hello: 1 }))).toEqual({ state: 'error', kind: 'bad-response' })
    expect(await checkHealth(ep, async () => new Response('<html>', { status: 200 }))).toEqual({ state: 'error', kind: 'bad-response' })
    expect(await checkHealth(ep, async () => Promise.reject(new TypeError('Failed to fetch')))).toEqual({ state: 'error', kind: 'unreachable' })
    const hang = (_u: string, init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('x', 'AbortError'))))
    expect(await checkHealth(ep, hang, 20)).toEqual({ state: 'error', kind: 'timeout' })
  })
  it('does not even touch the network for an invalid or non-allowed address', async () => {
    const f = vi.fn()
    expect(await checkHealth({ ...ep, url: 'nope' }, f)).toEqual({ state: 'error', kind: 'invalid-url' })
    expect(await checkHealth({ ...ep, url: 'https://evil.example.com/v1' }, f)).toEqual({ state: 'error', kind: 'remote-blocked' })
    expect(f).not.toHaveBeenCalled()
  })
})

describe('image padding and SVG extraction', () => {
  it('matches ImageOps.pad: long edge to 2048, centred', () => {
    expect(padGeometry(1000, 500)).toEqual({ x: 0, y: 512, w: 2048, h: 1024 })
    expect(padGeometry(500, 1000)).toEqual({ x: 512, y: 0, w: 1024, h: 2048 })
    expect(padGeometry(64, 64)).toEqual({ x: 0, y: 0, w: 2048, h: 2048 })
    expect(padGeometry(4096, 1)).toEqual({ x: 0, y: 1024, w: 2048, h: 1 })
  })
  it('extracts the <svg> from surrounding text and rejects incomplete output', () => {
    expect(extractSvg('<think>hm</think>\n<svg viewBox="0 0 1 1"><rect/></svg> trailing')).toBe('<svg viewBox="0 0 1 1"><rect/></svg>')
    expect(() => extractSvg('<svg><rect/>')).toThrow(/incomplete/)
    expect(() => extractSvg('no svg here')).toThrow(EndpointError)
  })
  it('request body follows the official example', () => {
    const b = buildRequestBody('Unlimited-SVG', 0.3, 'data:image/png;base64,AAAA') as Record<string, unknown>
    expect(b).toMatchObject({ model: 'Unlimited-SVG', temperature: 0.3, top_p: 1, max_tokens: 30000, stream: true, top_k: 0, repetition_penalty: 1 })
    const content = (b.messages as Array<{ role: string; content: Array<Record<string, unknown>> }>)[0]!.content
    expect(content[0]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } })
    expect(content[1]).toEqual({ type: 'text', text: ENDPOINT_PROMPT })
    expect(ENDPOINT_PROMPT).toBe('<image> SVG:')
  })
})

describe('streaming reply', () => {
  it('reassembles text across arbitrary chunk boundaries and stops at [DONE]', async () => {
    const full = delta('<svg>') + delta('<rect/>') + delta('</svg>') + 'data: [DONE]\n\n' + delta('IGNORED')
    const parts = [full.slice(0, 17), full.slice(17, 60), full.slice(60)]
    const seen: number[] = []
    const text = await readSseText(sseStream(parts), (n) => seen.push(n))
    expect(text).toBe('<svg><rect/></svg>')
    expect(seen.at(-1)).toBe(18)
  })
  it('ignores comments and non-JSON lines, and caps the reply size', async () => {
    expect(await readSseText(sseStream([': keep-alive\n\n', 'data: {oops\n\n', delta('ok'), 'data: [DONE]\n\n']))).toBe('ok')
    await expect(readSseText(sseStream([delta('x'.repeat(50))]), undefined, 10)).rejects.toMatchObject({ kind: 'too-large' })
  })
})

describe('requestSvg', () => {
  const png = 'data:image/png;base64,AAAA'
  it('posts to the configured address only and returns the SVG, reporting progress', async () => {
    const f = vi.fn(async () => sseResponse([delta('Here: <svg xmlns="http://www.w3.org/2000/svg">'), delta('<rect/></svg>'), 'data: [DONE]\n\n']))
    const chars: number[] = []
    const svg = await requestSvg(ep, png, { fetchImpl: f, onChars: (n) => chars.push(n) })
    expect(svg).toBe('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')
    expect(chars.length).toBeGreaterThan(0)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:10000/v1/chat/completions')
    expect(init.credentials).toBe('omit')
    expect(JSON.parse(String(init.body)).messages[0].content[0].image_url.url).toBe(png)
  })
  it('accepts a non-streaming JSON reply too', async () => {
    const f = async () => json({ choices: [{ message: { content: '<svg><g/></svg>' } }] })
    expect(await requestSvg(ep, png, { fetchImpl: f })).toBe('<svg><g/></svg>')
  })
  it('maps failures to typed errors', async () => {
    await expect(requestSvg(ep, png, { fetchImpl: async () => new Response('x', { status: 503 }) })).rejects.toMatchObject({ kind: 'http', status: 503 })
    await expect(requestSvg(ep, png, { fetchImpl: async () => Promise.reject(new TypeError('Failed to fetch')) })).rejects.toMatchObject({ kind: 'unreachable' })
    await expect(requestSvg(ep, png, { fetchImpl: async () => sseResponse([delta('<svg><rect/>'), 'data: [DONE]\n\n']) })).rejects.toMatchObject({ kind: 'incomplete' })
    await expect(requestSvg({ ...ep, url: 'https://evil.example.com/v1' }, png, { fetchImpl: vi.fn() })).rejects.toMatchObject({ kind: 'remote-blocked' })
  })
  it('user abort is reported as aborted (not as a failure)', async () => {
    const ctrl = new AbortController()
    const hang = (_u: string, init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('x', 'AbortError'))))
    const p = requestSvg(ep, png, { fetchImpl: hang, signal: ctrl.signal })
    ctrl.abort()
    await expect(p).rejects.toMatchObject({ kind: 'aborted' })
  })
  it('times out after the configured minutes', async () => {
    vi.useFakeTimers()
    try {
      const hang = (_u: string, init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('x', 'AbortError'))))
      const p = requestSvg({ ...ep, timeoutMin: 2 }, png, { fetchImpl: hang })
      const assertion = expect(p).rejects.toMatchObject({ kind: 'timeout' })
      await vi.advanceTimersByTimeAsync(2 * 60_000 + 1)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })
})
