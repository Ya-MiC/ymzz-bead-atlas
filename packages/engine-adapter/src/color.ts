// 逐行移植自 scripts/convert.py 的 srgb_to_lab 與 delta_e_2000（同一倉庫、同一 MIT 授權）。
// 刻意保留 Python 的運算順序與常數，讓 golden 比對可以逐格一致；不要「優化」成別的公式。

export type Rgb = readonly [number, number, number]
export type Lab = [number, number, number]

const DEG_TO_RAD = Math.PI / 180 // CPython math.radians
const RAD_TO_DEG = 180 / Math.PI // CPython math.degrees
const POW25_7 = 25 ** 7

/** Python 的浮點 % 360：結果與除數同號（非負）。 */
function mod360(x: number): number {
  const m = x % 360
  return m < 0 ? m + 360 : m
}

export function srgbToLab(rgb: Rgb): Lab {
  const lin = rgb.map((channel) => {
    const value = channel / 255.0
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const [red, green, blue] = lin
  const x = (red * 0.4124564 + green * 0.3575761 + blue * 0.1804375) / 0.95047
  const y = red * 0.2126729 + green * 0.7151522 + blue * 0.072175
  const z = (red * 0.0193339 + green * 0.119192 + blue * 0.9503041) / 1.08883
  const pivot = (value: number) => (value > 216 / 24389 ? value ** (1 / 3) : ((24389 / 27) * value + 16) / 116)
  const fx = pivot(x)
  const fy = pivot(y)
  const fz = pivot(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export function deltaE2000(lab1: Lab, lab2: Lab): number {
  const [l1, a1, b1] = lab1
  const [l2, a2, b2] = lab2
  const avgL = (l1 + l2) / 2
  const c1 = Math.hypot(a1, b1)
  const c2 = Math.hypot(a2, b2)
  const avgC = (c1 + c2) / 2
  const c7 = avgC ** 7
  const g = c7 ? 0.5 * (1 - Math.sqrt(c7 / (c7 + POW25_7))) : 0.5
  const ap1 = (1 + g) * a1
  const ap2 = (1 + g) * a2
  const cp1 = Math.hypot(ap1, b1)
  const cp2 = Math.hypot(ap2, b2)
  const avgCp = (cp1 + cp2) / 2
  const hp1 = cp1 ? mod360(Math.atan2(b1, ap1) * RAD_TO_DEG) : 0.0
  const hp2 = cp2 ? mod360(Math.atan2(b2, ap2) * RAD_TO_DEG) : 0.0
  const deltaLp = l2 - l1
  const deltaCp = cp2 - cp1
  let deltaHp: number
  if (cp1 * cp2 === 0) deltaHp = 0.0
  else {
    deltaHp = hp2 - hp1
    if (deltaHp > 180) deltaHp -= 360
    else if (deltaHp < -180) deltaHp += 360
  }
  const deltaHpPrime = 2 * Math.sqrt(cp1 * cp2) * Math.sin((deltaHp / 2) * DEG_TO_RAD)
  let avgHp: number
  if (cp1 * cp2 === 0) avgHp = hp1 + hp2
  else if (Math.abs(hp1 - hp2) <= 180) avgHp = (hp1 + hp2) / 2
  else if (hp1 + hp2 < 360) avgHp = (hp1 + hp2 + 360) / 2
  else avgHp = (hp1 + hp2 - 360) / 2
  const t =
    1 -
    0.17 * Math.cos((avgHp - 30) * DEG_TO_RAD) +
    0.24 * Math.cos(2 * avgHp * DEG_TO_RAD) +
    0.32 * Math.cos((3 * avgHp + 6) * DEG_TO_RAD) -
    0.2 * Math.cos((4 * avgHp - 63) * DEG_TO_RAD)
  const deltaTheta = 30 * Math.exp(-(((avgHp - 275) / 25) ** 2))
  const avgCp7 = avgCp ** 7
  const rc = avgCp7 ? 2 * Math.sqrt(avgCp7 / (avgCp7 + POW25_7)) : 0.0
  const sl = 1 + (0.015 * (avgL - 50) ** 2) / Math.sqrt(20 + (avgL - 50) ** 2)
  const sc = 1 + 0.045 * avgCp
  const sh = 1 + 0.015 * avgCp * t
  const rt = -Math.sin(2 * deltaTheta * DEG_TO_RAD) * rc
  return Math.sqrt((deltaLp / sl) ** 2 + (deltaCp / sc) ** 2 + (deltaHpPrime / sh) ** 2 + rt * (deltaCp / sc) * (deltaHpPrime / sh))
}

export function rgbToHex(rgb: Rgb): string {
  return '#' + rgb.map((v) => v.toString(16).toUpperCase().padStart(2, '0')).join('')
}

export function hexToRgb(value: string): [number, number, number] {
  let text = value.trim().replace(/^#/, '')
  if (text.length === 3) text = [...text].map((c) => c + c).join('')
  if (!/^[0-9A-Fa-f]{6}$/.test(text)) throw new Error('無效色值：' + value)
  return [0, 2, 4].map((i) => parseInt(text.slice(i, i + 2), 16)) as [number, number, number]
}
