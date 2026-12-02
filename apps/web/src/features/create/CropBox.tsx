import { useEffect, useRef, useState } from 'react'
import { makeT, useLocale } from '../../i18n/index.ts'
import { cropFromPoints, cropFromPointsAspect, moveCrop, resizeCrop, resizeCropAspect, type Crop } from '../../engine/crop.ts'

interface Props {
  /** 預覽用的圖片網址（object URL） */
  src: string
  imgW: number
  imgH: number
  crop: Crop
  /** 鎖定寬高比（寬／高）；null＝自由。正方形＝1，固定板型＝W/H。 */
  aspect: number | null
  onChange: (c: Crop) => void
}

type Drag = { mode: 'new'; ax: number; ay: number } | { mode: 'move'; px: number; py: number; start: Crop } | { mode: 'resize'; px: number; py: number; start: Crop }

/**
 * 裁切：在預覽上拖出新框（整張圖時在任何位置拖都是畫新框）、拖框內移動、拖右下角改大小。
 * 鍵盤：方向鍵移動，Shift＋方向鍵改大小（每次 1%）。
 */
export function CropBox({ src, imgW, imgH, crop, aspect, onChange }: Props) {
  const newCrop = (ax: number, ay: number, bx: number, by: number) => (aspect ? cropFromPointsAspect(ax, ay, bx, by, aspect, imgW, imgH) : cropFromPoints(ax, ay, bx, by, false, imgW, imgH))
  const sizeCrop = (c: Crop, dw: number, dh: number) => (aspect ? resizeCropAspect(c, dw, dh, aspect, imgW, imgH) : resizeCrop(c, dw, dh, false, imgW, imgH))
  const t = makeT(useLocale())
  const wrap = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const update = () => setScale(el.clientWidth / imgW || 1)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [imgW])

  const toImg = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: Math.min(imgW, Math.max(0, ((e.clientX - r.left) / r.width) * imgW)), y: Math.min(imgH, Math.max(0, ((e.clientY - r.top) / r.height) * imgH)) }
  }

  const onDown = (e: React.PointerEvent) => {
    const p = toImg(e)
    const target = e.target as HTMLElement
    if (target.dataset.handle === 'se') drag.current = { mode: 'resize', px: p.x, py: p.y, start: crop }
    else if (target.dataset.handle === 'box' && !(crop.width === imgW && crop.height === imgH)) drag.current = { mode: 'move', px: p.x, py: p.y, start: crop }
    else drag.current = { mode: 'new', ax: p.x, ay: p.y }
    wrap.current?.setPointerCapture?.(e.pointerId)
    e.preventDefault()
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = toImg(e)
    if (d.mode === 'new') {
      if (Math.abs(p.x - d.ax) < 2 && Math.abs(p.y - d.ay) < 2) return
      onChange(newCrop(d.ax, d.ay, p.x, p.y))
    } else if (d.mode === 'move') onChange(moveCrop(d.start, p.x - d.px, p.y - d.py, imgW, imgH))
    else onChange(sizeCrop(d.start, p.x - d.px, p.y - d.py))
  }
  const onUp = () => {
    drag.current = null
  }

  const onKey = (e: React.KeyboardEvent) => {
    const step = Math.max(1, Math.round(Math.max(imgW, imgH) / 100))
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const v = d[e.key]
    if (!v) return
    e.preventDefault()
    onChange(e.shiftKey ? sizeCrop(crop, v[0], v[1]) : moveCrop(crop, v[0], v[1], imgW, imgH))
  }

  const s = scale
  return (
    <div
      ref={wrap}
      className="crop"
      style={{ aspectRatio: `${imgW} / ${imgH}`, width: `min(100%, calc(60vh * ${(imgW / imgH).toFixed(4)}))` }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      data-testid="crop-area"
    >
      {/* src 只會是 URL.createObjectURL 產生的 blob: 位址；含 HTML 特殊字元的值一律不載入（縱深防禦，也讓 CodeQL 看得出這裡已把關） */}
      <img src={/["&<>]/.test(src) ? '' : src} alt="" draggable={false} className="crop-img" />
      <div
        className="crop-box"
        data-handle="box"
        role="slider"
        tabIndex={0}
        aria-label={t('create.cropAria')}
        aria-valuetext={t('create.cropValue', { x: crop.x, y: crop.y, w: crop.width, h: crop.height })}
        onKeyDown={onKey}
        style={{ left: crop.x * s, top: crop.y * s, width: crop.width * s, height: crop.height * s }}
      >
        <span className="crop-handle" data-handle="se" aria-hidden="true" />
      </div>
    </div>
  )
}
