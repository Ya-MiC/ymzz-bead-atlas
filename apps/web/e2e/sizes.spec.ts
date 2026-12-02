import { expect, test } from '@playwright/test'
import { uploadSynthetic, useCropRatio } from './helpers.ts'

const SHOTS = process.env.SHOTS_DIR

test('size presets: standard boards, mini boards, custom 54×54 and the 2048 warning', async ({ page }, info) => {
  await page.goto('/')
  await uploadSynthetic(page, 600)
  await expect(page.getByTestId('crop-size')).toHaveText('600×600 像素')
  const select = page.getByLabel('常用尺寸')
  // 29×29 大方板（MARD 5 mm）→ 14.5 厘米，一块底板
  await select.selectOption('s29')
  await expect(page.getByTestId('grid-summary')).toContainText('29×29 格')
  await expect(page.getByTestId('grid-summary')).toContainText('14.5×14.5 厘米')
  // 52×52 迷你：色卡换成 Hama Mini（2.6 mm）→ 13.5 厘米
  await select.selectOption('m52')
  await page.getByLabel('色卡').selectOption('hama_mini')
  await expect(page.getByTestId('grid-summary')).toContainText('52×52 格')
  await expect(page.getByTestId('grid-summary')).toContainText('13.5×13.5 厘米')
  await page.getByLabel('色卡').selectOption('mard')
  // 自定义 54×54：不是预设，是自定义；5 mm 需要 4 块 29×29
  await select.selectOption('custom')
  await page.getByLabel('宽度（格）').fill('54')
  await page.getByLabel('高度（格）').fill('54')
  await expect(page.getByTestId('grid-summary')).toContainText('54×54 格')
  await expect(page.getByTestId('grid-summary')).toContainText('4 块')
  // 固定宽高比：矩形 80×40 → 裁切框锁定 2:1
  await page.getByLabel('宽度（格）').fill('80')
  await page.getByLabel('高度（格）').fill('40')
  await expect(page.getByTestId('crop-size')).toHaveText('600×300 像素')
  // 2048×2048：能选，有警告，生成按钮可用
  await select.selectOption('d2048')
  await expect(page.getByTestId('grid-summary')).toContainText('2048×2048 格')
  await expect(page.getByTestId('size-warning')).toContainText('百万')
  await expect(page.getByRole('button', { name: '生成图纸' })).toBeEnabled()
  // 回到按裁切比例
  await select.selectOption('ratio')
  await expect(page.getByLabel('高度（格）')).toHaveCount(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-10-sizes.png`, fullPage: true })
})

test('crop box: aspect lock follows the board, zoom slider shrinks around the centre', async ({ page }) => {
  await page.goto('/')
  await uploadSynthetic(page, 800)
  await page.getByLabel('常用尺寸').selectOption('custom')
  await page.getByLabel('宽度（格）').fill('40')
  await page.getByLabel('高度（格）').fill('20')
  await expect(page.getByTestId('crop-size')).toHaveText('800×400 像素')
  await page.getByLabel('裁切框大小（缩放）').fill('50')
  await expect(page.getByTestId('crop-size')).toHaveText('400×200 像素')
  // 拖出新框也保持 2:1
  const area = (await page.getByTestId('crop-area').boundingBox())!
  await page.mouse.move(area.x + 10, area.y + 10)
  await page.mouse.down()
  await page.mouse.move(area.x + area.width * 0.6, area.y + area.height * 0.9, { steps: 5 })
  await page.mouse.up()
  const text = (await page.getByTestId('crop-size').textContent())!
  const m = /(\d+)×(\d+)/.exec(text)!
  expect(Math.abs(Number(m[1]) / Number(m[2]) - 2)).toBeLessThan(0.05)
})

test('SVG upload is sanitised, rasterised to 2048 px, and turned into a pattern', async ({ page }) => {
  const dialogs: string[] = []
  page.on('dialog', (d) => {
    dialogs.push(d.message())
    void d.dismiss()
  })
  const requests: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1') && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) requests.push(r.url())
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 20 10" onload="alert('xss')">
    <script>alert('xss2')</script>
    <image href="http://example.invalid/track.png" width="20" height="10"/>
    <rect width="10" height="10" fill="#e02020"/><rect x="10" width="10" height="10" fill="#2040e0"/>
  </svg>`
  await page.goto('/')
  await page.locator('input[type="file"][accept*="svg"]').setInputFiles({ name: 'two-tone.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) })
  await useCropRatio(page)
  await expect(page.getByTestId('svg-note')).toContainText('已在本机消毒')
  await expect(page.getByTestId('crop-size')).toHaveText('2048×1024 像素')
  await page.getByLabel('常用尺寸').selectOption('custom')
  await page.getByLabel('宽度（格）').fill('20')
  await page.getByLabel('高度（格）').fill('10')
  await page.getByLabel('最多色数', { exact: true }).fill('2')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toHaveValue('two-tone', { timeout: 20_000 })
  await expect(page.locator('.materials .caption')).toContainText('共 200 颗')
  await expect(page.locator('.materials-list .material-row')).toHaveCount(2) // 只有红和蓝
  expect(dialogs).toEqual([])
  expect(requests).toEqual([])
})

test('SVG guide only states verified facts and links to the official sources', async ({ page }) => {
  await page.goto('/')
  await page.getByText('高级：让边缘更清晰').click()
  await page.getByText('想要更清晰的边缘').click()
  const guide = page.getByTestId('svg-guide')
  await expect(guide).toContainText('MIT')
  await expect(guide).toContainText('没有 CPU 版本')
  await expect(guide).toContainText('图片会上传到第三方服务器')
  await expect(guide.locator('a[href="https://huggingface.co/baidu/Unlimited-SVG"]')).toHaveCount(1)
  await expect(guide.locator('a[href="https://github.com/baidu/Unlimited-SVG"]')).toHaveCount(1)
})
