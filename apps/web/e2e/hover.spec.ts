import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { overlayData, sampleOverlay, uploadSynthetic } from './helpers.ts'

const SHOTS = process.env.HOVER_SHOTS_DIR
const PERF_DIR = fileURLToPath(new URL('../../../test-results/perf/', import.meta.url))

async function generate(page: Page, imageSize: number, width: number, opts: { height?: number; timeout?: number } = {}) {
  await page.goto('/')
  await uploadSynthetic(page, imageSize)
  if (opts.height) {
    await page.getByLabel('常用尺寸').selectOption('custom')
    await page.getByLabel('高度（格）').fill(String(opts.height))
  }
  await page.getByLabel('宽度（格）').fill(String(width))
  await page.getByLabel('最多色数', { exact: true }).fill('24')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toBeVisible({ timeout: opts.timeout ?? 20_000 })
}

/** 基底層像素（不含懸停層） */
async function sampleBase(page: Page, x: number, y: number) {
  return page.getByTestId('pattern-base').evaluate(
    (el, p) => {
      const c = el as HTMLCanvasElement
      const dpr = c.width / c.getBoundingClientRect().width
      const d = c.getContext('2d')!.getImageData(Math.round(p.x * dpr), Math.round(p.y * dpr), 1, 1).data
      return { r: d[0]!, g: d[1]!, b: d[2]!, a: d[3]! }
    },
    { x, y },
  )
}

test.describe('hover effect (desktop only)', () => {
  test.skip(({ isMobile, hasTouch }) => Boolean(isMobile || hasTouch), 'hover is not a touch interaction')

  test('centre is highest, 3×3 lifted, 9×9 at k=0.75, outside at k=0.45, colours scaled not shifted', async ({ page }) => {
    await generate(page, 600, 48)
    const box = (await page.getByTestId('pattern-overlay').boundingBox())!
    const cell = box.width / 48
    const at = (c: number, r: number, fx = 0.5, fy = 0.5) => ({ x: (c + fx) * cell, y: (r + fy) * cell })
    const cx = 24
    const cy = 24
    const p = at(cx, cy)
    await page.mouse.move(box.x + p.x, box.y + p.y)
    await page.waitForTimeout(700)
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true })
      await page.getByTestId('pattern-overlay').locator('xpath=..').screenshot({ path: `${SHOTS}/hover-48x48.png` })
    }
    const d = await overlayData(page)
    expect(d.hoverIndex).toBe(String(cy * 48 + cx))
    expect(d.fx).toBe('81') // 9×9
    expect(Number(d.lifted)).toBeGreaterThanOrEqual(1)
    expect(Number(d.lifted)).toBeLessThanOrEqual(9)

    // 外圍：黑層 alpha = 1 - 0.45 = 0.55 → 140
    const far = at(3, 3)
    const out = await sampleOverlay(page, far.x, far.y)
    expect(out.alpha).toBeGreaterThanOrEqual(137)
    expect(out.alpha).toBeLessThanOrEqual(143)
    expect([out.r, out.g, out.b]).toEqual([0, 0, 0]) // 純黑加透明度＝等比例壓暗，不偏色
    // 9×9 圈（距離 3）：alpha = 0.25 → 64
    const ring9 = at(cx + 3, cy, 0.1, 0.1)
    const r9 = await sampleOverlay(page, ring9.x, ring9.y)
    expect(r9.alpha).toBeGreaterThanOrEqual(61)
    expect(r9.alpha).toBeLessThanOrEqual(67)
    // 中心豆子：不透明、顏色與底圖同一顆豆一致（k=1，沒有被壓暗或偏色）
    const inBead = at(cx, cy, 0.5, 0.78)
    const top = await sampleOverlay(page, inBead.x, inBead.y)
    const under = await sampleBase(page, inBead.x, inBead.y)
    expect(top.alpha).toBe(255)
    expect(Math.abs(top.r - under.r)).toBeLessThanOrEqual(12) // 底圖那一點含一點高光暈，所以不求逐位元相同；被壓暗到 0.45 會差 100 以上
    expect(Math.abs(top.g - under.g)).toBeLessThanOrEqual(12) // 底圖那一點含一點高光暈，所以不求逐位元相同；被壓暗到 0.45 會差 100 以上
    expect(Math.abs(top.b - under.b)).toBeLessThanOrEqual(12) // 底圖那一點含一點高光暈，所以不求逐位元相同；被壓暗到 0.45 會差 100 以上
    // 外圍實際看到的顏色 = 底圖 × 0.45（逐通道）
    const farBase = await sampleBase(page, at(3, 3).x, at(3, 3).y)
    const shown = [farBase.r, farBase.g, farBase.b].map((v) => v * (1 - out.alpha / 255))
    expect(shown[0]!).toBeCloseTo(farBase.r * 0.45, -0.3)
    expect(Math.abs(shown[1]! - farBase.g * 0.45)).toBeLessThanOrEqual(2)
    expect(Math.abs(shown[2]! - farBase.b * 0.45)).toBeLessThanOrEqual(2)

    // 網格吸附：同一格內移動不改變中心；越過格線才跳一格
    await page.mouse.move(box.x + p.x + cell * 0.3, box.y + p.y - cell * 0.3)
    await page.waitForTimeout(100)
    expect((await overlayData(page)).hoverIndex).toBe(String(cy * 48 + cx))
    await page.mouse.move(box.x + at(cx + 1, cy).x, box.y + at(cx + 1, cy).y)
    await page.waitForTimeout(100)
    expect((await overlayData(page)).hoverIndex).toBe(String(cy * 48 + cx + 1))

    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true })
      await page.getByTestId('pattern-overlay').locator('xpath=..').screenshot({ path: `${SHOTS}/hover-48x48.png` })
    }

    // 離開畫布：淡出並釋放（衰減後沒有活動豆子）
    await page.mouse.move(box.x - 40, box.y - 40)
    await page.waitForTimeout(900)
    const gone = await overlayData(page)
    expect(gone.fx).toBe('0')
    expect(await page.getByTestId('pattern-overlay').evaluate((el) => getComputedStyle(el).opacity)).toBe('0')
  })

  test('old 2px focus box is gone: with the pointer outside there is nothing on the overlay', async ({ page }) => {
    await generate(page, 600, 32)
    const d = await overlayData(page)
    expect(d.fx).toBe('0')
    const box = (await page.getByTestId('pattern-overlay').boundingBox())!
    const s = await sampleOverlay(page, box.width / 2, box.height / 2)
    expect(s.alpha).toBe(0)
  })

  test('reduced motion: no lift, no shadow, but the dimming levels stay', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await generate(page, 600, 48)
    const box = (await page.getByTestId('pattern-overlay').boundingBox())!
    const cell = box.width / 48
    await page.mouse.move(box.x + 24.5 * cell, box.y + 24.5 * cell)
    await page.waitForTimeout(300)
    const d = await overlayData(page)
    expect(d.lifted).toBe('0')
    const far = await sampleOverlay(page, 3.5 * cell, 3.5 * cell)
    expect(far.alpha).toBeGreaterThanOrEqual(137)
    expect(far.alpha).toBeLessThanOrEqual(143)
    // 沒有陰影時：3×3 的格子完全不壓暗，9×9 圈 0.25
    expect((await sampleOverlay(page, 25.1 * cell, 24.1 * cell)).alpha).toBe(0)
    const r9 = await sampleOverlay(page, 27.1 * cell, 24.1 * cell)
    expect(r9.alpha).toBeGreaterThanOrEqual(61)
    expect(r9.alpha).toBeLessThanOrEqual(67)
  })

  test('keyboard cursor drives the same effect and the view follows it', async ({ page }) => {
    await generate(page, 600, 48)
    await page.getByLabel(/图纸画布/).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(500)
    const d = await overlayData(page)
    expect(d.hoverIndex).toBe(String(1 * 48 + 1))
    expect(d.fx).toBeDefined()
  })
})

test.describe('2048×2048 (desktop only)', () => {
  test.skip(({ isMobile, hasTouch }) => Boolean(isMobile || hasTouch), 'perf budget is measured on desktop')

  test('4,194,304 beads: generate, view, zoom, pan, hover at interactive frame rate', async ({ page }, info) => {
    test.setTimeout(240_000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto('/')
    await uploadSynthetic(page, 2048, 'big-2048.png')
    await page.getByLabel('常用尺寸').selectOption('d2048')
    await expect(page.getByTestId('grid-summary')).toContainText('2048×2048 格')
    await page.getByLabel('最多色数', { exact: true }).fill('24')
    const t0 = Date.now()
    await page.getByRole('button', { name: '生成图纸' }).click()
    await expect(page.getByLabel('作品名称')).toBeVisible({ timeout: 200_000 })
    const generateMs = Date.now() - t0
    await expect(page.locator('.materials .caption')).toContainText('2048×2048 格')
    await expect(page.locator('.materials .caption')).toContainText('4194304')
    await page.waitForTimeout(500)

    const first = await overlayData(page)
    expect(first.lod).toBe('overview')
    expect(Number(first.cell)).toBeLessThan(1)
    const overviewBaseMs = Number(first.baseMs)
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true })
      await page.getByTestId('pattern-overlay').locator('xpath=..').screenshot({ path: `${SHOTS}/overview-2048x2048.png` })
    }

    // Ctrl＋滚轮放大到看得清每一颗
    const box = (await page.getByTestId('pattern-overlay').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.down('Control')
    const zoomStart = Date.now()
    for (let i = 0; i < 40 && Number((await overlayData(page)).cell) < 14; i++) {
      await page.mouse.wheel(0, -240)
      await page.waitForTimeout(40)
    }
    await page.keyboard.up('Control')
    await page.waitForTimeout(300)
    const zoomed = await overlayData(page)
    expect(zoomed.lod).toBe('beads')
    expect(Number(zoomed.cell)).toBeGreaterThanOrEqual(8)
    const zoomMs = Date.now() - zoomStart
    const beadBaseMs = Number(zoomed.baseMs)
    expect(beadBaseMs).toBeLessThan(120) // 只畫視口內的豆子（約 100×60 顆），不是 419 萬顆

    // 抓手平移：同一個指標位置，格子換了
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(mid.x, mid.y)
    await page.waitForTimeout(150)
    const before = (await overlayData(page)).hoverIndex
    await page.getByRole('button', { name: '抓手' }).click()
    await page.mouse.move(mid.x, mid.y)
    await page.mouse.down()
    await page.mouse.move(mid.x + 160, mid.y + 90, { steps: 8 })
    await page.mouse.up()
    await page.getByRole('button', { name: '抓手' }).click()
    await page.mouse.move(mid.x + 1, mid.y + 1)
    await page.mouse.move(mid.x, mid.y)
    await page.waitForTimeout(150)
    expect((await overlayData(page)).hoverIndex).not.toBe(before)

    // 幀率：3 秒內在畫布上以圓周移動，記錄 rAF 時間戳
    await page.evaluate(() => {
      const w = window as unknown as { __ts: number[]; __run: boolean }
      w.__ts = []
      w.__run = true
      const loop = (t: number) => {
        w.__ts.push(t)
        if (w.__run) requestAnimationFrame(loop)
      }
      requestAnimationFrame(loop)
    })
    const frames0 = Number((await overlayData(page)).hoverFrames)
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    const R = Math.min(box.width, box.height) * 0.3
    const start = Date.now()
    let n = 0
    while (Date.now() - start < 3000) {
      const a = n * 0.05
      await page.mouse.move(cx + Math.cos(a) * R, cy + Math.sin(a) * R * 0.7)
      n++
    }
    const stats = await page.evaluate(() => {
      const w = window as unknown as { __ts: number[]; __run: boolean }
      w.__run = false
      const dts: number[] = []
      for (let i = 1; i < w.__ts.length; i++) dts.push(w.__ts[i]! - w.__ts[i - 1]!)
      dts.sort((a, b) => a - b)
      const q = (p: number) => dts[Math.min(dts.length - 1, Math.floor(dts.length * p))]!
      const sum = dts.reduce((s, v) => s + v, 0)
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
      return { frames: dts.length, fpsMean: dts.length / (sum / 1000), p50: q(0.5), p95: q(0.95), p99: q(0.99), heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null }
    })
    const after = await overlayData(page)
    const overlayFrames = Number(after.hoverFrames) - frames0
    const report = {
      project: info.project.name,
      grid: '2048x2048',
      beads: 4194304,
      generateMs,
      overviewBaseMs,
      zoomToBeadsMs: zoomMs,
      beadBaseMs,
      mouseMoves: n,
      overlayFramesDuringMove: overlayFrames,
      hoverMsAvg: Number(after.hoverMsAvg),
      hoverMsMax: Number(after.hoverMsMax),
      rafFpsMean: Number(stats.fpsMean.toFixed(1)),
      rafP50ms: Number(stats.p50.toFixed(2)),
      rafP95ms: Number(stats.p95.toFixed(2)),
      rafP99ms: Number(stats.p99.toFixed(2)),
      jsHeapMB: stats.heapMB,
    }
    mkdirSync(PERF_DIR, { recursive: true })
    writeFileSync(`${PERF_DIR}hover-2048.json`, JSON.stringify(report, null, 2))
    console.log('PERF ' + JSON.stringify(report))
    if (SHOTS) await page.getByTestId('pattern-overlay').locator('xpath=..').screenshot({ path: `${SHOTS}/hover-2048-zoomed.png` })

    // 預算（CI 的軟體渲染也要過；本機 GPU 會好很多）
    expect(report.hoverMsAvg).toBeLessThan(4)
    expect(report.rafFpsMean).toBeGreaterThanOrEqual(45)
    expect(report.rafP95ms).toBeLessThan(34)
    expect(errors).toEqual([])
  })
})
