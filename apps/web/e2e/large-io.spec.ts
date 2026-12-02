import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { uploadSynthetic } from './helpers.ts'

test.describe('large grids keep save and export working (desktop only)', () => {
  test.skip(({ isMobile, hasTouch }) => Boolean(isMobile || hasTouch), 'budget measured on desktop')

  test('2048×2048: save to the local vault, PNG stays under the canvas limit, .byproj and CSV download', async ({ page }) => {
    test.setTimeout(300_000)
    await page.goto('/')
    await uploadSynthetic(page, 2048)
    await page.getByLabel('常用尺寸').selectOption('d2048')
    await page.getByLabel('最多色数', { exact: true }).fill('24')
    await page.getByRole('button', { name: '生成图纸' }).click()
    await expect(page.getByLabel('作品名称')).toBeVisible({ timeout: 200_000 })
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.getByTestId('save-status')).toHaveText(/^已保存 /, { timeout: 120_000 })
    await page.getByRole('button', { name: '导出' }).click()
    const download = async (label: RegExp) => {
      await page.getByRole('radio', { name: label }).check()
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 200_000 }), page.getByRole('button', { name: '下载' }).click()])
      return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }
    }
    const png = await download(/图纸 PNG/)
    expect(png.bytes.subarray(1, 4).toString()).toBe('PNG')
    const w = png.bytes.readUInt32BE(16)
    const h = png.bytes.readUInt32BE(20)
    expect(w).toBeLessThanOrEqual(8200) // 每格 3 px × 2048 ＋ 页边
    expect(h).toBeLessThanOrEqual(8400)
    expect(w).toBeGreaterThan(6000)
    const proj = await download(/专案档/)
    expect(proj.name.endsWith('.byproj')).toBe(true)
    expect(proj.bytes.length).toBeGreaterThan(1000)
    expect(proj.bytes.subarray(0, 2).toString()).toBe('PK') // zip
    const csv = await download(/材料表 CSV/)
    expect(csv.bytes.toString('utf8')).toContain('brand,code,name,reference_hex,count')
  })
})
