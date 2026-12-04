import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'

/**
 * 官網「下載／安裝」頁：三種安裝方式、複製按鈕、授權與商業授權、常見問題；
 * 下載連結指向 GitHub Releases 的固定檔名；設計規則（≤ 4 級字、≥ 12px、無襯線、無橫向捲動）。
 */
const SHOTS = process.env.PRODUCT_SHOTS

test('download page: three install ways, copy buttons, license, FAQ', async ({ page, context }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])

  // 首頁有入口
  await page.goto('/')
  await page.getByTestId('nav-download').click()
  await expect(page).toHaveURL(/download\.html$/)
  await expect(page).toHaveTitle(/下载与安装/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('下载与安装')

  // 方式 1：打包版，連到 latest release 的固定檔名
  await expect(page.getByTestId('dl-setup')).toHaveAttribute('href', 'https://github.com/Ya-MiC/ymzz-bead-atlas/releases/latest/download/BeadAtlas-Setup-win-x64.exe')
  await expect(page.getByTestId('dl-zip')).toHaveAttribute('href', /releases\/latest\/download\/BeadAtlas-portable-win-x64\.zip$/)
  await expect(page.getByTestId('dl-sums')).toHaveAttribute('href', /releases\/latest\/download\/SHA256SUMS$/)

  // 方式 2：一行命令＋複製
  await expect(page.getByTestId('code-ps')).toHaveText('irm https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.ps1 | iex')
  await expect(page.getByTestId('code-sh')).toHaveText('curl -fsSL https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.sh | sh')
  await page.getByTestId('copy-sh').click()
  await expect(page.getByTestId('copy-sh')).toHaveText('已复制')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('curl -fsSL https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install.sh | sh')

  // 方式 3：npm / pnpm ＋ AI 提示詞
  await expect(page.getByTestId('code-npm')).toHaveText('npx -y -p pnpm@11.28.5 -p @deepseek-ai/dsh@0.2.2-rc.5 dsh plugin --profile web add @ymzz/bead-atlas')
  await expect(page.getByTestId('code-pnpm')).toHaveText('pnpm dlx @deepseek-ai/dsh@0.2.2-rc.5 plugin --profile web add @ymzz/bead-atlas')
  await page.getByTestId('copy-prompt').click()
  const prompt = await page.evaluate(() => navigator.clipboard.readText())
  expect(prompt).toContain('plugin --profile web add @ymzz/bead-atlas')
  expect(prompt).toContain('Bead Atlas')

  // 授權：說清楚 AGPL 允許商用、商業授權是免除 AGPL 義務；沒有「禁止商用」之類的錯誤說法
  const lic = page.locator('#license')
  await expect(lic).toContainText('AGPL-3.0')
  await expect(lic).toContainText('包括商业用途')
  await expect(page.getByTestId('dl-commercial')).toHaveAttribute('href', /COMMERCIAL-LICENSE\.md$/)
  await expect(page.getByTestId('dl-copyright')).toHaveAttribute('href', /COPYRIGHT-AND-UGC\.md$/)
  await expect(page.getByTestId('footer-copyright')).toHaveAttribute('href', /COPYRIGHT-AND-UGC\.md$/)
  await expect(page.getByTestId('footer-commercial')).toHaveAttribute('href', /COMMERCIAL-LICENSE\.md$/)
  await expect(page.locator('#license')).toContainText('不预装、不贩售')
  await expect(page.locator('main')).not.toContainText(/禁止商用|不得商用|商业使用需购买/)
  await expect(page.locator('#faq details')).toHaveCount(5)

  // 設計規則
  const fonts = await page.evaluate(() => {
    const sizes = new Set<number>()
    const families = new Set<string>()
    for (const el of Array.from(document.querySelectorAll('main *, header *, footer *'))) {
      const node = el as HTMLElement
      if (!node.innerText?.trim() || node.offsetParent === null) continue
      const cs = getComputedStyle(node)
      sizes.add(Math.round(parseFloat(cs.fontSize)))
      families.add(cs.fontFamily)
    }
    return { sizes: [...sizes].sort((a, b) => a - b), families: [...families], overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }
  })
  expect(fonts.sizes[0]).toBeGreaterThanOrEqual(12)
  expect(fonts.sizes.length).toBeLessThanOrEqual(4)
  for (const f of fonts.families) {
    expect(f).toMatch(/sans-serif\s*$/)
    expect(f).not.toMatch(/monospace|Fraunces/i)
  }
  expect(fonts.overflow).toBeLessThanOrEqual(0)

  // 語言切換（和首頁共用設定）
  await page.getByTestId('app-lang').selectOption('en')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Download and install')
  await expect(page.locator('#license')).toContainText('including commercial use')
  await expect(page.locator('#license')).toContainText('never stored on our servers')
  await expect(page.getByTestId('footer-copyright')).toHaveText('Copyright, UGC and takedown')
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true })
    await page.getByTestId('app-lang').selectOption('zh-CN')
    await page.screenshot({ path: `${SHOTS}/download-${info.project.name}.png`, fullPage: true })
  }
  await page.getByTestId('app-lang').selectOption('zh-CN')
  expect(errors).toEqual([])
})
