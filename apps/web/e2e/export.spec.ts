import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { useCropRatio } from './helpers.ts'
import { pngOrigin, PNG_LAYOUT, type PatternJson } from '../src/features/export/formats.ts'

const IMAGE = fileURLToPath(new URL('../../../tests/golden/images/resize-photo-48.png', import.meta.url))
const SHOTS = process.env.SHOTS_DIR

async function exportAs(page: Page, label: RegExp): Promise<{ name: string; bytes: Buffer }> {
  await page.getByRole('radio', { name: label }).check()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '下载' }).click()])
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }
}

test('PNG / CSV / JSON exports match what is on screen', async ({ page }, info) => {
  await page.goto('/')
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles(IMAGE)
  await useCropRatio(page)
  await page.getByLabel('宽度（格）').fill('32')
  await page.getByLabel('最多色数', { exact: true }).fill('10')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toBeVisible({ timeout: 20_000 })
  // 先擦掉一段，確認匯出的是編輯後的內容
  await page.getByRole('radio', { name: '橡皮' }).click()
  const box = (await page.getByTestId('pattern-overlay').boundingBox())!
  const cell = box.width / 32
  await page.mouse.move(box.x + cell / 2, box.y + cell * 3.5)
  await page.mouse.down()
  await page.mouse.move(box.x + cell * 12.5, box.y + cell * 3.5, { steps: 4 })
  await page.mouse.up()

  // 畫面上的材料表
  const onScreen = await page.locator('.materials-list .material-row').evaluateAll((rows) =>
    rows.map((r) => ({ code: r.querySelector('.mat-code')!.textContent!, count: Number(r.querySelector('.num')!.textContent) })),
  )
  const total = onScreen.reduce((s, m) => s + m.count, 0)

  await page.getByRole('button', { name: '导出' }).click()
  await expect(page.getByRole('radio', { name: /^打印图纸 PDF/ })).toBeChecked() // 預設：可列印的分板 PDF

  const json = await exportAs(page, /图纸数据 JSON/)
  expect(json.name).toBe('resize-photo-48.json')
  const data = JSON.parse(json.bytes.toString('utf8')) as PatternJson
  expect(data.grid).toEqual({ width: 32, height: 23 })
  expect(data.totalBeads).toBe(total)
  expect(data.materials.map((m) => ({ code: m.code, count: m.count }))).toEqual(onScreen)
  expect(data.cells.slice(3 * 32, 3 * 32 + 13).every((c) => c === null)).toBe(true) // 擦掉的那段

  const csv = await exportAs(page, /材料表 CSV/)
  const text = csv.bytes.toString('utf8')
  expect(text.charCodeAt(0)).toBe(0xfeff)
  const rows = text.slice(1).trim().split('\r\n').slice(1).map((l) => l.split(','))
  expect(rows.map((r) => ({ code: r[1], count: Number(r[4]) }))).toEqual(onScreen)

  const png = await exportAs(page, /图纸 PNG/)
  expect(png.bytes.subarray(1, 4).toString('latin1')).toBe('PNG')
  // 在頁內解碼 PNG，逐格取樣：豆格要等於該色號的參考色，空格不能是任何豆色
  const o = pngOrigin()
  const check = await page.evaluate(
    async ({ b64, cells, hex, w, h, o, c }) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const cv = new OffscreenCanvas(bmp.width, bmp.height)
      const g = cv.getContext('2d')!
      g.drawImage(bmp, 0, 0)
      const img = g.getImageData(0, 0, bmp.width, bmp.height)
      let bad = 0
      let transparent = 0
      for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] !== 255) transparent++
      for (let i = 0; i < w * h; i++) {
        const x = o.x + (i % w) * c + c / 2 + 5
        const y = o.y + Math.floor(i / w) * c + c / 2
        const p = (y * bmp.width + x) * 4
        const got = '#' + [0, 1, 2].map((k) => img.data[p + k]!.toString(16).padStart(2, '0')).join('')
        const code = cells[i]
        if (code == null ? Object.values(hex).includes(got) : got !== hex[code]!.toLowerCase()) bad++
      }
      return { bad, transparent, width: bmp.width }
    },
    { b64: png.bytes.toString('base64'), cells: data.cells, hex: Object.fromEntries(data.materials.map((m) => [m.code, m.referenceHex])), w: 32, h: 23, o, c: PNG_LAYOUT.cell },
  )
  expect(check).toMatchObject({ bad: 0, transparent: 0 })
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-06-export-panel.png`, fullPage: true })
    if (info.project.name === 'desktop-1440') {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(`${SHOTS}/export-sample.png`, png.bytes)
    }
  }
})
