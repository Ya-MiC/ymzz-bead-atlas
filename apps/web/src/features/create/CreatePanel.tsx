import { useEffect, useMemo, useRef, useState } from 'react'
import { GRID_LARGE_MAX, gridSize } from '@ymzz/bead-engine-adapter'
import { BRANDS, brandById } from '../../engine/palettes.ts'
import { CancelledError, startGenerate, type GenerateJob } from '../../engine/workerClient.ts'
import type { PipelineResult, Stage } from '../../engine/pipeline.ts'
import { applyAspect, centerAspect, fullCrop, isFull, scaleCropToPercent, type Crop } from '../../engine/crop.ts'
import { boardCount, clampSize, findPreset, physicalCm, SIZE_GROUPS, SIZE_MAX, SIZE_PRESETS, sizeWarning, type SizePreset } from '../../engine/sizes.ts'
import { looksLikeSvg, rasterizeSvg, SvgError } from '../../engine/svg.ts'
import { SvgGuide } from './SvgGuide.tsx'
import { MAX_BYTES, sniffImage } from '../../engine/fileCheck.ts'
import { CropBox } from './CropBox.tsx'
import { makeT, useLocale } from '../../i18n/index.ts'
import { getSettings, useSettings } from '../../engine/vectorize/store.ts'
import { activeEndpointHost } from '../../engine/vectorize/endpoint.ts'
import { vectorizeRaster, type VectorizeOutcome } from '../../engine/vectorize/pipeline.ts'
import { methodLabelKey } from '../settings/VectorizePanel.tsx'

export interface CreateResult {
  file: File
  result: PipelineResult
}

interface Props {
  onCreated: (r: CreateResult) => void
  /** 打開「向量化模型」面板（沒給就不顯示「更改」按鈕） */
  onOpenVectorize?: () => void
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

/** 尺寸選單：ratio＝只給寬、依裁切比例算高（預設）；custom＝自訂寬×高；其餘是預設板型 id */
type SizeMode = 'ratio' | 'custom' | string

export function CreatePanel({ onCreated, onOpenVectorize }: Props) {
  const [img, setImg] = useState<Loaded | null>(null)
  const [crop, setCrop] = useState<Crop | null>(null)
  const [square, setSquare] = useState(false)
  const [brandId, setBrandId] = useState('mard')
  const [width, setWidth] = useState(48)
  const [height, setHeight] = useState(48)
  const [sizeMode, setSizeMode] = useState<SizeMode>('ratio')
  const [svgNote, setSvgNote] = useState('')
  const [vecNote, setVecNote] = useState<{ text: string; fellBack: boolean } | null>(null)
  const [vecRun, setVecRun] = useState<{ method: 'tracer' | 'endpoint'; chars: number } | null>(null)
  const vecAbort = useRef<AbortController | null>(null)
  const vecSettings = useSettings()
  const locale = useLocale()
  const t = makeT(locale)
  const endpointHost = activeEndpointHost(vecSettings.method, vecSettings.endpoint)
  const [maxColors, setMaxColors] = useState(24)
  const [stage, setStage] = useState<Stage | null>(null)
  const [error, setError] = useState('')
  const job = useRef<GenerateJob | null>(null)

  useEffect(() => () => job.current?.cancel(), [])
  useEffect(() => () => vecAbort.current?.abort(), [])
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url) }, [img])

  const pick = async (file: File | undefined) => {
    setError('')
    setSvgNote('')
    setVecNote(null)
    setImg(null)
    setCrop(null)
    if (!file) return
    if (file.size > MAX_BYTES) return setError('图片超过 15 MB，请先压缩')
    const head = new Uint8Array(await file.slice(0, 512).arrayBuffer())
    if (looksLikeSvg(head)) {
      try {
        file = await rasterizeSvg(file)
        setSvgNote('SVG 已在本机消毒并转成 PNG（长边 2048 像素），再按下面的步骤裁切。')
      } catch (e) {
        return setError(e instanceof SvgError ? e.message : 'SVG 无法读取')
      }
    } else if (!sniffImage(head.subarray(0, 16))) return setError('只支持 PNG、JPEG、WebP、GIF 或 SVG 图片')
    else {
      // 點陣圖：使用者選了向量化方法才轉；沒選就原樣往下走。失敗會退回原圖，只有使用者取消才中止。
      const chosen = getSettings()
      if (chosen.method !== 'builtin') {
        const ctrl = new AbortController()
        vecAbort.current = ctrl
        setVecRun({ method: chosen.method, chars: 0 })
        let outcome: VectorizeOutcome
        try {
          outcome = await vectorizeRaster(file, chosen, { signal: ctrl.signal, onEndpointChars: (n) => setVecRun((r) => (r ? { ...r, chars: n } : r)) })
        } catch {
          return // 使用者取消
        } finally {
          if (vecAbort.current === ctrl) vecAbort.current = null
          setVecRun(null)
        }
        const tt = makeT(getSettings().locale)
        if (outcome.fellBack) setVecNote({ fellBack: true, text: tt('vec.fallback', { reason: outcome.reason ? tt(outcome.reason.key, outcome.reason.vars) : '' }) })
        else setVecNote({ fellBack: false, text: tt(outcome.used === 'tracer' ? 'vec.done.tracer' : 'vec.done.endpoint') })
        file = outcome.file
      }
    }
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
    const a = fixedAspect(sizeMode, width, height)
    setCrop(a ? centerAspect(el.naturalWidth, el.naturalHeight, a) : fullCrop(el.naturalWidth, el.naturalHeight))
    setSquare(false)
  }

  const brand = brandById(brandId)
  const fixed = sizeMode !== 'ratio'
  const aspect = fixed ? width / height : square ? 1 : null
  const grid = useMemo(() => {
    if (!crop) return null
    if (fixed) return { width, height }
    try {
      return gridSize(crop.width, crop.height, width, 0, GRID_LARGE_MAX)
    } catch {
      return null
    }
  }, [crop, width, height, fixed])
  const gridError = crop && (!grid || grid.height > SIZE_MAX) ? `这个裁切比例下高度会超过 ${SIZE_MAX} 格，请减小宽度或调整裁切` : ''
  const warning = grid ? sizeWarning(grid.width, grid.height) : ''
  const setSize = (w: number, h: number, mode: SizeMode) => {
    setWidth(w)
    setHeight(h)
    setSizeMode(mode)
    if (img && crop && mode !== 'ratio') setCrop(applyAspect(crop, w / h, img.width, img.height))
  }
  const onPreset = (id: string) => {
    if (id === 'ratio') return setSizeMode('ratio')
    if (id === 'custom') return setSize(width, height, 'custom')
    const p = findPreset(id)
    if (p) setSize(p.width, p.height, p.id)
  }
  const preset: SizePreset | undefined = findPreset(sizeMode)
  const [cropPct, setCropPct] = useState(100)

  const run = async () => {
    if (!img || !crop || gridError) return
    setError('')
    setStage('reading')
    const settings = { brandId, width, height: fixed ? height : 0, maxColors, background: '#FFFFFF', ...(isFull(crop, img.width, img.height) ? {} : { crop }) }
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

  const busy = stage !== null || vecRun !== null
  const cm = (n: number) => physicalCm(n, brand.bead_mm).toFixed(1)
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
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg" aria-describedby="create-file-hint" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />
        <span id="create-file-hint" className="caption">
          PNG、JPEG、WebP、GIF 或 SVG（矢量图更清晰），不超过 15 MB{endpointHost ? '。' : '；只在本浏览器里处理，不上传。'}
        </span>
      </label>

      <div className="vec-summary" data-testid="vec-summary">
        <span className="caption">{t('vec.summary', { method: t(methodLabelKey[vecSettings.method]) })}</span>
        {endpointHost ? (
          <span className="caption" data-testid="vec-privacy-note">
            {t('vec.privacyNote', { host: endpointHost })}
          </span>
        ) : null}
        {onOpenVectorize ? (
          <button type="button" className="btn" onClick={onOpenVectorize} disabled={busy}>
            {t('vec.change')}
          </button>
        ) : null}
      </div>
      {vecRun ? (
        <div className="actions">
          <span className="state" role="status" data-testid="vec-running">
            {vecRun.method === 'tracer' ? t('vec.run.tracer') : t('vec.run.endpoint', { n: vecRun.chars })}
          </span>
          <button type="button" className="btn" onClick={() => vecAbort.current?.abort()} data-testid="vec-cancel">
            {t('vec.run.cancel')}
          </button>
        </div>
      ) : null}
      {vecNote ? (
        <p className={vecNote.fellBack ? 'state' : 'caption'} role="status" data-testid="vec-note" data-fallback={vecNote.fellBack ? 'true' : 'false'}>
          {vecNote.text}
        </p>
      ) : null}

      <SvgGuide />
      {svgNote ? (
        <p className="caption" role="status" data-testid="svg-note">
          {svgNote}
        </p>
      ) : null}

      {img && crop ? (
        <div className="create-grid">
          <div className="field">
            <span>裁切</span>
            <CropBox src={img.url} imgW={img.width} imgH={img.height} crop={crop} aspect={aspect} onChange={(c) => { setCrop(c); setCropPct(100) }} />
            <label className="field-inline">
              <span>框大小</span>
              <input type="range" min={5} max={100} step={1} value={cropPct} disabled={busy} aria-label="裁切框大小（缩放）" onChange={(e) => { const v = Number(e.target.value); setCropPct(v); setCrop(scaleCropToPercent(crop, v, aspect, img.width, img.height)) }} />
              <span className="caption num">{cropPct}%</span>
            </label>
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={() => { setSquare(false); setCropPct(100); setCrop(aspect && fixed ? centerAspect(img.width, img.height, aspect) : fullCrop(img.width, img.height)) }}>
                整张图
              </button>
              <button type="button" className="btn" aria-pressed={square} disabled={busy || fixed} title={fixed ? '已选固定尺寸，裁切框会按这个比例锁定' : undefined} onClick={() => { setSquare(true); setCropPct(100); setCrop(centerAspect(img.width, img.height, 1)) }}>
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
              <span>常用尺寸</span>
              <select value={sizeMode} disabled={busy} aria-label="常用尺寸" onChange={(e) => onPreset(e.target.value)}>
                <option value="ratio">按裁切比例（只填宽度）</option>
                {(Object.keys(SIZE_GROUPS) as Array<SizePreset['group']>).map((g) => (
                  <optgroup key={g} label={SIZE_GROUPS[g]}>
                    {SIZE_PRESETS.filter((p) => p.group === g).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="custom">自定义 宽×高</option>
              </select>
              {preset ? <span className="caption">{preset.note}</span> : null}
            </label>
            <label className="field">
              <span>宽度（格）</span>
              <input type="number" inputMode="numeric" min={1} max={SIZE_MAX} step={1} value={width} disabled={busy} onChange={(e) => { const w = clampSize(Number(e.target.value) || 1); if (fixed) setSize(w, sizeMode === 'custom' ? height : w, 'custom'); else setWidth(w) }} />
            </label>
            {fixed ? (
              <label className="field">
                <span>高度（格）</span>
                <input type="number" inputMode="numeric" min={1} max={SIZE_MAX} step={1} value={height} disabled={busy} onChange={(e) => setSize(width, clampSize(Number(e.target.value) || 1), 'custom')} />
              </label>
            ) : null}
            <label className="field">
              <span>最多色数</span>
              <span className="range-row">
                <input type="range" min={2} max={64} step={1} value={maxColors} disabled={busy} aria-label="最多色数滑杆" onChange={(e) => setMaxColors(Number(e.target.value))} />
                <input type="number" inputMode="numeric" aria-label="最多色数" min={2} max={64} step={1} value={maxColors} disabled={busy} onChange={(e) => setMaxColors(Math.max(2, Math.min(64, Number(e.target.value) || 2)))} />
              </span>
            </label>
            {grid ? (
              <p className="caption" data-testid="grid-summary">
                图纸 <span className="num">{grid.width}×{grid.height}</span> 格，最多 <span className="num">{grid.width * grid.height}</span> 颗；按 {brand.bead_mm} mm 豆约 <span className="num">{cm(grid.width)}×{cm(grid.height)}</span> 厘米（熨烫后会缩小 2–5%）。
                {brand.bead_mm >= 5 && (grid.width > 29 || grid.height > 29) && grid.width <= 300 && grid.height <= 300 ? <> 需要 29×29 底板 <span className="num">{boardCount(grid.width, grid.height).total}</span> 块（{boardCount(grid.width, grid.height).cols}×{boardCount(grid.width, grid.height).rows} 拼）。</> : null}
              </p>
            ) : null}
            {warning ? (
              <p className="caption" role="status" data-testid="size-warning">
                {warning}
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
        {stage !== null ? (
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

/** 固定尺寸時的裁切寬高比；ratio 模式回 null。 */
function fixedAspect(mode: SizeMode, w: number, h: number): number | null {
  return mode === 'ratio' ? null : w / h
}
