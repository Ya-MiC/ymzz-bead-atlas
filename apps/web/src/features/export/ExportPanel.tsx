import { useEffect, useId, useRef, useState } from 'react'
import { makeT, useLocale } from '../../i18n/index.ts'
import type { MessageKey } from '../../i18n/messages.ts'
import { BOARD_SIZES, MAX_PRINT_PAGES, defaultBoard } from '../print/sheets.ts'
import { printPageCount } from '../print/render.ts'

export type ExportFormat = 'pdf' | 'list' | 'png' | 'csv' | 'json' | 'byproj'

/** 迷你豆板（2.6 mm）的釘數；選這些底板時成品尺寸按 2.6 mm 算 */
export const MINI_BOARDS: readonly number[] = [50, 52, 57, 78, 104]

export interface ExportRequest {
  format: ExportFormat
  /** 只對 .byproj 有效；預設不含原圖（隱私） */
  includeSource: boolean
  /** 只對 PDF 有效：每塊底板的釘數 */
  board?: number
}

interface Props {
  hasSource: boolean
  /** 圖紙大小與豆徑（算預設底板、頁數） */
  width: number
  height: number
  beadMm: number
  /** 打開時預選的格式（「打印图纸」按鈕直接選 PDF） */
  initialFormat?: ExportFormat
  onExport: (req: ExportRequest) => Promise<void>
  onClose: () => void
}

const FORMATS: Array<{ id: ExportFormat; label: MessageKey; hint: MessageKey }> = [
  { id: 'pdf', label: 'export.pdf', hint: 'export.pdfHint' },
  { id: 'list', label: 'export.list', hint: 'export.listHint' },
  { id: 'png', label: 'export.png', hint: 'export.pngHint' },
  { id: 'csv', label: 'export.csv', hint: 'export.csvHint' },
  { id: 'json', label: 'export.json', hint: 'export.jsonHint' },
  { id: 'byproj', label: 'export.byproj', hint: 'export.byprojHint' },
]

export function ExportPanel({ hasSource, width, height, beadMm, initialFormat = 'pdf', onExport, onClose }: Props) {
  const t = makeT(useLocale())
  const [format, setFormat] = useState<ExportFormat>(initialFormat)
  const [board, setBoard] = useState(() => defaultBoard(width, height, beadMm))
  const count = format === 'pdf' ? printPageCount(width, height, board) : null
  const tooMany = count !== null && count.pages > MAX_PRINT_PAGES
  const [includeSource, setIncludeSource] = useState(false)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const root = useRef<HTMLDivElement>(null)

  // 打開時把面板捲進視野並聚焦第一個選項（手機上面板在畫布下方）
  useEffect(() => {
    root.current?.scrollIntoView({ block: 'nearest' })
    root.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus()
  }, [])

  const run = async () => {
    setBusy(true)
    try {
      await onExport({ format, includeSource: format === 'byproj' && hasSource && includeSource, ...(format === 'pdf' ? { board } : {}) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={root} className="export-panel" role="group" aria-labelledby={`${id}-title`} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <h3 id={`${id}-title`}>{t('export.title')}</h3>
      <fieldset className="choice">
        <legend>{t('export.format')}</legend>
        <div className="choice-grid">
          {FORMATS.map((f) => (
            <label key={f.id} className="choice-row">
              <input type="radio" name={`${id}-fmt`} checked={format === f.id} onChange={() => setFormat(f.id)} />
              <span>
                {t(f.label)}
                <span className="caption">{t(f.hint)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {format === 'pdf' && count ? (
        <div className="field">
          <label className="field-inline">
            <span>{t('export.board')}</span>
            <select value={board} onChange={(e) => setBoard(Number(e.target.value))} data-testid="export-board">
              {BOARD_SIZES.map((b) => (
                <option key={b} value={b}>
                  {t('export.boardOpt', { n: b })}
                </option>
              ))}
            </select>
          </label>
          <p className={tooMany ? 'state state-error' : 'caption'} data-testid="export-pages">
            {tooMany ? t('export.tooMany', { pages: count.pages }) : t('export.pages', { boards: count.boards, pages: count.pages })}
          </p>
        </div>
      ) : null}
      {format === 'byproj' ? (
        <fieldset className="choice">
          <legend>{t('export.source')}</legend>
          <label className="choice-row">
            <input type="radio" name={`${id}-src`} checked={!includeSource} onChange={() => setIncludeSource(false)} />
            <span>
              {t('export.noSource')}<span className="caption">{t('export.noSourceHint')}</span>
            </span>
          </label>
          <label className="choice-row">
            <input type="radio" name={`${id}-src`} checked={includeSource} disabled={!hasSource} onChange={() => setIncludeSource(true)} />
            <span>
              {t('export.withSource')}<span className="caption">{hasSource ? t('export.withSourceHint') : t('export.noSourceSaved')}</span>
            </span>
          </label>
        </fieldset>
      ) : null}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy || tooMany} onClick={() => void run()}>
          {busy ? t('export.busy') : t('export.download')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {t('export.close')}
        </button>
      </div>
    </div>
  )
}
