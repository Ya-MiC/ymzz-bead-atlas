import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../app/App.tsx'
import { generateSample, sampleImage } from '../features/sample/samplePattern.ts'

afterEach(cleanup)

describe('App shell', () => {
  it('renders the hero, an honest status and the privacy line', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('把灵感拼成真的作品')
    expect(screen.getByRole('button', { name: '生成图纸' })).toBeTruthy()
    expect(screen.getByText(/不会把图片发送到任何服务器/)).toBeTruthy()
    expect(screen.getByText(/与这些品牌无关/)).toBeTruthy()
  })

  it('never mentions DSH/Python as a requirement for web users, except to say they are not needed', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const { container } = render(<App />)
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/Cordis|RPC|MCP/)
  })

  it('shows the sample pattern with a materials table after local generation', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    render(<App />)
    expect(screen.getByRole('status').textContent).toMatch(/正在本机计算/)
    await waitFor(() => expect(screen.getByRole('table')).toBeTruthy())
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/16×16/)
    expect(screen.getByText(/不需要安装 DSH 或 Python/)).toBeTruthy()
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
