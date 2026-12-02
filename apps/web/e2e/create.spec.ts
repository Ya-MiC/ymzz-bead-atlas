import { expect, test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { useCropRatio } from './helpers.ts'

const IMAGE = fileURLToPath(new URL('../../../tests/golden/images/resize-photo-48.png', import.meta.url))
const SHOTS = process.env.SHOTS_DIR

/** 頁內畫 200×100：左半紅、右半藍，用來驗證裁切真的只取框內像素 */
async function uploadTwoTone(page: Page) {
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(200, 100)
    const g = c.getContext('2d')!
    g.fillStyle = '#e02020'
    g.fillRect(0, 0, 100, 100)
    g.fillStyle = '#2040e0'
    g.fillRect(100, 0, 100, 100)
    const blob = await c.convertToBlob({ type: 'image/png' })
    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept^="image/"]')!
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'two-tone.png', { type: 'image/png' }))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

test('settings preview: square crop, grid size and physical size', async ({ page }, info) => {
  await page.goto('/')
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles(IMAGE)
  await useCropRatio(page)
  await expect(page.getByTestId('crop-size')).toHaveText('220×160 像素')
  await expect(page.getByTestId('grid-summary')).toContainText('48×35 格')
  await page.getByRole('button', { name: '正方形' }).click()
  await expect(page.getByTestId('crop-size')).toHaveText('160×160 像素')
  await expect(page.getByTestId('grid-summary')).toContainText('48×48 格')
  await expect(page.getByTestId('grid-summary')).toContainText('24.0×24.0 厘米') // MARD 5 mm
  // 換色卡：Hama Mini 2.6 mm
  await page.getByLabel('色卡').selectOption('hama_mini')
  await expect(page.getByTestId('grid-summary')).toContainText('12.5×12.5 厘米')
  await page.getByLabel('色卡').selectOption('mard')
  // 鍵盤：方向鍵移動裁切框
  await page.getByRole('slider', { name: /裁切范围/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('slider', { name: /裁切范围/ })).toHaveAttribute('aria-valuetext', /从 32,0 起/)
  // 太高會被擋下
  await page.getByRole('button', { name: '整张图' }).click()
  const area = (await page.getByTestId('crop-area').boundingBox())!
  await page.mouse.move(area.x + 4, area.y + 4)
  await page.mouse.down()
  await page.mouse.move(area.x + 12, area.y + area.height - 2, { steps: 4 })
  await page.mouse.up()
  await page.getByLabel('宽度（格）').fill('2048')
  await expect(page.getByRole('alert')).toContainText('超过 2048 格')
  await expect(page.getByRole('button', { name: '生成图纸' })).toBeDisabled()
  await page.getByLabel('最多色数', { exact: true }).fill('16')
  await expect(page.getByLabel('最多色数滑杆')).toHaveValue('16')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-05-create.png`, fullPage: true })
})

test('crop really limits pixels: right half of a red/blue image gives only blue beads', async ({ page }) => {
  await page.goto('/')
  await uploadTwoTone(page)
  await useCropRatio(page)
  await expect(page.getByTestId('crop-size')).toHaveText('200×100 像素')
  const area = (await page.getByTestId('crop-area').boundingBox())!
  // 從中線右側一點拖到右下角
  await page.mouse.move(area.x + area.width * 0.55, area.y + 1)
  await page.mouse.down()
  await page.mouse.move(area.x + area.width - 1, area.y + area.height - 1, { steps: 5 })
  await page.mouse.up()
  const size = await page.getByTestId('crop-size').textContent()
  const w = Number(/^(\d+)×/.exec(size ?? '')![1])
  expect(w).toBeGreaterThan(80)
  expect(w).toBeLessThanOrEqual(90)
  await page.getByLabel('宽度（格）').fill('16')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toHaveValue('two-tone', { timeout: 20_000 })
  await expect(page.locator('.materials-list li')).toHaveCount(1)
  // 對照：整張圖有紅、藍，以及縮放時交界處的過渡色
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: '返回' }).click()
  await uploadTwoTone(page)
  await useCropRatio(page)
  await page.getByLabel('宽度（格）').fill('16')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toBeVisible({ timeout: 20_000 })
  expect(await page.locator('.materials-list li').count()).toBeGreaterThanOrEqual(2)
})
