/** 裁切框，單位是原圖像素（已依 EXIF 轉正）。 */
export interface Crop {
  x: number
  y: number
  width: number
  height: number
}

export const fullCrop = (w: number, h: number): Crop => ({ x: 0, y: 0, width: w, height: h })

/** 取整數並限制在圖片內，最小 1×1。 */
export function clampCrop(c: Crop, imgW: number, imgH: number): Crop {
  const x = Math.min(Math.max(0, Math.round(c.x)), imgW - 1)
  const y = Math.min(Math.max(0, Math.round(c.y)), imgH - 1)
  const width = Math.min(Math.max(1, Math.round(c.width)), imgW - x)
  const height = Math.min(Math.max(1, Math.round(c.height)), imgH - y)
  return { x, y, width, height }
}

export const isFull = (c: Crop, w: number, h: number) => c.x === 0 && c.y === 0 && c.width === w && c.height === h

/** 由兩個角點（任意順序）建立裁切框；square 時取較短邊做正方形，朝拖動方向延伸。 */
export function cropFromPoints(ax: number, ay: number, bx: number, by: number, square: boolean, imgW: number, imgH: number): Crop {
  // 先取整數，正方形才不會因為 x 與寬各自四捨五入而差 1 像素
  ;[ax, ay, bx, by] = [ax, ay, bx, by].map(Math.round) as [number, number, number, number]
  let w = Math.abs(bx - ax)
  let h = Math.abs(by - ay)
  if (square) {
    const s = Math.min(w, h, bx >= ax ? imgW - ax : ax, by >= ay ? imgH - ay : ay)
    w = h = s
  }
  const x = bx >= ax ? ax : ax - w
  const y = by >= ay ? ay : ay - h
  return clampCrop({ x, y, width: w, height: h }, imgW, imgH)
}

/** 移動裁切框（不改大小），不超出圖片。 */
export function moveCrop(c: Crop, dx: number, dy: number, imgW: number, imgH: number): Crop {
  return { ...c, x: Math.min(Math.max(0, Math.round(c.x + dx)), imgW - c.width), y: Math.min(Math.max(0, Math.round(c.y + dy)), imgH - c.height) }
}

/** 拖動右下角改大小。 */
export function resizeCrop(c: Crop, dw: number, dh: number, square: boolean, imgW: number, imgH: number): Crop {
  let width = Math.min(Math.max(1, Math.round(c.width + dw)), imgW - c.x)
  let height = Math.min(Math.max(1, Math.round(c.height + dh)), imgH - c.y)
  if (square) width = height = Math.min(width, height)
  return { ...c, width, height }
}

/** 最大的置中正方形。 */
export function centerSquare(imgW: number, imgH: number): Crop {
  const s = Math.min(imgW, imgH)
  return { x: Math.floor((imgW - s) / 2), y: Math.floor((imgH - s) / 2), width: s, height: s }
}
