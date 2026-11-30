import { useEffect, useMemo, useRef, useState } from 'react'
import { gridSize } from '@ymzz/bead-engine-adapter'
import { BRANDS, brandById } from '../../engine/palettes.ts'
import { CancelledError, startGenerate, type GenerateJob } from '../../engine/workerClient.ts'
import type { PipelineResult, Stage } from '../../engine/pipeline.ts'
import { centerSquare, fullCrop, isFull, type Crop } from '../../engine/crop.ts'
import { MAX_BYTES, sniffImage } from '../../engine/fileCheck.ts'
import { CropBox } from './CropBox.tsx'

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

interface Loaded {
  file: File
  url: string
  width: number
  height: number
}

const GRID_MAX = 300

export function CreatePanel({ onCreated }: Props) {
  const [img, setImg] = useState<Loaded | null>(null)
  const [crop, setCrop] = useState<Crop | null>(null)
  const [square, setSquare] = useState(false)
  const [brandId, setBrandId] = useState('mard')
  const [width, setWidth] = useState(48)
  const [maxColors, setMaxColors] = useState(24)
  const [stage, setStage] = useState<Stage | null>(null)
  const [error, setError] = useState('')
  const job = useRef<GenerateJob | null>(null)

  useEffect(() => () => job.current?.cancel(), [])
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url) }, [img])

  const pick = async (file: File | undefined) => {
    setError('')
    setImg(null)
    setCrop(null)
    if (!file) return
    if (file.size > MAX_BYTES) return setError('图片超过 15 MB，请先压缩')
    if (!sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()))) return setError('只支持 PNG、JPEG、WebP、GIF 图片')
    const url = URL.createObjectURL(file)
    const el = new Image()
    el.src = url
    try {
      await el.decode()
    } catch {
      URL.revokeObjectURL(url)
      return setError('图片无法读取，可能已损坏')
    }
    // naturalWidth/Height 已依 EXIF 方向轉正，和 Worker 的 imageOrientation: 'from-image' 一致
    setImg({ file, url, width: el.naturalWidth, height: el.naturalHeight })
    setCrop(fullCrop(el.naturalWidth, el.naturalHeight))
    setSquare(false)
  }

  const brand = brandById(brandId)
  const grid = useMemo(() => {
    if (!crop) return null
    try {
      return gridSize(crop.width, crop.height, width, 0)
    } catch {
      return null
    }
  }, [crop, width])
  const gridError = crop && (!grid || grid.height > GRID_MAX) ? '这个裁切比例下高度会超过 300 格，请减小宽度或调整裁切' : ''

  const run = async () => {
    if (!img || !crop || gridError) return
    setError('')
    setStage('reading')
    const settings = { brandId, width, height: 0, maxColors, background: '#FFFFFF', ...(isFull(crop, img.width, img.height) ? {} : { crop }) }
    const j = startGenerate(img.file, settings, setStage)
    job.current = j
    try {
      const { result } = await j.promise
      onCreated({ file: img.file, result })
    } catch (e) {
      if (!(e instanceof CancelledError)) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (job.current === j) job.current = null
      setStage(null)
    }
  }

  const busy = stage !== null
  const cm = (n: number) => ((n * brand.bead_mm) / 10).toFixed(1)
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
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-describedby="create-file-hint" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />
        <span id="create-file-hint" className="caption">
          PNG、JPEG、WebP 或 GIF，不超过 15 MB；只在本浏览器里处理。
        </span>
      </label>

      {img && crop ? (
        <div className="create-grid">
          <div className="field">
            <span>裁切</span>
            <CropBox src={img.url} imgW={img.width} imgH={img.height} crop={crop} square={square} onChange={setCrop} />
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={() => { setSquare(false); setCrop(fullCrop(img.width, img.height)) }}>
                整张图
              </button>
              <button type="button" className="btn" disabled={busy} aria-pressed={square} onClick={() => { setSquare(true); setCrop(centerSquare(img.width, img.height)) }}>
                正方形
              </button>
              <span className="caption num" data-testid="crop-size">
                {crop.width}×{crop.height} 像素
              </span>
            </div>
          </div>

          <div className="create-settings">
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
              <span className="range-row">
                <input type="range" min={2} max={64} step={1} value={maxColors} disabled={busy} aria-label="最多色数滑杆" onChange={(e) => setMaxColors(Number(e.target.value))} />
                <input type="number" inputMode="numeric" aria-label="最多色数" min={2} max={64} step={1} value={maxColors} disabled={busy} onChange={(e) => setMaxColors(Math.max(2, Math.min(64, Number(e.target.value) || 2)))} />
              </span>
            </label>
            {grid ? (
              <p className="caption" data-testid="grid-summary">
                图纸 <span className="num">{grid.width}×{grid.height}</span> 格，最多 <span className="num">{grid.width * grid.height}</span> 颗；按 {brand.bead_mm} mm 豆约 <span className="num">{cm(grid.width)}×{cm(grid.height)}</span> 厘米。
              </p>
            ) : null}
            {gridError ? (
              <p className="state state-error" role="alert">
                {gridError}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={!img || busy || Boolean(gridError)}>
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
