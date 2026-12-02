import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../app/App.tsx'
import { generateSample, sampleImage } from '../features/sample/samplePattern.ts'

afterEach(cleanup)

describe('App shell', () => {
  it('renders the hero, an honest status and the privacy line', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('把照片变成能照着拼的拼豆图纸')
    expect(screen.getByTestId('hero-upload').textContent).toBe('上传照片')
    expect(screen.getByTestId('hero-sample').textContent).toBe('试试范例')
    expect(screen.getByRole('button', { name: '生成图纸' })).toBeTruthy()
    expect(screen.getByText(/不会把照片发送到任何服务器/)).toBeTruthy()
    expect(screen.getByText(/与这些品牌无关/)).toBeTruthy()
  })

  it('never mentions DSH/Python as a requirement for web users, except to say they are not needed', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const { container } = render(<App />)
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/Cordis|RPC|MCP/)
  })

  it('is a product, not a dev build: no version chip, no "coming soon", no engine jargon on the main page', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const { container } = render(<App />)
    // 「高級：讓邊緣更清晰」是收合的進階區，不算主頁文字
    const main = container.cloneNode(true) as HTMLElement
    main.querySelector('[data-testid="advanced"]')?.remove()
    const text = main.textContent ?? ''
    expect(text).not.toMatch(/开发版|即将提供|ciede2000|DSH|Python|消毒|点阵化/)
    // 4 步進度、定製服務入口、聯絡作者（沒有收款碼）
    expect(screen.getByTestId('stepper').querySelectorAll('li')).toHaveLength(4)
    expect(screen.getByRole('heading', { name: '定制服务：手工精修图纸' })).toBeTruthy()
    expect(screen.getByTestId('contact-maker').getAttribute('href')).toMatch(/^https:\/\/github\.com\/Ya-MiC\/ymzz-bead-atlas\/issues\/new/)
  })

  it('switches the whole shell to Traditional Chinese and English', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<App />)
    fireEvent.change(screen.getByTestId('app-lang'), { target: { value: 'zh-Hant' } })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('把照片變成能照著拼的拼豆圖紙')
    fireEvent.change(screen.getByTestId('app-lang'), { target: { value: 'en' } })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Turn a photo/)
    expect(document.documentElement.lang).toBe('en')
    fireEvent.change(screen.getByTestId('app-lang'), { target: { value: 'zh-CN' } })
  })
})

describe('sample generation', () => {
  it('is deterministic and uses at most 6 colours', async () => {
    const a = await generateSample()
    const b = await generateSample()
    expect(a.cells).toEqual(b.cells)
    expect(a.metrics.usedColors).toBeLessThanOrEqual(6)
    expect(a.metrics.totalBeads + a.metrics.emptyCells).toBe(256)
    expect(a.materials.reduce((s, m) => s + m.count, 0)).toBe(a.metrics.totalBeads)
  })
  it('sample image has transparent background cells', () => {
    const img = sampleImage()
    expect(img.data[3]).toBe(0)
  })
})
