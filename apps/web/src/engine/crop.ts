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

/** 最大的置中裁切框，寬高比 = aspect（寬／高）。 */
export function centerAspect(imgW: number, imgH: number, aspect: number): Crop {
  let w = imgW
  let h = w / aspect
  if (h > imgH) {
    h = imgH
    w = h * aspect
  }
  w = Math.max(1, Math.round(w))
  h = Math.max(1, Math.round(h))
  return clampCrop({ x: Math.floor((imgW - w) / 2), y: Math.floor((imgH - h) / 2), width: w, height: h }, imgW, imgH)
}

/** 由兩個角點拖出一個鎖定寬高比的框；朝拖動方向延伸，不超出圖片。 */
export function cropFromPointsAspect(ax: number, ay: number, bx: number, by: number, aspect: number, imgW: number, imgH: number): Crop {
  ;[ax, ay, bx, by] = [ax, ay, bx, by].map(Math.round) as [number, number, number, number]
  let w = Math.abs(bx - ax)
  let h = Math.abs(by - ay)
  if (w / Math.max(h, 1e-9) > aspect) w = h * aspect
  else h = w / aspect
  const availW = bx >= ax ? imgW - ax : ax
  const availH = by >= ay ? imgH - ay : ay
  const shrink = Math.min(1, availW / Math.max(w, 1e-9), availH / Math.max(h, 1e-9))
  w = Math.max(1, Math.round(w * shrink))
  h = Math.max(1, Math.round(h * shrink))
  const x = bx >= ax ? ax : ax - w
  const y = by >= ay ? ay : ay - h
  return clampCrop({ x, y, width: w, height: h }, imgW, imgH)
}

/** 拖右下角改大小並保持寬高比；以寬度為主。 */
export function resizeCropAspect(c: Crop, dw: number, dh: number, aspect: number, imgW: number, imgH: number): Crop {
  // 取對角線方向的變化量較大者，手感比只看寬度自然
  const byW = c.width + dw
  const byH = (c.height + dh) * aspect
  let w = Math.abs(dw) >= Math.abs(dh * aspect) ? byW : byH
  w = Math.min(Math.max(1, w), imgW - c.x, (imgH - c.y) * aspect)
  const width = Math.max(1, Math.round(w))
  const height = Math.max(1, Math.min(imgH - c.y, Math.round(width / aspect)))
  return { ...c, width, height }
}

/** 裁切框改成指定寬高比時，保留中心點、盡量保留面積。 */
export function applyAspect(c: Crop, aspect: number, imgW: number, imgH: number): Crop {
  // 原本就是「整張圖能放下的最大框」→ 換比例後仍取最大框（避免差 1 像素）
  const prevMax = centerAspect(imgW, imgH, c.width / c.height)
  if (c.width >= prevMax.width - 1 && c.height >= prevMax.height - 1) return centerAspect(imgW, imgH, aspect)
  const cx = c.x + c.width / 2
  const cy = c.y + c.height / 2
  let w = Math.sqrt(c.width * c.height * aspect)
  let h = w / aspect
  const scale = Math.min(1, imgW / w, imgH / h)
  w *= scale
  h *= scale
  return clampCrop({ x: cx - w / 2, y: cy - h / 2, width: w, height: h }, imgW, imgH)
}

/** 以中心縮放裁切框，pct = 新面積邊長相對「最大可能框」的百分比（1–100）。aspect 為 null 時沿用目前比例。 */
export function scaleCropToPercent(c: Crop, pct: number, aspect: number | null, imgW: number, imgH: number): Crop {
  const a = aspect ?? c.width / c.height
  const max = centerAspect(imgW, imgH, a)
  const f = Math.min(100, Math.max(1, pct)) / 100
  const w = Math.max(1, max.width * f)
  const h = Math.max(1, max.height * f)
  const cx = c.x + c.width / 2
  const cy = c.y + c.height / 2
  const x = Math.min(Math.max(0, cx - w / 2), imgW - w)
  const y = Math.min(Math.max(0, cy - h / 2), imgH - h)
  return clampCrop({ x, y, width: w, height: h }, imgW, imgH)
}
