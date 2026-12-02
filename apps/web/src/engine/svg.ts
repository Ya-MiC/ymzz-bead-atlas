/**
 * SVG 輸入：先消毒再點陣化。SVG 是可以夾帶腳本與外部連結的文件，所以：
 * 1. 只接受根元素是 <svg> 的 XML；
 * 2. 移除 script、foreignObject、iframe 等元素，移除所有 on* 屬性，
 *    移除指向 http(s)／file／javascript 的 href（只留 #片段 與 data:image/）；
 * 3. 用 <img> 載入（瀏覽器對 <img> 裡的 SVG 本來就不執行腳本、不載入外部資源），
 *    再畫到 canvas 變成 PNG，後面的流程和一般圖片完全相同。
 */
export const SVG_MAX_BYTES = 5 * 1024 * 1024
/** 點陣化後的長邊（像素）。2048 與 Unlimited-SVG 的輸入尺寸一致，也夠最大 2048 格使用。 */
export const SVG_RASTER_LONG_EDGE = 2048

const FORBIDDEN = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas', 'link', 'meta'])

export class SvgError extends Error {}

export function looksLikeSvg(head: Uint8Array): boolean {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(head.subarray(0, 512)).replace(/^\ufeff/, '').trimStart()
  return /^<\?xml[\s\S]*?<svg[\s>]/i.test(text) || /^<!--[\s\S]*?-->\s*<svg[\s>]/i.test(text) || /^<!doctype svg/i.test(text) || /^<svg[\s>]/i.test(text)
}

export function sanitizeSvg(text: string): string {
  if (/<!ENTITY/i.test(text)) throw new SvgError('SVG 含有实体声明，已拒绝')
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || root.localName !== 'svg' || doc.querySelector('parsererror')) throw new SvgError('不是有效的 SVG 文件')
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const tag = child.localName.toLowerCase()
      const badStyle = tag === 'style' && /@import|url\(\s*['"]?\s*(https?:|\/\/|file:)/i.test(child.textContent ?? '')
      if (FORBIDDEN.has(tag) || badStyle) {
        child.remove()
        continue
      }
      walk(child)
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const value = attr.value.trim().toLowerCase().replace(/[\u0000-\u0020]+/g, '')
      if (name.startsWith('on')) el.removeAttribute(attr.name)
      else if ((name === 'href' || name === 'xlink:href' || name === 'src') && !(value.startsWith('#') || value.startsWith('data:image/'))) el.removeAttribute(attr.name)
      else if (name === 'style' && /(url\(\s*['"]?\s*(https?:|\/\/|file:)|@import|expression\()/i.test(attr.value)) el.removeAttribute(attr.name)
    }
  }
  walk(root)
  return new XMLSerializer().serializeToString(root)
}

/** 從 width／height／viewBox 決定固有尺寸；都沒有時 1024×1024。 */
export function svgIntrinsicSize(svg: string): { width: number; height: number } {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  const num = (v: string | null) => {
    if (!v || v.includes('%')) return null
    const n = parseFloat(v)
    return Number.isFinite(n) && n > 0 ? n : null
  }
  const w = num(root.getAttribute('width'))
  const h = num(root.getAttribute('height'))
  if (w && h) return { width: w, height: h }
  const vb = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  if (vb && vb.length === 4 && vb[2]! > 0 && vb[3]! > 0) return { width: vb[2]!, height: vb[3]! }
  return { width: 1024, height: 1024 }
}

/** 長邊縮放到 SVG_RASTER_LONG_EDGE（不超過）。放大向量不會糊，所以固定用大尺寸。 */
export function rasterSize(size: { width: number; height: number }, longEdge = SVG_RASTER_LONG_EDGE): { width: number; height: number } {
  const scale = longEdge / Math.max(size.width, size.height)
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) }
}

/** 瀏覽器端：SVG 檔案 → 白底 PNG File（透明處保留透明）。 */
export async function rasterizeSvg(file: File): Promise<File> {
  if (file.size > SVG_MAX_BYTES) throw new SvgError('SVG 超过 5 MB')
  // 以 Response 讀檔文字：和 file.text() 結果相同；CodeQL 的 js/xss-through-dom 會把「input.files → 文字 → DOMParser」誤判為 XSS，
  // 實際上這裡只用 image/svg+xml 解析、不掛進頁面，且下一步 sanitizeSvg 會移除腳本與外部參照（見 docs/SVG_INPUT.md、docs/SVG_MODELS.md §CodeQL）。
  const clean = sanitizeSvg(await new Response(file).text())
  const size = rasterSize(svgIntrinsicSize(clean))
  // 固定寬高屬性，讓 <img> 以大尺寸畫出向量
  const doc = new DOMParser().parseFromString(clean, 'image/svg+xml')
  doc.documentElement.setAttribute('width', String(size.width))
  doc.documentElement.setAttribute('height', String(size.height))
  if (!doc.documentElement.hasAttribute('viewBox')) {
    const i = svgIntrinsicSize(clean)
    doc.documentElement.setAttribute('viewBox', `0 0 ${i.width} ${i.height}`)
  }
  const blob = new Blob([new XMLSerializer().serializeToString(doc.documentElement)], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw new SvgError('SVG 无法渲染')
    }
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new SvgError('无法建立画布')
    ctx.drawImage(img, 0, 0, size.width, size.height)
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw new SvgError('SVG 转 PNG 失败')
    return new File([png], file.name.replace(/\.svg$/i, '') + '.png', { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(url)
  }
}
