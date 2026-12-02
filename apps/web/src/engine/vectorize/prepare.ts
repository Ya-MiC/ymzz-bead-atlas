/** 瀏覽器端的圖片前處理與後處理（需要 DOM／canvas；邏輯測試在 Playwright）。 */
import { ENDPOINT_PAD, padGeometry } from './endpoint.ts'

export interface PreparedImage {
  dataUrl: string
  /** 原圖在 2048×2048 畫布裡的位置（用來把模型輸出裁回原圖範圍） */
  geometry: { x: number; y: number; w: number; h: number }
}

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('read failed'))
    r.readAsDataURL(blob)
  })

const canvasToPng = (c: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('png failed'))), 'image/png'))

/** 與官方 infer 範例相同：EXIF 轉正、透明墊白、長邊縮到 2048、置中、灰底 127。 */
export async function prepareForEndpoint(file: Blob): Promise<PreparedImage> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const g = padGeometry(bmp.width, bmp.height)
    const canvas = document.createElement('canvas')
    canvas.width = ENDPOINT_PAD
    canvas.height = ENDPOINT_PAD
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.fillStyle = 'rgb(127,127,127)'
    ctx.fillRect(0, 0, ENDPOINT_PAD, ENDPOINT_PAD)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(g.x, g.y, g.w, g.h)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, g.x, g.y, g.w, g.h)
    return { dataUrl: await blobToDataUrl(await canvasToPng(canvas)), geometry: g }
  } finally {
    bmp.close()
  }
}

/** 把模型畫出的 2048×2048 方形 PNG 裁回原圖的位置與比例。 */
export async function cropToGeometry(png: File, g: PreparedImage['geometry']): Promise<File> {
  const bmp = await createImageBitmap(png)
  try {
    const k = bmp.width / ENDPOINT_PAD
    const sx = Math.round(g.x * k)
    const sy = Math.round(g.y * (bmp.height / ENDPOINT_PAD))
    const sw = Math.max(1, Math.min(bmp.width - sx, Math.round(g.w * k)))
    const sh = Math.max(1, Math.min(bmp.height - sy, Math.round(g.h * (bmp.height / ENDPOINT_PAD))))
    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh)
    return new File([await canvasToPng(canvas)], png.name, { type: 'image/png' })
  } finally {
    bmp.close()
  }
}
