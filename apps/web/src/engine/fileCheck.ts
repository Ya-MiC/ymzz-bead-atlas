// 與 DSH Host 相同的上限：15 MB、單邊 12000 px、4000 萬像素。檔案類型看魔數，不信副檔名。
export const MAX_BYTES = 15 * 1024 * 1024
export const MAX_SIDE = 12000
export const MAX_PIXELS = 40_000_000

export type ImageKind = 'png' | 'jpeg' | 'webp' | 'gif'

export function sniffImage(head: Uint8Array): ImageKind | null {
  const b = head
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp'
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'gif'
  return null
}

export class InputError extends Error {
  readonly code: 'too-large' | 'unsupported' | 'too-many-pixels' | 'empty'
  constructor(code: InputError['code'], message: string) {
    super(message)
    this.code = code
  }
}

export function checkFile(size: number, head: Uint8Array): ImageKind {
  if (size === 0) throw new InputError('empty', '文件是空的')
  if (size > MAX_BYTES) throw new InputError('too-large', '图片超过 15 MB，请先压缩')
  const kind = sniffImage(head)
  if (!kind) throw new InputError('unsupported', '只支持 PNG、JPEG、WebP、GIF 图片')
  return kind
}

export function checkDimensions(width: number, height: number): void {
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS)
    throw new InputError('too-many-pixels', '图片尺寸太大（单边最多 12000 像素，总共最多 4000 万像素）')
}
