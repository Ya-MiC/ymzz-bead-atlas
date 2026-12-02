import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { mkdirSync } from 'node:fs'
import { overlayData } from './helpers.ts'

/**
 * 產品化驗收：第一次來的使用者，桌面 1440 與手機 390 都要能走完
 * 首頁 → 試試範例 → 裁切／尺寸（預設 MARD 52×52）→ 生成 → 懸停看色號 → 列印 PDF → 複製購物清單 → 保存 → 重新打開，
 * 並能切換語言、找到定製服務。全程不發出任何跨站請求。
 */
const SHOTS = process.env.PRODUCT_SHOTS

async function shot(page: Page, project: string, name: string, fullPage = true) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: `${SHOTS}/after-${project === 'desktop-1440' ? 'desktop' : 'mobile'}-${name}.png`, fullPage })
}

test('first-time user: sample → pattern → hover → print PDF → shopping list → save → reopen', async ({ page, context }, info) => {
  const project = info.project.name
  const foreign: string[] = []
  const errors: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !['blob:', 'data:'].includes(u.protocol)) foreign.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])

  // 1. 首頁：5 秒內看懂——一句話價值、兩個入口、三步說明；沒有開發者字眼
  await page.goto('/')
  await expect(page).toHaveTitle(/Beads, Yours/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('把照片变成能照着拼的拼豆图纸')
  await expect(page.getByTestId('hero-upload')).toBeVisible()
  await expect(page.getByTestId('hero-sample')).toBeVisible()
  await expect(page.locator('.how-step')).toHaveCount(3)
  const homeText = await page.locator('main').evaluate((el) => {
    const c = el.cloneNode(true) as HTMLElement
    c.querySelector('[data-testid="advanced"]')?.remove()
    return c.innerText
  })
  expect(homeText).not.toMatch(/开发版|即将提供|ciede2000|DSH|Python|Choose File|No file chosen/)
  await expect(page.getByTestId('stepper')).toHaveAttribute('data-step', '1')
  await shot(page, project, '1-home', false)

  // 2. 試試範例：直接進到裁切／尺寸，預設 MARD 52×52
  await page.getByTestId('hero-sample').click()
  await expect(page.getByTestId('sample-note')).toBeVisible()
  await expect(page.getByTestId('stepper')).toHaveAttribute('data-step', '2')
  await expect(page.getByLabel('常用尺寸')).toHaveValue('m52')
  await expect(page.getByLabel('色卡')).toHaveValue('mard')
  await expect(page.getByTestId('grid-summary')).toContainText('52×52 格')
  await expect(page.getByTestId('grid-summary')).toContainText('13.5×13.5 厘米') // 2.6 mm 迷你板
  await shot(page, project, '2-crop')

  // 3. 生成 → 編輯器，進度到第 4 步，有「下一步」
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toHaveValue('范例-橘猫', { timeout: 20_000 })
  await expect(page.getByTestId('next-bar').getByTestId('stepper')).toHaveAttribute('data-step', '4')
  await expect(page.locator('.materials .caption')).toContainText('52×52 格')

  // 4. 懸停（只有滑鼠裝置；觸控手機沒有懸停）：中心浮起，讀數顯示色號
  if (project === 'desktop-1440') {
    // 版面在生成後還會位移（材料表、下一步列載入），所以每次輪詢都重新量座標並重新移動滑鼠；
    // 移動是冪等的，直到懸停層真的回報有浮起的格子為止（不依賴固定等待時間）。
    const overlay = page.getByTestId('pattern-overlay')
    await overlay.scrollIntoViewIfNeeded()
    await expect
      .poll(
        async () => {
          const box = await overlay.boundingBox()
          if (!box) return 0
          const cell = box.width / 52
          await page.mouse.move(box.x + 5 * cell, box.y + 5 * cell)
          await page.mouse.move(box.x + 26.5 * cell, box.y + 26.5 * cell, { steps: 4 })
          return Number((await overlayData(page)).lifted)
        },
        { timeout: 15_000, intervals: [100, 250, 500] },
      )
      .toBeGreaterThanOrEqual(1)
    await expect(page.getByTestId('hover-readout')).toContainText(/第 27 行第 27 列：\S+/)
  }
  await shot(page, project, '3-editor', project === 'mobile-390')

  // 5. 列印 PDF：預設 52×52 底板 → 1 塊、5 頁（1 總覽＋4 分頁）
  await page.getByTestId('next-print').click()
  await expect(page.getByRole('radio', { name: /^打印图纸 PDF/ })).toBeChecked()
  await expect(page.getByTestId('export-board')).toHaveValue('52')
  await expect(page.getByTestId('export-pages')).toHaveText('共 1 块底板，打印 5 页（含 1 页总览）。')
  await shot(page, project, '4-export')
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '下载' }).click()])
  expect(pdf.suggestedFilename()).toBe('范例-橘猫.pdf')
  const bytes = readFileSync(await pdf.path())
  const head = bytes.subarray(0, 8).toString('latin1')
  expect(head).toBe('%PDF-1.4')
  expect(bytes.toString('latin1')).toContain('/Count 5')
  // 換成 29×29 底板：2×2 塊 → 4 塊、5 頁
  await page.getByTestId('export-board').selectOption('29')
  await expect(page.getByTestId('export-pages')).toHaveText('共 4 块底板，打印 5 页（含 1 页总览）。')

  // 6. 購物清單：複製到剪貼簿，內容和畫面材料表一致
  await page.getByTestId('next-list').click()
  await expect(page.getByTestId('next-note')).toHaveText('购物清单已复制，可以直接粘贴给卖家。')
  const list = await page.evaluate(() => navigator.clipboard.readText())
  expect(list).toMatch(/^拼豆购物清单：范例-橘猫（MARD，52×52 格）/)
  const firstRow = await page.locator('.materials-list .material-row').first().evaluate((r) => ({ code: r.querySelector('.mat-code')!.textContent!, count: r.querySelector('.num')!.textContent! }))
  expect(list).toContain(`${firstRow.code}：用量 ${firstRow.count} 颗`)

  // 7. 保存 → 重新整理 → 我的作品 → 打開
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByTestId('save-status')).toHaveText(/^已保存 /)
  await page.reload()
  await expect(page.locator('.library-item')).toHaveCount(1)
  await page.getByRole('button', { name: '打开' }).click()
  await expect(page.getByLabel('作品名称')).toHaveValue('范例-橘猫')
  await page.getByRole('button', { name: '返回' }).click()

  // 8. 找得到作者（定製服務），沒有收款碼
  await page.getByRole('link', { name: '定制服务' }).click()
  await expect(page.getByRole('heading', { name: '定制服务：手工精修图纸' })).toBeInViewport()
  await expect(page.getByTestId('contact-maker')).toHaveAttribute('href', /github\.com\/Ya-MiC\/ymzz-bead-atlas\/issues\/new/)
  await expect(page.locator('#service img')).toHaveCount(0)
  await shot(page, project, '5-service', false)

  expect(foreign, 'no cross-origin requests').toEqual([])
  expect(errors).toEqual([])
})

test('upload path: hero button opens the picker; the drop zone accepts a dropped photo; bad files get a friendly message', async ({ page }) => {
  await page.goto('/')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('hero-upload').click()])
  expect(chooser.isMultiple()).toBe(false)
  // 不是圖片
  await chooser.setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(page.getByRole('alert')).toHaveText('这个文件不是能用的图片。请选 PNG、JPG、WebP、GIF 或 SVG。')
  // 拖放一張 PNG
  const dt = await page.evaluateHandle(async () => {
    const c = new OffscreenCanvas(120, 80)
    const g = c.getContext('2d')!
    g.fillStyle = '#e8893a'
    g.fillRect(0, 0, 120, 80)
    const blob = await c.convertToBlob({ type: 'image/png' })
    const d = new DataTransfer()
    d.items.add(new File([blob], 'orange.png', { type: 'image/png' }))
    return d
  })
  await page.getByTestId('dropzone').dispatchEvent('drop', { dataTransfer: dt })
  await expect(page.getByText('已选：orange.png')).toBeVisible()
  await expect(page.getByTestId('stepper')).toHaveAttribute('data-step', '2')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('language switch: 繁體中文 and English cover the whole first-run path (no Simplified leftovers in English)', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('app-lang').selectOption('en')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Turn a photo into a fuse-bead pattern you can actually build')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByTestId('hero-sample').click()
  await expect(page.getByTestId('sample-note')).toBeVisible()
  await page.getByRole('button', { name: 'Generate pattern' }).click()
  await expect(page.getByTestId('next-bar')).toBeVisible({ timeout: 20_000 })
  await page.getByTestId('next-print').click()
  const text = await page.locator('main').evaluate((el) => {
    const c = el.cloneNode(true) as HTMLElement
    c.querySelectorAll('input, select').forEach((n) => n.remove()) // 作品名稱是使用者自己的字
    return c.innerText
  })
  const cjk = text.match(/[\u4e00-\u9fff]+/g) ?? []
  expect(cjk.filter((s) => !['晏铭湛箴'].includes(s))).toEqual([])
  await page.getByTestId('app-lang').selectOption('zh-Hant')
  await expect(page.getByTestId('next-print')).toHaveText('列印圖紙（PDF）')
  // 重新整理後語言還在
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('把照片變成能照著拼的拼豆圖紙')
})
