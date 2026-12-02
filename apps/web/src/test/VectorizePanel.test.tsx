import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VectorizePanel } from '../features/settings/VectorizePanel.tsx'
import { resetSettingsForTests, getSettings } from '../engine/vectorize/store.ts'
import { SETTINGS_KEY } from '../engine/vectorize/settings.ts'
import { setLocale } from '../i18n/index.ts'

const okList = (id = 'Unlimited-SVG') => async () => new Response(JSON.stringify({ data: [{ id }] }), { status: 200, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  localStorage.clear()
  resetSettingsForTests()
  setLocale('zh-CN')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  resetSettingsForTests()
  setLocale('zh-CN')
})

describe('VectorizePanel', () => {
  it('lists the four options, the built-in one is selected, and nothing is fetched on render', () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    render(<VectorizePanel />)
    for (const id of ['builtin', 'tracer', 'endpoint', 'cli']) expect(screen.getByTestId(`vec-card-${id}`)).toBeTruthy()
    expect(screen.getByTestId('vec-card-builtin').getAttribute('data-selected')).toBe('true')
    expect(screen.getByTestId('vec-card-tracer').getAttribute('data-selected')).toBe('false')
    expect(f).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
  it('states honest requirements for the Baidu model and links to the official pages', () => {
    render(<VectorizePanel />)
    const card = screen.getByTestId('vec-card-endpoint')
    const text = card.textContent ?? ''
    expect(text).toMatch(/MIT/)
    expect(text).toMatch(/6\.7 GB/)
    expect(text).toMatch(/3\.34B/)
    expect(text).toMatch(/BF16/)
    expect(text).toMatch(/没有 CPU 路径/)
    expect(text).toMatch(/没有实测/)
    const hrefs = within(card).getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('https://github.com/baidu/Unlimited-SVG')
    expect(hrefs).toContain('https://huggingface.co/baidu/Unlimited-SVG')
    for (const a of within(card).getAllByRole('link')) expect(a.getAttribute('rel')).toContain('noopener')
  })
  it('selecting the tracer persists to localStorage; the CLI card has no Use button', () => {
    render(<VectorizePanel />)
    fireEvent.click(screen.getByTestId('vec-use-tracer'))
    expect(getSettings().method).toBe('tracer')
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).method).toBe('tracer')
    expect(screen.getByTestId('vec-card-tracer').getAttribute('data-selected')).toBe('true')
    expect((screen.getByTestId('vec-use-tracer') as HTMLButtonElement).disabled).toBe(true)
    expect(within(screen.getByTestId('vec-card-cli')).queryByRole('button', { name: /选用/ })).toBeNull()
    expect(screen.getByTestId('vec-card-cli').textContent).toMatch(/仅指南/)
  })
  it('tracer options (colours, detail) are saved', () => {
    render(<VectorizePanel />)
    fireEvent.change(screen.getByTestId('vec-tracer-colors'), { target: { value: '8' } })
    fireEvent.change(screen.getByTestId('vec-tracer-detail'), { target: { value: 'fine' } })
    expect(getSettings().tracer).toEqual({ colors: 8, detail: 'fine' })
    fireEvent.change(screen.getByTestId('vec-tracer-colors'), { target: { value: '500' } }) // 超出範圍：不寫入
    expect(getSettings().tracer.colors).toBe(8)
  })
  it('endpoint: cannot be selected before a passing check; passing check enables it; failing check shows why', async () => {
    const f = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(okList())
    render(<VectorizePanel fetchImpl={f} />)
    const use = () => screen.getByTestId('vec-use-endpoint') as HTMLButtonElement
    expect(use().disabled).toBe(true)
    expect(screen.getByTestId('vec-health').textContent).toMatch(/还没检测/)
    await act(async () => void fireEvent.click(screen.getByTestId('vec-check')))
    await waitFor(() => expect(screen.getByTestId('vec-health').getAttribute('data-tone')).toBe('ok'))
    expect(f).toHaveBeenCalledTimes(1)
    expect(String(f.mock.calls[0]?.[0])).toBe('http://127.0.0.1:10000/v1/models')
    expect(use().disabled).toBe(false)
    fireEvent.click(use())
    expect(getSettings().method).toBe('endpoint')
    expect(screen.getByTestId('vec-card-endpoint').getAttribute('data-selected')).toBe('true')
    // 停止使用 → 回到內建
    fireEvent.click(screen.getByTestId('vec-stop-endpoint'))
    expect(getSettings().method).toBe('builtin')
  })
  it('endpoint check failures are explained (unreachable, wrong model name) and keep Use disabled', async () => {
    let mode: 'down' | 'other' = 'down'
    const f = vi.fn(async () => {
      if (mode === 'down') throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({ data: [{ id: 'something-else' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    render(<VectorizePanel fetchImpl={f} />)
    await act(async () => void fireEvent.click(screen.getByTestId('vec-check')))
    await waitFor(() => expect(screen.getByTestId('vec-health').textContent).toMatch(/连不上 127\.0\.0\.1:10000/))
    expect(screen.getByTestId('vec-health').textContent).toMatch(/CORS/)
    mode = 'other'
    await act(async () => void fireEvent.click(screen.getByTestId('vec-check')))
    await waitFor(() => expect(screen.getByTestId('vec-health').textContent).toMatch(/没有找到名为“Unlimited-SVG”的模型.*something-else/))
    expect((screen.getByTestId('vec-use-endpoint') as HTMLButtonElement).disabled).toBe(true)
  })
  it('editing the address resets the previous check result (no stale green)', async () => {
    render(<VectorizePanel fetchImpl={okList()} />)
    await act(async () => void fireEvent.click(screen.getByTestId('vec-check')))
    await waitFor(() => expect(screen.getByTestId('vec-health').getAttribute('data-tone')).toBe('ok'))
    fireEvent.change(screen.getByTestId('vec-url'), { target: { value: 'http://127.0.0.1:12345' } })
    expect(screen.getByTestId('vec-health').getAttribute('data-tone')).toBe('idle')
    expect((screen.getByTestId('vec-use-endpoint') as HTMLButtonElement).disabled).toBe(true)
    expect(getSettings().endpoint.url).toBe('http://127.0.0.1:12345')
  })
  it('a non-local address shows a warning, is blocked until allowed, and never reaches fetch while blocked', async () => {
    const f = vi.fn(okList())
    render(<VectorizePanel fetchImpl={f} />)
    fireEvent.change(screen.getByTestId('vec-url'), { target: { value: 'https://gpu.example.com/v1' } })
    expect(screen.getByTestId('vec-remote-warning').textContent).toContain('gpu.example.com')
    expect(screen.queryByTestId('vec-sends-to')).toBeNull()
    await act(async () => void fireEvent.click(screen.getByTestId('vec-check')))
    await waitFor(() => expect(screen.getByTestId('vec-health').textContent).toMatch(/允许非本机地址/))
    expect(f).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('vec-allow-remote'))
    expect(screen.getByTestId('vec-sends-to').textContent).toContain('gpu.example.com')
    await act(async () => void fireEvent.click(screen.getByTestId('vec-check')))
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1))
  })
  it('the endpoint field can be cleared while typing without snapping back; blur restores the saved value', () => {
    render(<VectorizePanel />)
    const url = screen.getByTestId('vec-url') as HTMLInputElement
    fireEvent.change(url, { target: { value: '' } })
    expect(url.value).toBe('')
    expect(getSettings().endpoint.url).toBe('http://127.0.0.1:10000/v1')
    fireEvent.blur(url)
    expect(url.value).toBe('http://127.0.0.1:10000/v1')
  })
  it('switching the language re-renders the panel (zh-Hant, en) and marks the lang attribute', () => {
    render(<VectorizePanel />)
    fireEvent.change(screen.getByTestId('vec-lang'), { target: { value: 'en' } })
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Vectorize models (optional)')
    expect(screen.getByTestId('vectorize-panel').getAttribute('lang')).toBe('en')
    expect(screen.getByTestId('vec-use-tracer').textContent).toBe('Use')
    fireEvent.change(screen.getByTestId('vec-lang'), { target: { value: 'zh-Hant' } })
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('向量化模型（選用）')
    expect(screen.getByTestId('vectorize-panel').getAttribute('lang')).toBe('zh-Hant')
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).locale).toBe('zh-Hant')
  })
  it('shows the step-by-step guide with copyable commands that match the official README', () => {
    render(<VectorizePanel />)
    const guide = screen.getByTestId('vec-guide-endpoint')
    expect(guide.textContent).toMatch(/vllm==0\.33\.0/)
    expect(guide.textContent).toMatch(/--served-model-name Unlimited-SVG/)
    expect(guide.textContent).toMatch(/--host 127\.0\.0\.1 --port 10000/)
    expect(guide.textContent).toMatch(/BASE_SIZE/)
    expect(within(guide).getAllByRole('button', { name: /复制/ }).length).toBe(3)
  })
  it('copy button writes the exact command to the clipboard', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<VectorizePanel />)
    const guide = screen.getByTestId('vec-guide-endpoint')
    await act(async () => void fireEvent.click(within(guide).getAllByRole('button', { name: /复制/ })[2]!))
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(String((writeText.mock.calls as unknown as string[][])[0]![0])).toMatch(/^VLLM_CUDNN_LIB=.*\n.*vllm serve baidu\/Unlimited-SVG/s)
  })
})
