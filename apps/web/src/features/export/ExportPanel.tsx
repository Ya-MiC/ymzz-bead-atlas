import { useEffect, useId, useRef, useState } from 'react'

export type ExportFormat = 'png' | 'csv' | 'json' | 'byproj'

export interface ExportRequest {
  format: ExportFormat
  /** 只對 .byproj 有效；預設不含原圖（隱私） */
  includeSource: boolean
}

interface Props {
  hasSource: boolean
  onExport: (req: ExportRequest) => Promise<void>
  onClose: () => void
}

const FORMATS: Array<{ id: ExportFormat; label: string; hint: string }> = [
  { id: 'png', label: '图纸 PNG', hint: '和画面一样的图纸，带坐标和材料表，可打印' },
  { id: 'csv', label: '材料表 CSV', hint: '色号和数量，可用表格软件打开' },
  { id: 'json', label: '图纸数据 JSON', hint: '每一格的色号，给程序或别的工具用' },
  { id: 'byproj', label: '专案档 .byproj', hint: '可在别的设备导入继续编辑' },
]

export function ExportPanel({ hasSource, onExport, onClose }: Props) {
  const [format, setFormat] = useState<ExportFormat>('png')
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
      await onExport({ format, includeSource: format === 'byproj' && hasSource && includeSource })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div ref={root} className="export-panel" role="group" aria-labelledby={`${id}-title`} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <h3 id={`${id}-title`}>导出</h3>
      <fieldset className="choice">
        <legend>格式</legend>
        <div className="choice-grid">
          {FORMATS.map((f) => (
            <label key={f.id} className="choice-row">
              <input type="radio" name={`${id}-fmt`} checked={format === f.id} onChange={() => setFormat(f.id)} />
              <span>
                {f.label}
                <span className="caption">{f.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {format === 'byproj' ? (
        <fieldset className="choice">
          <legend>原图</legend>
          <label className="choice-row">
            <input type="radio" name={`${id}-src`} checked={!includeSource} onChange={() => setIncludeSource(false)} />
            <span>
              不含原图<span className="caption">只有图纸和材料，适合分享给别人</span>
            </span>
          </label>
          <label className="choice-row">
            <input type="radio" name={`${id}-src`} checked={includeSource} disabled={!hasSource} onChange={() => setIncludeSource(true)} />
            <span>
              含原图<span className="caption">{hasSource ? '完整备份；分享时原图也会一起给出去' : '这件作品没有保存原图'}</span>
            </span>
          </label>
        </fieldset>
      ) : null}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run()}>
          {busy ? '正在导出…' : '下载'}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          关闭
        </button>
      </div>
    </div>
  )
}
