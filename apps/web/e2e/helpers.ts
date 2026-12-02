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

/** 上傳一張 w×h 的 PNG：左半紅（#e02020）、右半藍（#2040e0）。 */
export async function uploadBlocks(page: Page, w: number, h: number, name = 'blocks.png'): Promise<void> {
  await page.evaluate(
    async ({ w, h, name }) => {
      const c = new OffscreenCanvas(w, h)
      const g = c.getContext('2d')!
      g.fillStyle = '#e02020'
      g.fillRect(0, 0, w / 2, h)
      g.fillStyle = '#2040e0'
      g.fillRect(w / 2, 0, w / 2, h)
      const blob = await c.convertToBlob({ type: 'image/png' })
      const input = document.querySelector<HTMLInputElement>('input[type="file"][accept^="image/"]')!
      const dt = new DataTransfer()
      dt.items.add(new File([blob], name, { type: 'image/png' }))
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    },
    { w, h, name },
  )
}

/** 讀裁切預覽圖（img.crop-img）在原始像素座標的顏色。 */
export async function sampleCropImage(page: Page, points: Array<[number, number]>): Promise<Array<[number, number, number, number]>> {
  return page.locator('img.crop-img').evaluate(async (el, pts) => {
    const img = el as HTMLImageElement
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    return pts.map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data) as [number, number, number, number])
  }, points)
}

/**
 * 產品化後新使用者的預設是 MARD 52×52 迷你板（固定尺寸）。舊測試驗的是「按裁切比例、寬 48」的行為，
 * 上傳後先切回那個模式再繼續（功能本身沒變，只是預設值不同）。
 */
export async function useCropRatio(page: Page, width = 48): Promise<void> {
  await page.getByLabel('常用尺寸').selectOption('ratio')
  await page.getByRole('button', { name: '整张图' }).click()
  await page.getByLabel('宽度（格）').fill(String(width))
}
