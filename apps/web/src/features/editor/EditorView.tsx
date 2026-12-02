import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PatternCanvas, type CellPointerEvent, type ViewApi, type ViewInfo } from '../../editor/PatternCanvas.tsx'
import type { HistoryState, PatternEditor, Tool } from '../../editor/editor.ts'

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

const TOOLS: Array<{ id: Tool; label: string; key: string }> = [
  { id: 'brush', label: '画笔', key: 'B' },
  { id: 'eraser', label: '橡皮', key: 'E' },
  { id: 'eyedropper', label: '吸管', key: 'I' },
]

export function EditorView({ editor, palette, brandLabel, actions, onRevision }: Props) {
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
      el.textContent = `第 ${Math.floor(index / editor.width) + 1} 行第 ${(index % editor.width) + 1} 列：${code ? `${code} ${hex ?? ''}` : '空'}`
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
          setMessage(`已取色 ${picked}，切回画笔`)
        } else setMessage('这一格是空的')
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

  const cursorLabel = cursor >= 0 ? `第 ${Math.floor(cursor / editor.width) + 1} 行第 ${(cursor % editor.width) + 1} 列：${editor.pick(cursor) ?? '空'}` : ''
  const total = counts.reduce((s, c) => s + c.count, 0)

  return (
    <div className="editor">
      <div className="toolbar" role="toolbar" aria-label="编辑工具">
        <div className="seg" role="radiogroup" aria-label="工具">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} className="seg-btn" onClick={() => setTool(t.id)} title={`${t.label}（${t.key}）`}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="field-inline">
          <span>颜色</span>
          <span className="swatch" style={{ background: byCode.get(color)?.hex ?? 'transparent' }} aria-hidden="true" />
          <select value={color} onChange={(e) => { setColor(e.target.value); setTool('brush') }} aria-label="画笔颜色">
            {palette.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name && p.name !== p.code ? `${p.code} ${p.name}` : p.code}
              </option>
            ))}
          </select>
        </label>
        <div className="seg">
          <button type="button" className="btn" disabled={!history.canUndo} onClick={() => editor.undo()} title="撤销（Ctrl+Z）">
            撤销
          </button>
          <button type="button" className="btn" disabled={!history.canRedo} onClick={() => editor.redo()} title="重做（Ctrl+Shift+Z）">
            重做
          </button>
        </div>
        <div className="seg" role="group" aria-label="视图">
          <button type="button" className="btn" onClick={() => viewApi.current?.zoomOut()} aria-label="缩小" title="缩小（Ctrl＋滚轮）">
            −
          </button>
          <button type="button" className="btn" onClick={() => viewApi.current?.zoomIn()} aria-label="放大" title="放大（Ctrl＋滚轮）">
            ＋
          </button>
          <button type="button" className="btn" disabled={view.fit} onClick={() => viewApi.current?.fit()} title="适合窗口">
            适合
          </button>
          <button type="button" className="btn" onClick={() => viewApi.current?.actual()} title="每颗约 24 像素">
            看清每颗
          </button>
          <button type="button" className="btn" aria-pressed={panMode} onClick={() => setPanMode((v) => !v)} title="抓手：左键拖动平移（也可按住空格、鼠标中键或右键拖动；触屏用双指）">
            抓手
          </button>
        </div>
        {actions ? <div className="toolbar-actions">{actions}</div> : null}
      </div>

      <div className="editor-body">
        <div ref={scrollRef} className="pattern-scroll" tabIndex={0} onKeyDown={onCanvasKey} aria-label="图纸画布：方向键移动，回车使用当前工具" aria-describedby="canvas-cursor">
          <PatternCanvas source={editor} label={`图纸 ${editor.width}×${editor.height} 格，${brandLabel}`} onCell={onCell} cursor={cursor} panMode={panMode} apiRef={viewApi} onView={setView} onHover={onHover} />
        </div>
        <aside className="materials" aria-labelledby="materials-title">
          <h3 id="materials-title">材料表</h3>
          <p className="caption">
            {brandLabel} · {editor.width}×{editor.height} 格 · 共 <span className="num">{total}</span> 颗，<span className="num">{counts.length}</span> 色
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
        {view.cell > 0 ? <span className="num view-zoom" data-testid="view-zoom"> 每颗 {view.cell >= 10 ? Math.round(view.cell) : view.cell.toFixed(1)} px{view.overview ? '（缩略显示，放大后看到每一颗）' : ''}</span> : null}
      </p>
      <p id="canvas-cursor" className="caption" role="status" aria-live="polite">
        {message || cursorLabel || (history.undoLabel ? `上一步：${history.undoLabel}` : '在图纸上按下并拖动来画；Ctrl+Z 撤销。')}
      </p>
    </div>
  )
}
