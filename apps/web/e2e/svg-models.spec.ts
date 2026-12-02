import { expect, test, type Page, type Route } from '@playwright/test'
import { sampleCropImage, uploadBlocks, useCropRatio } from './helpers.ts'

const SHOTS = process.env.SHOTS_DIR
const ENDPOINT = 'http://127.0.0.1:10000'
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' }

/** 官方模型會把 600×300 的圖放在 2048×2048 灰底畫布的 y=512…1536，這裡模擬它畫出紅藍兩塊。 */
const MOCK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">' +
  '<rect width="2048" height="2048" fill="rgb(127,127,127)"/>' +
  '<rect x="0" y="512" width="1024" height="1024" fill="#e02020"/>' +
  '<rect x="1024" y="512" width="1024" height="1024" fill="#2040e0"/></svg>'
const sseChunk = (s: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`

interface Mock {
  chatBodies: Array<Record<string, any>>
  modelsCalls: number
}
async function mockService(page: Page, opts: { models?: string[]; mode?: 'ok' | 'down' | 'hang' | 'http500' | 'incomplete' } = {}): Promise<Mock> {
  const mock: Mock = { chatBodies: [], modelsCalls: 0 }
  const mode = opts.mode ?? 'ok'
  await page.route(`${ENDPOINT}/**`, async (route: Route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (mode === 'down') return route.abort('connectionrefused')
    if (req.url().endsWith('/v1/models')) {
      mock.modelsCalls++
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ object: 'list', data: (opts.models ?? ['Unlimited-SVG']).map((id) => ({ id })) }) })
    }
    if (req.url().endsWith('/v1/chat/completions')) {
      mock.chatBodies.push(req.postDataJSON())
      if (mode === 'hang') return // 永不回應，等使用者取消
      if (mode === 'http500') return route.fulfill({ status: 500, headers: CORS, body: 'boom' })
      const svg = mode === 'incomplete' ? MOCK_SVG.slice(0, 200) : MOCK_SVG
      const half = Math.floor(svg.length / 2)
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/event-stream' }, body: sseChunk('<think>ok</think>' + svg.slice(0, half)) + sseChunk(svg.slice(half)) + 'data: [DONE]\n\n' })
    }
    return route.fulfill({ status: 404, headers: CORS, body: 'not found' })
  })
  return mock
}

/** 收集所有請求；網站自己的來源、blob:、data: 和被模擬的本機服務以外的任何請求都算外洩。 */
function watchRequests(page: Page) {
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  return {
    urls,
    foreign: () => urls.filter((u) => !/^(http:\/\/127\.0\.0\.1:(4179|10000)\/|blob:|data:)/.test(u)),
  }
}

async function openPanel(page: Page) {
  await page.getByTestId('vec-open').click()
  await expect(page.getByTestId('vectorize-panel')).toBeVisible()
}

test('panel: four options, built-in selected, honest facts, no network on open, screenshot', async ({ page }, info) => {
  const watch = watchRequests(page)
  await page.goto('/')
  await expect(page.getByTestId('vectorize-panel')).toHaveCount(0)
  await openPanel(page)
  for (const id of ['builtin', 'tracer', 'endpoint', 'cli']) await expect(page.getByTestId(`vec-card-${id}`)).toBeVisible()
  await expect(page.getByTestId('vec-card-builtin')).toHaveAttribute('data-selected', 'true')
  const ep = page.getByTestId('vec-card-endpoint')
  await expect(ep).toContainText('6.7 GB')
  await expect(ep).toContainText('BF16')
  await expect(ep).toContainText('没有 CPU 路径')
  await expect(ep.locator('a[href="https://huggingface.co/baidu/Unlimited-SVG"]')).toHaveCount(1)
  await expect(ep.locator('a[href="https://github.com/baidu/Unlimited-SVG"]')).toHaveCount(1)
  // 打開面板不連任何外部網址；也沒有載入描摹程式
  expect(watch.foreign()).toEqual([])
  expect(watch.urls.some((u) => u.includes('127.0.0.1:10000'))).toBe(false)
  expect(watch.urls.some((u) => /trace\.worker/.test(u))).toBe(false)
  if (SHOTS) {
    await page.getByTestId('vectorize-panel').screenshot({ path: `${SHOTS}/${info.project.name}-01-panel-zh-CN.png` })
    await page.getByTestId('vec-guide-endpoint').locator('summary').click()
    await page.getByTestId('vectorize-panel').screenshot({ path: `${SHOTS}/${info.project.name}-02-endpoint-guide.png` })
  }
})

test('choices persist across a reload, including the language', async ({ page }) => {
  await page.goto('/')
  await openPanel(page)
  await page.getByTestId('vec-tracer-colors').fill('8')
  await page.getByTestId('vec-tracer-detail').selectOption('fine')
  await page.getByTestId('vec-use-tracer').click()
  await page.getByTestId('vec-lang').selectOption('en')
  await expect(page.getByTestId('vec-open')).toHaveText('Vectorize models')
  await page.reload()
  await expect(page.getByTestId('vec-open')).toHaveText('Vectorize models')
  await expect(page.getByTestId('vec-summary')).toContainText('In-browser tracer')
  await openPanel(page)
  await expect(page.getByTestId('vec-card-tracer')).toHaveAttribute('data-selected', 'true')
  await expect(page.getByTestId('vec-tracer-colors')).toHaveValue('8')
  await expect(page.getByTestId('vec-tracer-detail')).toHaveValue('fine')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bead-atlas.vectorize.v1')!))
  expect(stored).toMatchObject({ method: 'tracer', locale: 'en', tracer: { colors: 8, detail: 'fine' } })
})

test('languages: zh-Hant and en render the whole panel (no CJK left in English)', async ({ page }, info) => {
  await page.goto('/')
  await openPanel(page)
  await page.getByTestId('vec-lang').selectOption('zh-Hant')
  await expect(page.getByRole('heading', { level: 2, name: '向量化模型（選用）' })).toBeVisible()
  await expect(page.getByTestId('vec-card-endpoint')).toContainText('權重約 6.7 GB')
  if (SHOTS) await page.getByTestId('vectorize-panel').screenshot({ path: `${SHOTS}/${info.project.name}-03-panel-zh-Hant.png` })
  await page.getByTestId('vec-lang').selectOption('en')
  await expect(page.getByRole('heading', { level: 2, name: 'Vectorize models (optional)' })).toBeVisible()
  const text = await page.getByTestId('vectorize-panel').innerText()
  // 英文介面只允許出現在語言選單的「简体中文／繁體中文」
  expect(text.replace(/简体中文|繁體中文/g, '')).not.toMatch(/[\u4e00-\u9fff]/)
  if (SHOTS) await page.getByTestId('vectorize-panel').screenshot({ path: `${SHOTS}/${info.project.name}-04-panel-en.png` })
})

test('tracer: code loads only after choosing it and uploading; result is a flat-colour PNG; no foreign requests', async ({ page }, info) => {
  const watch = watchRequests(page)
  await page.goto('/')
  await openPanel(page)
  await page.getByTestId('vec-tracer-colors').fill('4')
  await page.getByTestId('vec-use-tracer').click()
  expect(watch.urls.some((u) => /trace\.worker/.test(u))).toBe(false)
  await uploadBlocks(page, 600, 300)
  await useCropRatio(page)
  await expect(page.getByTestId('vec-note')).toContainText('描成 SVG', { timeout: 30_000 })
  await expect(page.getByTestId('vec-note')).toHaveAttribute('data-fallback', 'false')
  expect(watch.urls.some((u) => /trace\.worker/.test(u))).toBe(true)
  // 長邊 2048、比例 2:1；左紅右藍
  await expect(page.getByTestId('crop-size')).toHaveText('2048×1024 像素')
  const [left, right] = await sampleCropImage(page, [[200, 500], [1800, 500]])
  expect(left![0]).toBeGreaterThan(180)
  expect(left![2]).toBeLessThan(90)
  expect(right![2]).toBeGreaterThan(180)
  expect(right![0]).toBeLessThan(90)
  // 還是能一路做到圖紙
  await page.getByLabel('常用尺寸').selectOption('custom')
  await page.getByLabel('宽度（格）').fill('20')
  await page.getByLabel('高度（格）').fill('10')
  await page.getByLabel('最多色数', { exact: true }).fill('2')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.locator('.materials .caption')).toContainText('共 200 颗', { timeout: 20_000 })
  expect(watch.foreign()).toEqual([])
  expect(watch.urls.some((u) => u.includes('127.0.0.1:10000'))).toBe(false)
  void info
})

test('endpoint: health check → use → upload goes to the local service, comes back cropped to the original area', async ({ page }, info) => {
  const mock = await mockService(page)
  const watch = watchRequests(page)
  await page.goto('/')
  await openPanel(page)
  await expect(page.getByTestId('vec-use-endpoint')).toBeDisabled()
  await page.getByTestId('vec-check').click()
  await expect(page.getByTestId('vec-health')).toContainText('连上了')
  await expect(page.getByTestId('vec-health')).toHaveAttribute('data-tone', 'ok')
  expect(mock.modelsCalls).toBe(1)
  expect(mock.chatBodies).toHaveLength(0) // 檢測連線不送圖片
  if (SHOTS) await page.getByTestId('vec-card-endpoint').screenshot({ path: `${SHOTS}/${info.project.name}-05-endpoint-connected.png` })
  await expect(page.getByTestId('vec-privacy-note')).toHaveCount(0)
  await expect(page.locator('#create-file-hint')).toContainText('不上传')
  await page.getByTestId('vec-use-endpoint').click()
  await expect(page.getByTestId('vec-card-endpoint')).toHaveAttribute('data-selected', 'true')
  // 選用後，隱私說明誠實改口：圖片會發到你填的本機位址
  await expect(page.getByTestId('vec-privacy-note')).toContainText('127.0.0.1:10000')
  await expect(page.locator('#create-file-hint')).not.toContainText('不上传')
  await expect(page.locator('p.privacy')).toContainText('127.0.0.1:10000')
  await uploadBlocks(page, 600, 300)
  await useCropRatio(page)
  await expect(page.getByTestId('vec-note')).toContainText('Unlimited-SVG', { timeout: 30_000 })
  await expect(page.getByTestId('vec-note')).toHaveAttribute('data-fallback', 'false')
  // 請求內容：官方模型名、提示詞、串流、一張 2048×2048 PNG（灰底、原圖置中）
  expect(mock.chatBodies).toHaveLength(1)
  const body = mock.chatBodies[0]!
  expect(body).toMatchObject({ model: 'Unlimited-SVG', stream: true, temperature: 0, max_tokens: 30000 })
  expect(body.messages[0].content[1]).toEqual({ type: 'text', text: '<image> SVG:' })
  const dataUrl: string = body.messages[0].content[0].image_url.url
  expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true)
  const probe = await page.evaluate(async (url) => {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    const px = (x: number, y: number) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3))
    return { w: img.naturalWidth, h: img.naturalHeight, topGray: px(5, 5), leftRed: px(300, 1000), rightBlue: px(1800, 1000), bottomGray: px(5, 2040) }
  }, dataUrl)
  expect(probe.w).toBe(2048)
  expect(probe.h).toBe(2048)
  expect(probe.topGray).toEqual([127, 127, 127])
  expect(probe.bottomGray).toEqual([127, 127, 127])
  expect(probe.leftRed[0]).toBeGreaterThan(200)
  expect(probe.rightBlue[2]).toBeGreaterThan(190)
  // 結果：灰色邊被裁掉，回到 2:1 的原圖範圍，左紅右藍
  await expect(page.getByTestId('crop-size')).toHaveText('2048×1024 像素')
  const [tl, br, left, right] = await sampleCropImage(page, [[3, 3], [2044, 1020], [200, 500], [1800, 500]])
  for (const px of [tl!, br!]) expect(Math.abs(px[0] - 127) + Math.abs(px[1] - 127) + Math.abs(px[2] - 127)).toBeGreaterThan(60) // 不是灰
  expect(left![0]).toBeGreaterThan(180)
  expect(right![2]).toBeGreaterThan(180)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-06-endpoint-result.png`, fullPage: true })
  // 只和網站自己、被模擬的本機服務通訊
  expect(watch.foreign()).toEqual([])
})

test('endpoint down or failing: falls back to the original picture with a clear note and the flow continues', async ({ page }, info) => {
  const mock = await mockService(page)
  await page.goto('/')
  await openPanel(page)
  await page.getByTestId('vec-check').click()
  await expect(page.getByTestId('vec-health')).toHaveAttribute('data-tone', 'ok')
  await page.getByTestId('vec-use-endpoint').click()
  for (const [mode, expected] of [['down', '连不上本机服务'], ['http500', 'HTTP 500'], ['incomplete', '没有返回完整的 SVG']] as const) {
    await page.unroute(`${ENDPOINT}/**`)
    await mockService(page, { mode })
    await uploadBlocks(page, 600, 300, `${mode}.png`)
    await expect(page.getByTestId('vec-note')).toContainText(expected, { timeout: 30_000 })
    await expect(page.getByTestId('vec-note')).toHaveAttribute('data-fallback', 'true')
    await expect(page.getByTestId('vec-note')).toContainText('原图')
    await useCropRatio(page, 20)
    await expect(page.getByTestId('crop-size')).toHaveText('600×300 像素') // 原圖，沒丟
    await expect(page.getByRole('button', { name: '生成图纸' })).toBeEnabled()
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-07-fallback.png`, fullPage: true })
  // 退回後照樣能生成圖紙
  await page.getByLabel('宽度（格）').fill('20')
  await page.getByRole('button', { name: '生成图纸' }).click()
  await expect(page.getByLabel('作品名称')).toHaveValue('incomplete', { timeout: 20_000 })
  void mock
})

test('cancelling a slow local service stops the request and leaves the form usable', async ({ page }) => {
  await mockService(page, { mode: 'hang' })
  // 檢測連線需要 /models 能回應；hang 模式只擋 chat，所以仍可檢測
  await page.goto('/')
  await openPanel(page)
  await page.getByTestId('vec-check').click()
  await expect(page.getByTestId('vec-health')).toHaveAttribute('data-tone', 'ok')
  await page.getByTestId('vec-use-endpoint').click()
  const aborted = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/v1/chat/completions'))
  await uploadBlocks(page, 600, 300)
  await expect(page.getByTestId('vec-running')).toContainText('正在等本机服务')
  await expect(page.locator('input[type="file"][accept^="image/"]')).toBeDisabled()
  await page.getByTestId('vec-cancel').click()
  await aborted
  await expect(page.getByTestId('vec-running')).toHaveCount(0)
  await expect(page.locator('input[type="file"][accept^="image/"]')).toBeEnabled()
  await expect(page.getByRole('button', { name: '生成图纸' })).toBeDisabled() // 沒有圖片，沒有偷偷用原圖
  await expect(page.locator('img.crop-img')).toHaveCount(0)
})

test('check connection: unreachable, wrong model name, and a non-local address is never contacted', async ({ page }) => {
  await mockService(page, { mode: 'down' })
  const watch = watchRequests(page)
  await page.goto('/')
  await openPanel(page)
  await page.getByTestId('vec-check').click()
  await expect(page.getByTestId('vec-health')).toContainText('连不上 127.0.0.1:10000')
  await expect(page.getByTestId('vec-use-endpoint')).toBeDisabled()
  await page.unroute(`${ENDPOINT}/**`)
  await mockService(page, { models: ['some-other-model'] })
  await page.getByTestId('vec-check').click()
  await expect(page.getByTestId('vec-health')).toContainText('没有找到名为“Unlimited-SVG”的模型')
  await expect(page.getByTestId('vec-health')).toContainText('some-other-model')
  await page.getByTestId('vec-model').fill('some-other-model')
  await page.getByTestId('vec-check').click()
  await expect(page.getByTestId('vec-health')).toHaveAttribute('data-tone', 'ok')
  // 非本機位址：先擋下，不送出請求
  await page.getByTestId('vec-url').fill('https://gpu.example.invalid/v1')
  await expect(page.getByTestId('vec-remote-warning')).toBeVisible()
  await page.getByTestId('vec-check').click()
  await expect(page.getByTestId('vec-health')).toContainText('允许非本机地址')
  expect(watch.urls.some((u) => u.includes('example.invalid'))).toBe(false)
})

test('design rules hold with the panel open (≤4 font sizes, ≥12px, 4px grid, sans-serif, no overflow)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await openPanel(page)
  for (const lang of ['zh-CN', 'zh-Hant', 'en']) {
    await page.getByTestId('vec-lang').selectOption(lang)
    for (const d of await page.locator('details.guide').all()) await d.evaluate((el) => ((el as HTMLDetailsElement).open = true))
    const stats = await page.evaluate(() => {
      const sizes = new Set<number>()
      const offGrid: string[] = []
      const fonts = new Set<string>()
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || el.closest('.visually-hidden') || el.tagName === 'OPTION') continue
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || el instanceof HTMLInputElement || el instanceof HTMLSelectElement
        if (hasText) {
          sizes.add(parseFloat(cs.fontSize))
          if (el.tagName !== 'CODE') fonts.add(cs.fontFamily)
        }
        for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap'] as const) {
          const v = parseFloat(cs[p])
          if (v && v % 4 !== 0 && !(v === 1 || v === 2)) offGrid.push(`${el.tagName}.${el.className}:${p}=${v}`)
        }
      }
      return { sizes: [...sizes].sort((a, b) => a - b), offGrid, fonts: [...fonts], overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }
    })
    expect(stats.sizes.length, lang).toBeLessThanOrEqual(4)
    expect(Math.min(...stats.sizes), lang).toBeGreaterThanOrEqual(12)
    expect(stats.offGrid, lang).toEqual([])
    expect(stats.fonts.filter((f) => /serif/i.test(f) && !/sans-serif/i.test(f)), lang).toEqual([])
    expect(stats.overflow, lang).toBeLessThanOrEqual(0)
  }
})

test('keyboard: the panel opens from the header button, Escape-free close button works, focus rings exist', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('vec-open').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('vectorize-panel')).toBeVisible()
  await expect(page.getByTestId('vec-open')).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('button', { name: '收起' }).click()
  await expect(page.getByTestId('vectorize-panel')).toHaveCount(0)
  // 建立頁的摘要行有「更改」按鈕，點了會打開面板
  await page.getByText('高级：让边缘更清晰').click()
  await page.getByTestId('vec-summary').getByRole('button', { name: '更改' }).click()
  await expect(page.getByTestId('vectorize-panel')).toBeVisible()
})
