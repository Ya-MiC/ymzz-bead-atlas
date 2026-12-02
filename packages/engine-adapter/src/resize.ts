// 與 Pillow 13.0.0 `Image.resize(size, LANCZOS)` 位元一致的 RGBA 縮放（含預乘 alpha）。
// 演算法移植自 Pillow src/libImaging/Resample.c 與 Convert.c（MIT-CMU 授權，見 ../THIRD_PARTY.md）。
// 保留 Pillow 的定點精度（22 bit）、邊界取整與「水平／垂直先後」規則，讓瀏覽器與 Python 引擎結果相同。

const PRECISION_BITS = 32 - 8 - 2
const ONE = 2 ** PRECISION_BITS
const HALF = 2 ** (PRECISION_BITS - 1)
const SUPPORT = 3.0

function sinc(x: number): number {
  if (x === 0.0) return 1.0
  const px = x * Math.PI
  return Math.sin(px) / px
}
function lanczos(x: number): number {
  return -3.0 <= x && x < 3.0 ? sinc(x) * sinc(x / 3) : 0.0
}

interface Coeffs {
  ksize: number
  bounds: Int32Array // [xmin, count] * outSize
  kk: Int32Array // 已轉定點
}

function precompute(inSize: number, outSize: number): Coeffs {
  const scale = inSize / outSize
  const filterscale = scale < 1.0 ? 1.0 : scale
  const support = SUPPORT * filterscale
  const ksize = Math.ceil(support) * 2 + 1
  const bounds = new Int32Array(outSize * 2)
  const kk = new Int32Array(outSize * ksize)
  const pre = new Float64Array(ksize)
  const inv = 1.0 / filterscale
  for (let xx = 0; xx < outSize; xx++) {
    const center = 0 + (xx + 0.5) * scale
    let ww = 0.0
    let xmin = Math.trunc(center - support + 0.5)
    if (xmin < 0) xmin = 0
    let xmax = Math.trunc(center + support + 0.5)
    if (xmax > inSize) xmax = inSize
    xmax -= xmin
    pre.fill(0)
    for (let x = 0; x < xmax; x++) {
      const w = lanczos((x + xmin - center + 0.5) * inv)
      pre[x] = w
      ww += w
    }
    if (ww !== 0.0) for (let x = 0; x < xmax; x++) pre[x] = pre[x]! / ww
    for (let x = 0; x < ksize; x++) {
      const v = pre[x]!
      kk[xx * ksize + x] = v < 0 ? Math.trunc(-0.5 + v * ONE) : Math.trunc(0.5 + v * ONE)
    }
    bounds[xx * 2] = xmin
    bounds[xx * 2 + 1] = xmax
  }
  return { ksize, bounds, kk }
}

const clip8 = (ss: number): number => {
  const v = Math.floor(ss / ONE)
  return v < 0 ? 0 : v > 255 ? 255 : v
}

function horizontal(src: Uint8Array, srcW: number, outW: number, rows: number, rowOffset: number, c: Coeffs): Uint8Array {
  const out = new Uint8Array(outW * rows * 4)
  for (let yy = 0; yy < rows; yy++) {
    const line = (yy + rowOffset) * srcW * 4
    for (let xx = 0; xx < outW; xx++) {
      const xmin = c.bounds[xx * 2]!
      const xmax = c.bounds[xx * 2 + 1]!
      const k = xx * c.ksize
      let s0 = HALF, s1 = HALF, s2 = HALF, s3 = HALF
      for (let x = 0; x < xmax; x++) {
        const p = line + (x + xmin) * 4
        const w = c.kk[k + x]!
        s0 += src[p]! * w
        s1 += src[p + 1]! * w
        s2 += src[p + 2]! * w
        s3 += src[p + 3]! * w
      }
      const o = (yy * outW + xx) * 4
      out[o] = clip8(s0); out[o + 1] = clip8(s1); out[o + 2] = clip8(s2); out[o + 3] = clip8(s3)
    }
  }
  return out
}

function vertical(src: Uint8Array, w: number, outH: number, c: Coeffs): Uint8Array {
  const out = new Uint8Array(w * outH * 4)
  for (let yy = 0; yy < outH; yy++) {
    const ymin = c.bounds[yy * 2]!
    const ymax = c.bounds[yy * 2 + 1]!
    const k = yy * c.ksize
    for (let xx = 0; xx < w; xx++) {
      let s0 = HALF, s1 = HALF, s2 = HALF, s3 = HALF
      for (let y = 0; y < ymax; y++) {
        const p = ((y + ymin) * w + xx) * 4
        const wt = c.kk[k + y]!
        s0 += src[p]! * wt
        s1 += src[p + 1]! * wt
        s2 += src[p + 2]! * wt
        s3 += src[p + 3]! * wt
      }
      const o = (yy * w + xx) * 4
      out[o] = clip8(s0); out[o + 1] = clip8(s1); out[o + 2] = clip8(s2); out[o + 3] = clip8(s3)
    }
  }
  return out
}

/** RGBA → RGBa（Pillow rgbA2rgba，MULDIV255）。 */
export function premultiply(data: Uint8Array | Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]!
    for (let c = 0; c < 3; c++) {
      const tmp = data[i + c]! * a + 128
      out[i + c] = ((tmp >> 8) + tmp) >> 8
    }
    out[i + 3] = a
  }
  return out
}

/** RGBa → RGBA（Pillow rgba2rgbA，整數除法截斷）。 */
export function unpremultiply(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]!
    for (let c = 0; c < 3; c++) {
      const v = data[i + c]!
      out[i + c] = a === 255 || a === 0 ? v : Math.min(255, Math.trunc((255 * v) / a))
    }
    out[i + 3] = a
  }
  return out
}

export interface RgbaBuffer {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
}

/** 與 Pillow `Image.convert('RGBA').resize((w, h), Image.LANCZOS)` 相同。 */
export function resizeLanczosRgba(src: RgbaBuffer, outW: number, outH: number): { width: number; height: number; data: Uint8Array } {
  const { width: inW, height: inH } = src
  if (src.data.length !== inW * inH * 4) throw new Error('RGBA 資料長度與尺寸不符')
  if (!(outW >= 1 && outH >= 1 && Number.isInteger(outW) && Number.isInteger(outH))) throw new Error('輸出尺寸必須是正整數')
  if (inW === outW && inH === outH) return { width: outW, height: outH, data: new Uint8Array(src.data) }
  let img = premultiply(src.data)
  const needH = outW !== inW
  const needV = outH !== inH
  const horizontalFirst = !(inH - outH > 0 && inH - outH > (inW - outW) * 2)
  let curW = inW
  if (horizontalFirst) {
    const cv = needV ? precompute(inH, outH) : null
    if (needH) {
      let first = 0
      let rows = inH
      if (cv) {
        first = cv.bounds[0]!
        const last = cv.bounds[outH * 2 - 2]! + cv.bounds[outH * 2 - 1]!
        rows = last - first
        if (first !== 0) for (let i = 0; i < outH; i++) cv.bounds[i * 2] = cv.bounds[i * 2]! - first
      }
      img = horizontal(img, curW, outW, rows, first, precompute(inW, outW))
      curW = outW
    }
    if (cv) img = vertical(img, curW, outH, cv)
  } else {
    if (needV) img = vertical(img, curW, outH, precompute(inH, outH))
    if (needH) {
      img = horizontal(img, curW, outW, outH, 0, precompute(inW, outW))
      curW = outW
    }
  }
  return { width: outW, height: outH, data: unpremultiply(img) }
}

/** convert.py 的網格尺寸規則：只給寬就依比例算高；都不給時寬 48。 */
export const GRID_PARITY_MAX = 300
/** 網頁版允許的最大邊長（超過 300 的部分沒有 Python 對照，見 docs/BEAD_SIZES.md）。 */
export const GRID_LARGE_MAX = 2048

export function gridSize(srcW: number, srcH: number, width = 0, height = 0, maxSide: number = GRID_PARITY_MAX): { width: number; height: number } {
  let w: number, h: number
  if (width && height) [w, h] = [width, height]
  else if (width) [w, h] = [width, Math.max(1, pyRound((srcH * width) / srcW))]
  else if (height) [w, h] = [Math.max(1, pyRound((srcW * height) / srcH)), height]
  else [w, h] = [48, Math.max(1, pyRound((srcH * 48) / srcW))]
  if (w < 1 || w > maxSide || h < 1 || h > maxSide) throw new Error(`網格寬高必須各在 1 與 ${maxSide} 格之間`)
  return { width: w, height: h }
}

function pyRound(x: number): number {
  const r = Math.round(x)
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}
