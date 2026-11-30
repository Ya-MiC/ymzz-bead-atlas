import { useEffect, useRef } from 'react'
import { cellAt, type GridView } from './geometry.ts'
import { drawAll, drawDirty, drawHover, type Theme } from './render.ts'
import type { CellSource } from './source.ts'

export interface CellPointerEvent {
  index: number
  phase: 'down' | 'move' | 'up' | 'cancel'
}

interface Props {
  source: CellSource
  cell: number
  label: string
  /** 點擊／拖動格子；不經 React state，直接呼叫 */
  onCell?: (e: CellPointerEvent) => void
  /** 鍵盤游標所在格，可為 -1 */
  cursor?: number
}

function readTheme(el: Element): Theme {
  const css = getComputedStyle(el)
  const v = (name: string) => css.getPropertyValue(name).trim() || 'transparent'
  return { emptyA: v('--by-grid-empty-a'), emptyB: v('--by-grid-empty-b'), highlight: v('--by-bead-highlight'), hover: v('--by-focus') }
}

function setup(canvas: HTMLCanvasElement, view: GridView) {
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
  canvas.width = Math.round(view.width * view.cell * dpr)
  canvas.height = Math.round(view.height * view.cell * dpr)
  canvas.style.width = `${view.width * view.cell}px`
  canvas.style.height = `${view.height * view.cell}px`
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

/**
 * 兩層 Canvas：底層畫豆、上層畫懸停框。整張圖紙只有兩個 DOM 節點。
 * 變動只重畫髒格；PointerMove 不觸發 React 更新，用 ref＋requestAnimationFrame。
 */
export function PatternCanvas({ source, cell, label, onCell, cursor = -1 }: Props) {
  const baseRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const onCellRef = useRef(onCell)
  onCellRef.current = onCell

  useEffect(() => {
    const base = baseRef.current
    const overlay = overlayRef.current
    if (!base || !overlay) return
    const view: GridView = { width: source.width, height: source.height, cell }
    const ctx = setup(base, view)
    const octx = setup(overlay, view)
    const theme = readTheme(base)
    if (ctx) drawAll(ctx, source.getCells(), (c) => source.hex(c), view, theme)

    let pending = new Set<number>()
    let raf = 0
    const flush = () => {
      raf = 0
      const dirty = pending
      pending = new Set()
      if (ctx) drawDirty(ctx, dirty, source.getCells(), (c) => source.hex(c), view, theme)
      base.dataset.lastDirty = String(dirty.size)
    }
    const unsubscribe = source.subscribe((dirty) => {
      for (const i of dirty) pending.add(i)
      if (!raf) raf = requestAnimationFrame(flush)
    })

    let hover = -1
    let wantHover = -1
    let hoverRaf = 0
    let down = false
    const indexOf = (e: PointerEvent) => {
      const rect = overlay.getBoundingClientRect()
      return cellAt(e.clientX - rect.left, e.clientY - rect.top, view)
    }
    const paintHover = () => {
      hoverRaf = 0
      if (octx) hover = drawHover(octx, hover, wantHover, view, theme)
    }
    const onDown = (e: PointerEvent) => {
      const i = indexOf(e)
      if (i < 0) return
      down = true
      overlay.setPointerCapture?.(e.pointerId)
      onCellRef.current?.({ index: i, phase: 'down' })
    }
    const onMove = (e: PointerEvent) => {
      const i = indexOf(e)
      if (e.pointerType === 'mouse') {
        wantHover = i
        if (!hoverRaf) hoverRaf = requestAnimationFrame(paintHover)
      }
      if (down && i >= 0) onCellRef.current?.({ index: i, phase: 'move' })
    }
    const onUp = (e: PointerEvent) => {
      if (!down) return
      down = false
      onCellRef.current?.({ index: indexOf(e), phase: e.type === 'pointercancel' ? 'cancel' : 'up' })
    }
    const onLeave = () => {
      wantHover = -1
      if (!hoverRaf) hoverRaf = requestAnimationFrame(paintHover)
    }
    overlay.addEventListener('pointerdown', onDown)
    overlay.addEventListener('pointermove', onMove)
    overlay.addEventListener('pointerup', onUp)
    overlay.addEventListener('pointercancel', onUp)
    overlay.addEventListener('pointerleave', onLeave)
    return () => {
      unsubscribe()
      cancelAnimationFrame(raf)
      cancelAnimationFrame(hoverRaf)
      overlay.removeEventListener('pointerdown', onDown)
      overlay.removeEventListener('pointermove', onMove)
      overlay.removeEventListener('pointerup', onUp)
      overlay.removeEventListener('pointercancel', onUp)
      overlay.removeEventListener('pointerleave', onLeave)
    }
  }, [source, cell])

  // 鍵盤游標畫在上層
  useEffect(() => {
    const overlay = overlayRef.current
    const octx = overlay?.getContext('2d')
    if (!overlay || !octx) return
    const view: GridView = { width: source.width, height: source.height, cell }
    const theme = readTheme(overlay)
    const shown = drawHover(octx, -1, cursor, view, theme)
    return () => {
      drawHover(octx, shown, -1, view, theme)
    }
  }, [cursor, source, cell])

  return (
    <div className="pattern-stack" style={{ width: source.width * cell, height: source.height * cell }}>
      <canvas ref={baseRef} className="pattern-layer" aria-hidden="true" data-testid="pattern-base" />
      <canvas ref={overlayRef} className={onCell ? 'pattern-layer pattern-overlay is-editable' : 'pattern-layer pattern-overlay'} role="img" aria-label={label} data-testid="pattern-overlay" />
    </div>
  )
}
