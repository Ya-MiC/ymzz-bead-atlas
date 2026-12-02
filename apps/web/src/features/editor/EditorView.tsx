import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PatternCanvas, type CellPointerEvent, type ViewApi, type ViewInfo } from '../../editor/PatternCanvas.tsx'
import type { HistoryState, PatternEditor, Tool } from '../../editor/editor.ts'
import { makeT, useLocale } from '../../i18n/index.ts'
import type { MessageKey } from '../../i18n/messages.ts'

export interface PaletteEntry {
  code: string
  name: string
  hex: string
}

interface Props {
  editor: PatternEditor
  palette: PaletteEntry[]
  brandLabel: string
  /** 儲存、匯出等按鈕（BY-010／BY-011 提供） */
  actions?: ReactNode
  onRevision?: (revision: number) => void
}

const TOOLS: Array<{ id: Tool; label: MessageKey; key: string }> = [
  { id: 'brush', label: 'ed.brush', key: 'B' },
  { id: 'eraser', label: 'ed.eraser', key: 'E' },
  { id: 'eyedropper', label: 'ed.picker', key: 'I' },
]

export function EditorView({ editor, palette, brandLabel, actions, onRevision }: Props) {
  const t = makeT(useLocale())
  const tRef = useRef(t)
  tRef.current = t
  const [tool, setTool] = useState<Tool>('brush')
  const [color, setColor] = useState<string>(() => editor.counts()[0]?.code ?? palette[0]?.code ?? '')
  const [history, setHistory] = useState<HistoryState>(() => editor.history())
  const [counts, setCounts] = useState(() => editor.counts())
  const [cursor, setCursor] = useState(-1)
  const [message, setMessage] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const viewApi = useRef<ViewApi>(null)
  const readoutRef = useRef<HTMLSpanElement>(null)
  const [view, setView] = useState<ViewInfo>({ cell: 0, overview: false, fit: true })
  const [panMode, setPanMode] = useState(false)
  const toolRef = useRef(tool)
  const colorRef = useRef(color)
  toolRef.current = tool
  colorRef.current = color

  const byCode = useMemo(() => new Map(palette.map((p) => [p.code, p])), [palette])

  useEffect(
    () =>
      editor.onHistory((h) => {
        setHistory(h)
        setMessage('')
        setCounts(editor.counts())
        onRevision?.(h.revision)
      }),
    [editor, onRevision],
  )

  // 滑鼠所在格的唯讀提示：直接寫 DOM，不經 React state（懸停每移動一格就會變）
  const onHover = useCallback(
    (index: number) => {
      const el = readoutRef.current
      if (!el) return
      if (index < 0) {
        el.textContent = ''
        return
      }
      const code = editor.pick(index)
      const hex = code ? byCode.get(code)?.hex : null
      el.textContent = tRef.current('ed.cell', { r: Math.floor(index / editor.width) + 1, c: (index % editor.width) + 1, v: code ? `${code} ${hex ?? ''}` : tRef.current('ed.empty') })
    },
    [editor, byCode],
  )

  const applyAt = useCallback(
    (index: number, phase: CellPointerEvent['phase']) => {
      const t = toolRef.current
      if (t === 'eyedropper') {
        if (phase !== 'down') return
        const picked = editor.pick(index)
        if (picked) {
          setColor(picked)
          setTool('brush')
          setMessage(tRef.current('ed.picked', { code: picked }))
        } else setMessage(tRef.current('ed.pickedEmpty'))
        return
      }
      if (phase === 'down') {
        editor.begin(t, t === 'eraser' ? null : colorRef.current)
        editor.paint(index)
      } else if (phase === 'move') editor.paint(index)
      else if (phase === 'up') editor.end()
      else editor.cancel()
    },
    [editor],
  )

  const onCell = useCallback((e: CellPointerEvent) => applyAt(e.index, e.phase), [applyAt])

  // 全域快捷鍵：Ctrl/⌘+Z 撤銷，Ctrl/⌘+Shift+Z 或 Ctrl+Y 重做，B/E/I 切工具
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) editor.redo()
        else editor.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        editor.redo()
      } else if (!mod && !e.altKey) {
        const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase())
        if (t) setTool(t.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor])

  // 畫布鍵盤操作：方向鍵移動游標，Enter／空白鍵套用目前工具
  const onCanvasKey = (e: React.KeyboardEvent) => {
    const w = editor.width
    const total = editor.width * editor.height
    const at = cursor < 0 ? 0 : cursor
    const move: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -w, ArrowDown: w }
    if (e.key in move) {
      e.preventDefault()
      const step = move[e.key]!
      let next = at + step
      if ((step === -1 && at % w === 0) || (step === 1 && at % w === w - 1)) next = at
      if (next >= 0 && next < total) setCursor(next)
      else setCursor(at)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (cursor < 0) return setCursor(0)
      applyAt(cursor, 'down')
      if (toolRef.current !== 'eyedropper') applyAt(cursor, 'up')
    } else if (e.key === 'Escape') setCursor(-1)
  }

  const cursorLabel = cursor >= 0 ? t('ed.cell', { r: Math.floor(cursor / editor.width) + 1, c: (cursor % editor.width) + 1, v: editor.pick(cursor) ?? t('ed.empty') }) : ''
  const total = counts.reduce((s, c) => s + c.count, 0)

  return (
    <div className="editor">
      <div className="toolbar" role="toolbar" aria-label={t('ed.toolbar')}>
        <div className="seg" role="radiogroup" aria-label={t('ed.tools')}>
          {TOOLS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={tool === x.id} className="seg-btn" onClick={() => setTool(x.id)} title={t('ed.toolTitle', { label: t(x.label), key: x.key })}>
              {t(x.label)}
            </button>
          ))}
        </div>
        <label className="field-inline">
          <span>{t('ed.color')}</span>
          <span className="swatch" style={{ background: byCode.get(color)?.hex ?? 'transparent' }} aria-hidden="true" />
          <select value={color} onChange={(e) => { setColor(e.target.value); setTool('brush') }} aria-label={t('ed.brushColor')}>
            {palette.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name && p.name !== p.code ? `${p.code} ${p.name}` : p.code}
              </option>
            ))}
          </select>
        </label>
        <div className="seg">
          <button type="button" className="btn" disabled={!history.canUndo} onClick={() => editor.undo()} title={t('ed.undoTitle')}>
            {t('ed.undo')}
          </button>
          <button type="button" className="btn" disabled={!history.canRedo} onClick={() => editor.redo()} title={t('ed.redoTitle')}>
            {t('ed.redo')}
          </button>
        </div>
        <div className="seg" role="group" aria-label={t('ed.view')}>
          <button type="button" className="btn" onClick={() => viewApi.current?.zoomOut()} aria-label={t('ed.zoomOut')} title={t('ed.zoomOut') + t('ed.zoomTitle')}>
            −
          </button>
          <button type="button" className="btn" onClick={() => viewApi.current?.zoomIn()} aria-label={t('ed.zoomIn')} title={t('ed.zoomIn') + t('ed.zoomTitle')}>
            ＋
          </button>
          <button type="button" className="btn" disabled={view.fit} onClick={() => viewApi.current?.fit()} title={t('ed.fitTitle')}>
            {t('ed.fit')}
          </button>
          <button type="button" className="btn" onClick={() => viewApi.current?.actual()} title={t('ed.actualTitle')}>
            {t('ed.actual')}
          </button>
          <button type="button" className="btn" aria-pressed={panMode} onClick={() => setPanMode((v) => !v)} title={t('ed.panTitle')}>
            {t('ed.pan')}
          </button>
        </div>
        {actions ? <div className="toolbar-actions">{actions}</div> : null}
      </div>

      <div className="editor-body">
        <div ref={scrollRef} className="pattern-scroll" tabIndex={0} onKeyDown={onCanvasKey} aria-label={t('ed.canvas')} aria-describedby="canvas-cursor">
          <PatternCanvas source={editor} label={t('ed.canvasLabel', { w: editor.width, h: editor.height, brand: brandLabel })} onCell={onCell} cursor={cursor} panMode={panMode} apiRef={viewApi} onView={setView} onHover={onHover} />
        </div>
        <aside className="materials" aria-labelledby="materials-title">
          <h3 id="materials-title">{t('ed.materials')}</h3>
          <p className="caption">
            {t('ed.materialsMeta', { brand: brandLabel, w: editor.width, h: editor.height, total, colors: counts.length })}
          </p>
          <ul className="materials-list">
            {counts.map((c) => (
              <li key={c.code}>
                <button type="button" className="material-row" aria-pressed={color === c.code} onClick={() => { setColor(c.code); setTool('brush') }}>
                  <span className="swatch" style={{ background: byCode.get(c.code)?.hex }} aria-hidden="true" />
                  <span className="mat-code">{c.code}</span>
                  <span className="name">{byCode.get(c.code)?.name !== c.code ? byCode.get(c.code)?.name : ''}</span>
                  <span className="num">{c.count}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
      <p className="caption hover-readout" aria-hidden="true" data-testid="hover-readout">
        <span ref={readoutRef} />
        {view.cell > 0 ? <span className="num view-zoom" data-testid="view-zoom"> {t('ed.zoom', { px: view.cell >= 10 ? Math.round(view.cell) : view.cell.toFixed(1) })}{view.overview ? t('ed.overview') : ''}</span> : null}
      </p>
      <p id="canvas-cursor" className="caption" role="status" aria-live="polite">
        {message || cursorLabel || (history.undoLabel ? t('ed.last', { label: history.undoLabel }) : t('ed.hint'))}
      </p>
    </div>
  )
}
