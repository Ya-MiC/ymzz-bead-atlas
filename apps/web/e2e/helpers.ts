import type { Page } from '@playwright/test'

/** 頁內畫一張彩色漸層＋色塊的 PNG，經由檔案輸入上傳（不用依賴檔案）。 */
export async function uploadSynthetic(page: Page, size: number, name = 'synthetic.png'): Promise<void> {
  await page.evaluate(
    async ({ size, name }) => {
      const c = new OffscreenCanvas(size, size)
      const g = c.getContext('2d')!
      const grad = g.createLinearGradient(0, 0, size, size)
      for (let i = 0; i <= 6; i++) grad.addColorStop(i / 6, `hsl(${i * 55} 75% 55%)`)
      g.fillStyle = grad
      g.fillRect(0, 0, size, size)
      for (let i = 0; i < 12; i++) {
        g.fillStyle = `hsl(${i * 30} 80% ${30 + (i % 4) * 12}%)`
        g.beginPath()
        g.arc(((i * 37) % 100) * (size / 100), ((i * 53) % 100) * (size / 100), size / 14, 0, Math.PI * 2)
        g.fill()
      }
      const blob = await c.convertToBlob({ type: 'image/png' })
      const input = document.querySelector<HTMLInputElement>('input[type="file"][accept^="image/"]')!
      const dt = new DataTransfer()
      dt.items.add(new File([blob], name, { type: 'image/png' }))
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    },
    { size, name },
  )
}

export interface OverlaySample {
  alpha: number
  r: number
  g: number
  b: number
}

/** 讀懸停層某個 CSS 座標的像素。 */
export async function sampleOverlay(page: Page, x: number, y: number): Promise<OverlaySample> {
  return page.getByTestId('pattern-overlay').evaluate(
    (el, p) => {
      const c = el as HTMLCanvasElement
      const dpr = c.width / c.getBoundingClientRect().width
      const d = c.getContext('2d')!.getImageData(Math.round(p.x * dpr), Math.round(p.y * dpr), 1, 1).data
      return { r: d[0]!, g: d[1]!, b: d[2]!, alpha: d[3]! }
    },
    { x, y },
  )
}

export async function overlayData(page: Page): Promise<Record<string, string>> {
  return page.getByTestId('pattern-overlay').evaluate((el) => ({ ...(el as HTMLElement).dataset }) as Record<string, string>)
}
