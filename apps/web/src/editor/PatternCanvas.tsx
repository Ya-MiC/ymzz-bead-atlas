import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { cellAtView, cellRectView, clampCamera, ensureVisible, fitCamera, HOVER_FX_MIN, initialCell, LOD_BEAD_MIN, panBy, viewportFor, zoomAt, type Camera, type Viewport } from './camera.ts'
import { drawBase, drawOverlay, fxBounds, Overview, SpriteCache, unionRect, type Rect, type ViewTheme } from './beadView.ts'
import { HoverField } from './hover.ts'
import type { CellSource } from './source.ts'

export interface CellPointerEvent {
  index: number
  phase: 'down' | 'move' | 'up' | 'cancel'
}

export interface ViewInfo {
  /** 每顆豆子的 CSS 像素邊長 */
  cell: number
  /** 是否在縮圖模式（太小，不逐顆畫豆） */
  overview: boolean
  /** 是否已經是「適合視窗」 */
  fit: boolean
}

export interface ViewApi {
  zoomIn(): void
  zoomOut(): void
  fit(): void
  /** 每顆 24 px（約 1:1 看清楚每顆豆） */
  actual(): void
}

interface Props {
  source: CellSource
  label: string
  /** 點擊／拖動格子；不經 React state，直接呼叫 */
  onCell?: (e: CellPointerEvent) => void
  /** 鍵盤游標所在格，可為 -1 */
  cursor?: number
  /** 抓手模式：左鍵拖動是平移而不是畫 */
  panMode?: boolean
  apiRef?: Ref<ViewApi>
  onView?: (v: ViewInfo) => void
  /** 滑鼠所在格改變時呼叫（不經 React state，給唯讀提示用） */
  onHover?: (index: number) => void
  maxHeight?: number
}

function readTheme(el: Element): ViewTheme {
  const css = getComputedStyle(el)
  const v = (name: string, fallback = 'transparent') => css.getPropertyValue(name).trim() || fallback
  return { emptyA: v('--by-grid-empty-a'), emptyB: v('--by-grid-empty-b'), highlight: v('--by-bead-highlight'), hover: v('--by-focus'), rim: 'rgba(255,255,255,0.92)' }
}

const defaultMaxHeight = () => {
  if (typeof window === 'undefined') return 600
  return Math.max(240, Math.min(720, Math.round(window.innerHeight * (window.innerWidth <= 640 ? 0.6 : 0.72)) - 24))
}

export function PatternCanvas({ source, label, onCell, cursor = -1, panMode = false, apiRef, onView, onHover, maxHeight }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const stackRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const onCellRef = useRef(onCell)
  onCellRef.current = onCell
  const onViewRef = useRef(onView)
  onViewRef.current = onView
  const onHoverRef = useRef(onHover)
  onHoverRef.current = onHover
  const panModeRef = useRef(panMode)
  panModeRef.current = panMode
  const ctl = useRef<{ setCursor(i: number): void; api: ViewApi } | null>(null)

  useImperativeHandle(apiRef, () => ({ zoomIn: () => ctl.current?.api.zoomIn(), zoomOut: () => ctl.current?.api.zoomOut(), fit: () => ctl.current?.api.fit(), actual: () => ctl.current?.api.actual() }), [])

  useEffect(() => {
    const host = hostRef.current
    const stack = stackRef.current
    const base = baseRef.current
    const overlay = overlayRef.current
    if (!host || !stack || !base || !overlay) return
    const grid = { width: source.width, height: source.height }
    const bctx = base.getContext('2d')
    const octx = overlay.getContext('2d')
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1))
    const theme = readTheme(base)
    const reducedQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const reduced = () => Boolean(reducedQuery?.matches)

    const emptyPx = 0xffe6e6e6
    const overview = new Overview(grid.width, grid.height, emptyPx)
    let overviewReady = false
    const sprites = new SpriteCache()
    const field = new HoverField(grid.width, grid.height)

    let maxW = host.clientWidth || 800
    const maxH = () => maxHeight ?? defaultMaxHeight()
    let cell0 = initialCell(maxW, maxH(), grid)
    let vp: Viewport = viewportFor(cell0, maxW, maxH(), grid)
    let cam: Camera = fitCamera(vp, grid)
    let atFit = true

    let baseDirty = true
    let layoutDirty = true
    let overlayFull = true
    let raf = 0
    let last = 0
    let prevBox: Rect | null = null
    let hadFx = false
    let mouseIdx = -1
    let cursorIdx = cursor
    let lens: Rect | null = null
    let viewPosted = ''

    // 效能統計：每幀懸停層與底圖的 CPU 時間
    let frames = 0
    let msSum = 0
    let msMax = 0
    let baseMs = 0
    let baseMode = 'none'
    let lifted = 0
    const publish = () => {
      overlay.dataset.hoverFrames = String(frames)
      overlay.dataset.hoverMsAvg = frames ? (msSum / frames).toFixed(3) : '0'
      overlay.dataset.hoverMsMax = msMax.toFixed(3)
      overlay.dataset.baseMs = baseMs.toFixed(2)
      overlay.dataset.lod = baseMode
      overlay.dataset.cell = cam.cell.toFixed(3)
      overlay.dataset.fx = String(field.size)
      overlay.dataset.lifted = String(lifted)
      overlay.dataset.hoverIndex = String(field.target)
    }

    const postView = () => {
      const info: ViewInfo = { cell: cam.cell, overview: cam.cell < LOD_BEAD_MIN, fit: atFit }
      const key = `${info.cell.toFixed(3)}|${info.overview}|${info.fit}`
      if (key === viewPosted) return
      viewPosted = key
      onViewRef.current?.(info)
    }

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(frame)
    }
    const setCam = (next: Camera, fitFlag = false) => {
      cam = next
      atFit = fitFlag
      baseDirty = true
      schedule()
    }

    const effectiveTarget = () => (mouseIdx >= 0 ? mouseIdx : cursorIdx)
    const applyTarget = () => {
      const t = effectiveTarget()
      if (cam.cell < HOVER_FX_MIN) {
        field.setCenter(-1)
        return
      }
      if (field.setCenter(t)) schedule()
      overlay.style.opacity = t >= 0 ? '1' : '0'
    }

    const frame = (now: number) => {
      raf = 0
      const dt = last ? Math.min(100, now - last) : 16.7
      last = now
      if (layoutDirty) {
        layoutDirty = false
        const w = Math.round(vp.w * dpr)
        const h = Math.round(vp.h * dpr)
        for (const c of [base, overlay]) {
          c.width = w
          c.height = h
          c.style.width = `${vp.w}px`
          c.style.height = `${vp.h}px`
        }
        stack.style.width = `${vp.w}px`
        stack.style.height = `${vp.h}px`
        baseDirty = true
      }
      if (baseDirty) {
        baseDirty = false
        const t0 = performance.now()
        if (cam.cell < LOD_BEAD_MIN && !overviewReady) {
          overview.rebuild(source.getCells(), (c) => source.hex(c))
          overviewReady = true
        }
        if (bctx) {
          const st = drawBase({ ctx: bctx, cam, vp, grid, cells: source.getCells(), hex: (c) => source.hex(c), theme, dpr, overview, sprites })
          baseMode = st.mode
        }
        baseMs = performance.now() - t0
        overlayFull = true
        prevBox = null
        lens = null
        applyTarget()
        postView()
      }
      const t1 = performance.now()
      const moving = field.step(dt, reduced())
      if (octx) {
        const fx = field.entries()
        if (fx.length) {
          const box = fxBounds(fx, cam, grid, vp)
          const dirty = overlayFull ? null : unionRect(prevBox, box)
          lifted = drawOverlay({ ctx: octx, cam, vp, grid, cells: source.getCells(), hex: (c) => source.hex(c), theme, dpr, fx, dirty, reduced: reduced() })
          prevBox = box
          hadFx = true
          overlayFull = false
        } else if (hadFx) {
          octx.setTransform(dpr, 0, 0, dpr, 0, 0)
          octx.clearRect(0, 0, vp.w, vp.h)
          hadFx = false
          prevBox = null
          overlayFull = true
        }
        // 縮圖模式下的最小放大框：格子太小時 9×9 看不出來，畫一個至少 14 px 的框指出位置
        const t = effectiveTarget()
        if (cam.cell < HOVER_FX_MIN) {
          octx.setTransform(dpr, 0, 0, dpr, 0, 0)
          if (lens) octx.clearRect(lens.x - 2, lens.y - 2, lens.w + 4, lens.h + 4)
          lens = null
          if (t >= 0) {
            const r = cellRectView(t, cam, grid)
            const s = 14
            lens = { x: Math.round(r.x + r.w / 2 - s / 2), y: Math.round(r.y + r.h / 2 - s / 2), w: s, h: s }
            octx.strokeStyle = theme.hover
            octx.lineWidth = 2
            octx.strokeRect(lens.x, lens.y, lens.w, lens.h)
          }
          overlay.style.opacity = '1'
        }
      }
      if (field.idle && field.target < 0) overlay.style.opacity = lens ? '1' : '0'
      const ms = performance.now() - t1
      frames++
      msSum += ms
      msMax = Math.max(msMax, ms)
      publish()
      if (moving || baseDirty) schedule()
    }

    // ---- 版面 ----
    const relayout = () => {
      const w = host.clientWidth || maxW
      if (Math.abs(w - maxW) < 1 && !layoutDirty) return
      maxW = w
      cell0 = initialCell(maxW, maxH(), grid)
      const nvp = viewportFor(atFit ? cell0 : Math.max(cam.cell, cell0), maxW, maxH(), grid)
      vp = nvp
      layoutDirty = true
      setCam(atFit ? fitCamera(vp, grid) : clampCamera(cam, vp, grid), atFit)
    }
    relayout()
    let ro: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(relayout)
      ro.observe(host)
    }

    // ---- 資料變動 ----
    const unsubscribe = source.subscribe((dirty) => {
      if (overviewReady) overview.update(dirty, source.getCells(), (c) => source.hex(c))
      baseDirty = true
      schedule()
    })

    // ---- 指標 ----
    const pointers = new Map<number, { x: number; y: number }>()
    let painting = false
    let panning: { x: number; y: number } | null = null
    let spaceDown = false
    let pinch: { dist: number; cx: number; cy: number } | null = null
    const local = (e: { clientX: number; clientY: number }) => {
      const r = overlay.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const indexOf = (e: PointerEvent) => {
      const p = local(e)
      return cellAtView(p.x, p.y, cam, grid)
    }
    const setMouse = (i: number) => {
      if (i === mouseIdx) return
      mouseIdx = i
      onHoverRef.current?.(i)
      applyTarget()
      if (cam.cell < HOVER_FX_MIN) schedule()
    }
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, local(e))
      overlay.setPointerCapture?.(e.pointerId)
      if (pointers.size === 2) {
        // 兩指：平移＋縮放，取消正在畫的筆劃
        if (painting) {
          painting = false
          onCellRef.current?.({ index: -1, phase: 'cancel' })
        }
        const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }]
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }
        return
      }
      if (e.button === 1 || e.button === 2 || panModeRef.current || spaceDown) {
        panning = local(e)
        overlay.style.cursor = 'grabbing'
        e.preventDefault()
        return
      }
      const i = indexOf(e)
      if (i < 0) return
      painting = true
      onCellRef.current?.({ index: i, phase: 'down' })
    }
    const onMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, local(e))
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        const cx = (a.x + b.x) / 2
        const cy = (a.y + b.y) / 2
        let next = panBy(cam, cx - pinch.cx, cy - pinch.cy, vp, grid)
        if (pinch.dist > 0 && dist > 0) next = zoomAt(next, dist / pinch.dist, cx, cy, vp, grid)
        pinch = { dist, cx, cy }
        setCam(next)
        return
      }
      if (panning) {
        const p = local(e)
        setCam(panBy(cam, p.x - panning.x, p.y - panning.y, vp, grid))
        panning = p
        return
      }
      const i = indexOf(e)
      if (e.pointerType !== 'touch') setMouse(i)
      if (painting && i >= 0) onCellRef.current?.({ index: i, phase: 'move' })
    }
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      if (pointers.size < 2) pinch = null
      if (panning) {
        panning = null
        overlay.style.cursor = ''
        return
      }
      if (!painting) return
      painting = false
      onCellRef.current?.({ index: indexOf(e), phase: e.type === 'pointercancel' ? 'cancel' : 'up' })
    }
    const onLeave = () => setMouse(-1)
    const onWheel = (e: WheelEvent) => {
      const big = grid.width * grid.height > 10_000
      if (!(e.ctrlKey || e.metaKey || big)) return
      e.preventDefault()
      const p = local(e)
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015))
      setCam(zoomAt(cam, factor, p.x, p.y, vp, grid))
    }
    const onContext = (e: Event) => e.preventDefault()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement === overlay.closest('.pattern-scroll')) spaceDown = true
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDown = false
    }
    overlay.addEventListener('pointerdown', onDown)
    overlay.addEventListener('pointermove', onMove)
    overlay.addEventListener('pointerup', onUp)
    overlay.addEventListener('pointercancel', onUp)
    overlay.addEventListener('pointerleave', onLeave)
    overlay.addEventListener('wheel', onWheel, { passive: false })
    overlay.addEventListener('contextmenu', onContext)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)

    // ---- 對外控制 ----
    const center = () => ({ x: vp.w / 2, y: vp.h / 2 })
    ctl.current = {
      setCursor(i: number) {
        cursorIdx = i
        if (i >= 0) {
          const next = ensureVisible(cam, i, vp, grid)
          if (next.ox !== cam.ox || next.oy !== cam.oy) setCam(next)
        }
        applyTarget()
        schedule()
      },
      api: {
        zoomIn: () => setCam(zoomAt(cam, 1.5, center().x, center().y, vp, grid)),
        zoomOut: () => setCam(zoomAt(cam, 1 / 1.5, center().x, center().y, vp, grid)),
        fit: () => setCam(fitCamera(vp, grid), true),
        actual: () => setCam(zoomAt(cam, 24 / cam.cell, center().x, center().y, vp, grid)),
      },
    }
    ctl.current.setCursor(cursorIdx)
    schedule()

    return () => {
      ctl.current = null
      unsubscribe()
      ro?.disconnect()
      if (raf) cancelAnimationFrame(raf)
      overlay.removeEventListener('pointerdown', onDown)
      overlay.removeEventListener('pointermove', onMove)
      overlay.removeEventListener('pointerup', onUp)
      overlay.removeEventListener('pointercancel', onUp)
      overlay.removeEventListener('pointerleave', onLeave)
      overlay.removeEventListener('wheel', onWheel)
      overlay.removeEventListener('contextmenu', onContext)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
    // maxHeight 與 source 改變才重建；其餘都是 ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, maxHeight])

  useEffect(() => {
    ctl.current?.setCursor(cursor)
  }, [cursor])

  return (
    <div ref={hostRef} className="pattern-host">
      <div ref={stackRef} className="pattern-stack">
        <canvas ref={baseRef} className="pattern-layer" aria-hidden="true" data-testid="pattern-base" />
        <canvas ref={overlayRef} className={onCell ? 'pattern-layer pattern-overlay is-editable' : 'pattern-layer pattern-overlay is-viewonly'} role="img" aria-label={label} data-testid="pattern-overlay" />
      </div>
    </div>
  )
}
