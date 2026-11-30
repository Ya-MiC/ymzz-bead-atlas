import { useEffect, useRef, useState } from 'react'
import { BRANDS } from '../../engine/palettes.ts'
import { CancelledError, startGenerate, type GenerateJob } from '../../engine/workerClient.ts'
import type { PipelineResult, Stage } from '../../engine/pipeline.ts'

export interface CreateResult {
  file: File
  result: PipelineResult
}

interface Props {
  onCreated: (r: CreateResult) => void
}

const STAGE_TEXT: Record<Stage, string> = {
  reading: '读取文件',
  decoding: '解码图片',
  resizing: '缩放到网格',
  matching: '匹配色号',
}

export function CreatePanel({ onCreated }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [brandId, setBrandId] = useState('mard')
  const [width, setWidth] = useState(48)
  const [maxColors, setMaxColors] = useState(24)
  const [stage, setStage] = useState<Stage | null>(null)
  const [error, setError] = useState('')
  const job = useRef<GenerateJob | null>(null)

  useEffect(() => () => job.current?.cancel(), [])

  const run = async () => {
    if (!file) return
    setError('')
    setStage('reading')
    const j = startGenerate(file, { brandId, width, height: 0, maxColors, background: '#FFFFFF' }, setStage)
    job.current = j
    try {
      const { result } = await j.promise
      onCreated({ file, result })
    } catch (e) {
      if (!(e instanceof CancelledError)) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (job.current === j) job.current = null
      setStage(null)
    }
  }

  const busy = stage !== null
  return (
    <form
      className="create"
      onSubmit={(e) => {
        e.preventDefault()
        void run()
      }}
    >
      <label className="field">
        <span>图片</span>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-describedby="create-file-hint" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <span id="create-file-hint" className="caption">PNG、JPEG、WebP 或 GIF，不超过 15 MB；只在本浏览器里处理。</span>
      </label>
      <div className="field-row">
        <label className="field">
          <span>色卡</span>
          <select value={brandId} disabled={busy} onChange={(e) => setBrandId(e.target.value)}>
            {BRANDS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}（{b.bead_mm} mm）
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>宽度（格）</span>
          <input type="number" inputMode="numeric" min={8} max={200} step={1} value={width} disabled={busy} onChange={(e) => setWidth(Math.max(8, Math.min(200, Number(e.target.value) || 8)))} />
        </label>
        <label className="field">
          <span>最多色数</span>
          <input type="number" inputMode="numeric" min={2} max={64} step={1} value={maxColors} disabled={busy} onChange={(e) => setMaxColors(Math.max(2, Math.min(64, Number(e.target.value) || 2)))} />
        </label>
      </div>
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={!file || busy}>
          生成图纸
        </button>
        {busy ? (
          <>
            <span className="state" role="status">
              {STAGE_TEXT[stage]}…
            </span>
            <button type="button" className="btn" onClick={() => job.current?.cancel()}>
              取消
            </button>
          </>
        ) : null}
      </div>
      {error ? (
        <p className="state state-error" role="alert">
          没有生成：{error}
        </p>
      ) : null}
    </form>
  )
}
