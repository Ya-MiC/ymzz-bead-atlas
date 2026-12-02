import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { fileURLToPath } from 'node:url'
import { useCropRatio } from './helpers.ts'

const IMAGE = fileURLToPath(new URL('../../../tests/golden/images/resize-photo-48.png', import.meta.url))
const SHOTS = process.env.SHOTS_DIR

async function shot(page: Page, name: string, project: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${project}-${name}.png`, fullPage: true })
}

async function totalBeads(page: Page): Promise<number> {
  const text = (await page.locator('.materials .caption').textContent()) ?? ''
  const m = /共\s*(\d+)\s*颗/.exec(text)
  if (!m) throw new Error('no total in ' + text)
  return Number(m[1])
}

/** 在畫布上從第 row 行第 c0 列拖到 c1 列 */
async function drag(page: Page, row: number, c0: number, c1: number) {
  const overlay = page.getByTestId('pattern-overlay')
  const box = (await overlay.boundingBox())!
  const cell = box.width / 32
  const y = box.y + (row + 0.5) * cell
  await page.mouse.move(box.x + (c0 + 0.5) * cell, y)
  await page.mouse.down()
  await page.mouse.move(box.x + (c1 + 0.5) * cell, y, { steps: 4 })
  await page.mouse.up()
}

test('upload → edit → save → reload → export → import, with no network uploads', async ({ page }, info) => {
  const project = info.project.name
  const crossOrigin: string[] = []
  const nonGet: string[] = []
  const errors: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) && !url.protocol.startsWith('blob') && !url.protocol.startsWith('data')) crossOrigin.push(r.url())
    if (r.method() !== 'GET') nonGet.push(`${r.method()} ${r.url()}`)
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('把照片变成能照着拼的拼豆图纸')
  await expect(page.getByText('还没有保存的作品。')).toBeVisible()
  await shot(page, '01-home', project)

  // 上傳 → Worker 生成
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles(IMAGE)
  await useCropRatio(page)
  await page.getByLabel('宽度（格）').fill('32')
  await page.getByLabel('最多色数', { exact: true }).fill('12')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toHaveValue('resize-photo-48', { timeout: 20_000 })
  await expect(page.getByTestId('save-status')).toHaveText('有未保存的修改')
  const before = await totalBeads(page)
  expect(before).toBeGreaterThan(0)
  await shot(page, '02-editor', project)

  // 橡皮擦拖過第 0 行 → 豆數減少；撤銷、重做
  await page.getByRole('radio', { name: '橡皮' }).click()
  await drag(page, 0, 0, 9)
  await expect.poll(() => totalBeads(page)).toBeLessThan(before)
  const erased = await totalBeads(page)
  await page.getByRole('button', { name: '撤销' }).click()
  await expect.poll(() => totalBeads(page)).toBe(before)
  await page.getByRole('button', { name: '重做' }).click()
  await expect.poll(() => totalBeads(page)).toBe(erased)

  // 吸管 → 畫筆畫回第 0 行前兩格（不檢查顏色，只要可撤銷）
  await page.getByRole('radio', { name: '吸管' }).click()
  await drag(page, 5, 16, 16)
  await expect(page.getByRole('radio', { name: '画笔' })).toHaveAttribute('aria-checked', 'true')
  await drag(page, 0, 0, 1)
  await expect.poll(() => totalBeads(page)).toBe(erased + 2)
  const edited = await totalBeads(page)

  // 改名、保存
  await page.getByLabel('作品名称').fill('端到端测试作品')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByTestId('save-status')).toHaveText(/^已保存 /)

  // 重新整理 → 作品庫 → 打開，內容一致
  await page.reload()
  await expect(page.getByText('端到端测试作品')).toBeVisible()
  await shot(page, '03-library', project)
  await page.getByRole('button', { name: '打开' }).click()
  await expect(page.getByLabel('作品名称')).toHaveValue('端到端测试作品')
  await expect.poll(() => totalBeads(page)).toBe(edited)

  // 匯出 .byproj：預設不含原圖（隱私）
  await page.getByRole('button', { name: '导出' }).click()
  await page.getByRole('radio', { name: /专案档/ }).check()
  await expect(page.getByRole('radio', { name: /不含原图/ })).toBeChecked()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '下载' }).click()])
  expect(download.suggestedFilename()).toBe('端到端测试作品.byproj')
  const path = await download.path()
  const entries = unzipSync(new Uint8Array(readFileSync(path)))
  expect(Object.keys(entries).sort()).toEqual(['manifest.json', 'project.json'])
  expect(JSON.parse(strFromU8(entries['project.json']!)).sourceAssetId).toBeUndefined()

  // 選「含原圖」：原圖跟著匯出，位元組與上傳的一樣
  await page.getByRole('radio', { name: /^含原图/ }).check()
  const [withSrc] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '下载' }).click()])
  const full = unzipSync(new Uint8Array(readFileSync(await withSrc.path())))
  const assetName = Object.keys(full).find((k) => k.startsWith('assets/'))!
  expect(assetName).toMatch(/\.png$/)
  expect(Buffer.from(full[assetName]!).equals(readFileSync(IMAGE))).toBe(true)
  expect(JSON.parse(strFromU8(full['project.json']!)).sourceAssetId).toBe(assetName.slice(7, -4))
  await page.getByRole('button', { name: '关闭' }).click()

  // 匯入同一檔 → 另存為副本
  await page.getByRole('button', { name: '返回' }).click()
  await page.getByTestId('import-input').setInputFiles(path)
  await expect(page.getByText('已导入「端到端测试作品（导入副本）」')).toBeVisible()
  await expect(page.locator('.library-item')).toHaveCount(2)
  await shot(page, '04-imported', project)

  expect(crossOrigin, 'no cross-origin requests').toEqual([])
  expect(nonGet, 'no uploads (non-GET requests)').toEqual([])
  expect(errors).toEqual([])
})

test('cancel terminates the worker and leaves the form usable', async ({ page }) => {
  await page.goto('/')
  // 頁內畫一張 6000×5000 的 PNG（大圖讓計算夠久，可以按到取消）
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(6000, 5000)
    const g = c.getContext('2d')!
    // 色塊條紋：PNG 壓得很小（< 15 MB），但解碼後仍是 3000 萬像素
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `hsl(${i * 6} 70% 60%)`
      g.fillRect(i * 100, 0, 100, 5000)
    }
    const blob = await c.convertToBlob({ type: 'image/png' })
    const input = document.querySelector<HTMLInputElement>('input[type="file"][accept^="image/"]')!
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'big.png', { type: 'image/png' }))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.getByLabel('宽度（格）').fill('200')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await page.getByRole('button', { name: '取消' }).click({ timeout: 5_000 })
  await expect(page.getByRole('button', { name: '取消' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '生成图纸' })).toBeEnabled()
  await expect(page.getByLabel('作品名称')).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('design rules: ≤4 font sizes, 4px spacing grid, reduced motion respected', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const measure = () =>
    page.evaluate(() => {
      const sizes = new Set<number>()
      const offGrid: string[] = []
      const fonts = new Set<string>()
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || el.closest('.visually-hidden') || el.tagName === 'OPTION') continue
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || el instanceof HTMLInputElement || el instanceof HTMLSelectElement
        if (hasText) {
          sizes.add(parseFloat(cs.fontSize))
          fonts.add(cs.fontFamily)
        }
        for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap'] as const) {
          const v = parseFloat(cs[p])
          if (v && v % 4 !== 0 && !(v === 1 || v === 2)) offGrid.push(`${el.tagName}.${el.className}:${p}=${v}`)
        }
      }
      const btn = document.querySelector('.btn')!
      const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth
      return { sizes: [...sizes].sort((a, b) => a - b), offGrid, fonts: [...fonts], transition: getComputedStyle(btn).transitionDuration, overflow }
    })
  const assertRules = async (where: string) => {
    const stats = await measure()
    info.annotations.push({ type: `font-sizes@${where}`, description: stats.sizes.join(',') })
    expect(stats.sizes.length, where).toBeLessThanOrEqual(4)
    expect(Math.min(...stats.sizes), where).toBeGreaterThanOrEqual(12)
    expect(stats.offGrid, where).toEqual([])
    // 全部無襯線：不得出現 serif 字體（monospace 只用於程式碼）
    expect(stats.fonts.filter((f) => /serif/i.test(f) && !/sans-serif/i.test(f)), where).toEqual([])
    expect(stats.transition.split(',').every((d) => parseFloat(d) === 0), where).toBe(true)
    expect(stats.overflow, where).toBeLessThanOrEqual(0)
  }
  await assertRules('home')
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles(IMAGE)
  await useCropRatio(page)
  await expect(page.getByTestId('grid-summary')).toBeVisible()
  await assertRules('create-settings')
  await page.getByLabel('宽度（格）').fill('24')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: '导出' }).click()
  await page.getByRole('radio', { name: /专案档/ }).check()
  await assertRules('editor+export')
})
