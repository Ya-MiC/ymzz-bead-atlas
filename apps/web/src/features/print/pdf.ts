/**
 * 極小的 PDF 1.4 產生器：每頁一張 JPEG（DCTDecode），鋪滿 A4。
 * 為什麼不用 jsPDF／pdf-lib（都是 MIT）：圖紙要印中文色名與說明，PDF 內嵌 CJK 字型要多帶數 MB 的字型檔
 * （還有字型授權問題）。改成先在瀏覽器用系統字型把每頁畫成圖片，再包成 PDF，零依賴、零字型授權。
 */
export interface PdfImagePage {
  /** JPEG 位元組 */
  jpeg: Uint8Array
  /** 圖片像素寬高 */
  width: number
  height: number
}

export interface PdfOptions {
  title?: string
  /** 頁面大小（pt）；預設 A4 595.28×841.89 */
  pageWidth?: number
  pageHeight?: number
}

const enc = new TextEncoder()
const A4 = { w: 595.28, h: 841.89 }

/** PDF 文字字串：非 ASCII 用 UTF-16BE＋BOM 的十六進位字串。 */
export function pdfString(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return `(${s.replace(/[\\()]/g, (c) => '\\' + c)})`
  let hex = 'FEFF'
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()
  return `<${hex}>`
}

export function buildPdf(pages: PdfImagePage[], opts: PdfOptions = {}): Uint8Array {
  if (!pages.length) throw new RangeError('PDF 至少要一页')
  const pw = opts.pageWidth ?? A4.w
  const ph = opts.pageHeight ?? A4.h
  const chunks: Uint8Array[] = []
  let length = 0
  const offsets: number[] = []
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? enc.encode(b) : b
    chunks.push(u)
    length += u.length
  }
  // 物件編號：1 Catalog，2 Pages，3 Info，之後每頁 3 個（Page、Contents、Image）
  const pageObj = (i: number) => 4 + i * 3
  const total = 3 + pages.length * 3
  const begin = (n: number) => {
    offsets[n] = length
    push(`${n} 0 obj\n`)
  }
  push('%PDF-1.4\n')
  // 二進位註解行，讓傳輸工具把檔案當二進位
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))
  begin(1)
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  begin(2)
  push(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] >>\nendobj\n`)
  begin(3)
  push(`<< /Producer (Beads, Yours)${opts.title ? ` /Title ${pdfString(opts.title)}` : ''} >>\nendobj\n`)
  pages.forEach((p, i) => {
    const n = pageObj(i)
    // 等比縮放置中
    const s = Math.min(pw / p.width, ph / p.height)
    const w = p.width * s
    const h = p.height * s
    const x = (pw - w) / 2
    const y = (ph - h) / 2
    const content = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q\n`
    begin(n)
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>\nendobj\n`)
    begin(n + 1)
    push(`<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`)
    begin(n + 2)
    push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`)
    push(p.jpeg)
    push('\nendstream\nendobj\n')
  })
  const xref = length
  let table = `xref\n0 ${total + 1}\n0000000000 65535 f \n`
  for (let n = 1; n <= total; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`
  push(table)
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(length)
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}
