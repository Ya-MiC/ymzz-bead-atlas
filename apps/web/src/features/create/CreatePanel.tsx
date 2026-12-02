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
import type { MessageKey } from '../../i18n/messages.ts'
import { Stepper } from './Stepper.tsx'
import { groupLabel, presetLabel, presetNote } from '../../i18n/sizes.ts'

export interface CreateResult {
  file: File
  result: PipelineResult
}

interface Props {
  onCreated: (r: CreateResult) => void
  /** 打開「向量化模型」面板（沒給就不顯示「更改」按鈕） */
  onOpenVectorize?: () => void
  /** 每次加 1 就載入一次範例圖（首頁「試試範例」） */
  sampleRequest?: number
}

/** 範例圖：本專案自繪（public/samples/cat.svg），走和使用者上傳一模一樣的流程。 */
export const SAMPLE_URL = './samples/cat.svg'
export const SAMPLE_NAME = '范例-橘猫.svg'
/** 首次使用的預設：MARD 色卡＋52×52（國內最常見的小豆板，見 docs/BEAD_SIZES.md） */
export const DEFAULT_BRAND = 'mard'
export const DEFAULT_PRESET = 'm52'

const STAGE_KEY: Record<Stage, MessageKey> = {
  reading: 'create.stage.reading',
  decoding: 'create.stage.decoding',
  resizing: 'create.stage.resizing',
  matching: 'create.stage.matching',
}

interface Loaded {
  file: File
  url: string
  width: number
  height: number
}

/** 尺寸選單：ratio＝只給寬、依裁切比例算高（預設）；custom＝自訂寬×高；其餘是預設板型 id */
type SizeMode = 'ratio' | 'custom' | string

export function CreatePanel({ onCreated, onOpenVectorize, sampleRequest = 0 }: Props) {
  const [img, setImg] = useState<Loaded | null>(null)
  const [crop, setCrop] = useState<Crop | null>(null)
  const [square, setSquare] = useState(false)
  const [brandId, setBrandId] = useState(DEFAULT_BRAND)
  const [width, setWidth] = useState(() => findPreset(DEFAULT_PRESET)?.width ?? 52)
  const [height, setHeight] = useState(() => findPreset(DEFAULT_PRESET)?.height ?? 52)
  const [sizeMode, setSizeMode] = useState<SizeMode>(DEFAULT_PRESET)
  const [isSample, setIsSample] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [loadingSample, setLoadingSample] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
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

  // 「試試範例」：抓本站的範例 SVG，當成使用者選的檔案往下走
  useEffect(() => {
    if (!sampleRequest) return
    let cancelled = false
    setLoadingSample(true)
    fetch(SAMPLE_URL)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (!cancelled) return pick(new File([b], SAMPLE_NAME, { type: 'image/svg+xml' }), true)
      })
      .catch(() => {
        if (!cancelled) setError(t('create.err.sample'))
      })
      .finally(() => {
        if (!cancelled) setLoadingSample(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleRequest])

  const pick = async (file: File | undefined, sample = false) => {
    setIsSample(sample)
    setError('')
    setSvgNote('')
    setVecNote(null)
    setImg(null)
    setCrop(null)
    if (!file) return
    if (file.size > MAX_BYTES) return setError(t('create.err.tooBig'))
    const head = new Uint8Array(await file.slice(0, 512).arrayBuffer())
    if (looksLikeSvg(head)) {
      try {
        file = await rasterizeSvg(file)
        if (!sample) setSvgNote(t('create.svgNote'))
      } catch (e) {
        return setError(t('create.err.svg', { reason: e instanceof SvgError ? e.message : 'SVG' }))
      }
    } else if (!sniffImage(head.subarray(0, 16))) return setError(t('create.err.type'))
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
      return setError(t('create.err.decode'))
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
  const gridError = crop && (!grid || grid.height > SIZE_MAX) ? t('create.err.tall', { max: SIZE_MAX }) : ''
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
      if (!(e instanceof CancelledError)) setError(t('create.err.generate', { reason: e instanceof Error ? e.message : String(e) }))
    } finally {
      if (job.current === j) job.current = null
      setStage(null)
    }
  }

  const busy = stage !== null || vecRun !== null
  // 迷你豆板（2.6 mm）預設：成品尺寸按 2.6 mm 算，不按色卡的中豆豆徑
  const beadMm = preset?.group === 'mini26' ? 2.6 : brand.bead_mm
  const cm = (n: number) => physicalCm(n, beadMm).toFixed(1)
  const step = stage !== null ? 3 : img ? 2 : 1
  const openPicker = () => fileInput.current?.click()
  return (
    <form
      className="create"
      onSubmit={(e) => {
        e.preventDefault()
        void run()
      }}
    >
      <Stepper current={step} />

      <div
        className={`dropzone${dragOver ? ' is-over' : ''}${img ? ' has-image' : ''}`}
        data-testid="dropzone"
        onDragOver={(e) => {
          e.preventDefault()
          if (!busy) setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          if (!busy) void pick(e.dataTransfer.files?.[0])
        }}
      >
        <input
          ref={fileInput}
          id="photo-input"
          className="visually-hidden"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg"
          aria-describedby="create-file-hint"
          aria-label={t('hero.upload')}
          disabled={busy}
          onChange={(e) => {
            void pick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {img ? (
          <div className="dropzone-picked">
            {/* img.url 只會是 URL.createObjectURL 產生的 blob: 位址；含 HTML 特殊字元的值一律不載入（縱深防禦，同 CropBox） */}
            <img className="dropzone-thumb" src={/["&<>]/.test(img.url) ? '' : img.url} alt="" />
            <span className="dropzone-name">{t('create.picked', { name: img.file.name })}</span>
            <button type="button" className="btn" onClick={openPicker} disabled={busy}>
              {t('create.change')}
            </button>
          </div>
        ) : (
          <button type="button" className="dropzone-button" onClick={openPicker} disabled={busy || loadingSample}>
            <span className="dropzone-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <circle cx="9" cy="10" r="2" />
                <path d="M21 16l-5-5-9 9" />
              </svg>
            </span>
            <span className="dropzone-title">{loadingSample ? t('create.loadingSample') : dragOver ? t('create.dropActive') : t('create.drop')}</span>
          </button>
        )}
        <span id="create-file-hint" className="caption">
          {endpointHost ? t('create.dropHintEndpoint') : t('create.dropHint')}
        </span>
      </div>

      {isSample && img ? (
        <p className="caption" role="status" data-testid="sample-note">
          {t('create.sampleNote')}
        </p>
      ) : null}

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
      {svgNote ? (
        <p className="caption" role="status" data-testid="svg-note">
          {svgNote}
        </p>
      ) : null}

      {img && crop ? (
        <div className="create-grid">
          <div className="field">
            <span>{t('create.crop')}</span>
            <CropBox src={img.url} imgW={img.width} imgH={img.height} crop={crop} aspect={aspect} onChange={(c) => { setCrop(c); setCropPct(100) }} />
            <span className="caption">{t('create.cropHint')}</span>
            <label className="field-inline">
              <span>{t('create.cropScale')}</span>
              <input type="range" min={5} max={100} step={1} value={cropPct} disabled={busy} aria-label={t('create.cropScaleAria')} onChange={(e) => { const v = Number(e.target.value); setCropPct(v); setCrop(scaleCropToPercent(crop, v, aspect, img.width, img.height)) }} />
              <span className="caption num">{cropPct}%</span>
            </label>
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={() => { setSquare(false); setCropPct(100); setCrop(aspect && fixed ? centerAspect(img.width, img.height, aspect) : fullCrop(img.width, img.height)) }}>
                {t('create.whole')}
              </button>
              <button type="button" className="btn" aria-pressed={square} disabled={busy || fixed} title={fixed ? t('create.lockedRatio') : undefined} onClick={() => { setSquare(true); setCropPct(100); setCrop(centerAspect(img.width, img.height, 1)) }}>
                {t('create.square')}
              </button>
              <span className="caption num" data-testid="crop-size">
                {t('create.px', { w: crop.width, h: crop.height })}
              </span>
            </div>
          </div>

          <div className="create-settings">
            <label className="field">
              <span>{t('create.brand')}</span>
              <select value={brandId} disabled={busy} onChange={(e) => setBrandId(e.target.value)}>
                {BRANDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}（{b.bead_mm} mm）
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('create.size')}</span>
              <select value={sizeMode} disabled={busy} onChange={(e) => onPreset(e.target.value)}>
                <option value="ratio">{t('create.sizeRatio')}</option>
                {(Object.keys(SIZE_GROUPS) as Array<SizePreset['group']>).map((g) => (
                  <optgroup key={g} label={groupLabel(locale, g)}>
                    {SIZE_PRESETS.filter((p) => p.group === g).map((p) => (
                      <option key={p.id} value={p.id}>
                        {presetLabel(locale, p)}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="custom">{t('create.sizeCustom')}</option>
              </select>
              {preset ? <span className="caption">{presetNote(locale, preset)}</span> : null}
            </label>
            <div className="field-pair">
              <label className="field">
                <span>{t('create.width')}</span>
                <input type="number" inputMode="numeric" min={1} max={SIZE_MAX} step={1} value={width} disabled={busy} onChange={(e) => { const w = clampSize(Number(e.target.value) || 1); if (fixed) setSize(w, sizeMode === 'custom' ? height : w, 'custom'); else setWidth(w) }} />
              </label>
              {fixed ? (
                <label className="field">
                  <span>{t('create.height')}</span>
                  <input type="number" inputMode="numeric" min={1} max={SIZE_MAX} step={1} value={height} disabled={busy} onChange={(e) => setSize(width, clampSize(Number(e.target.value) || 1), 'custom')} />
                </label>
              ) : null}
            </div>
            <label className="field">
              <span>{t('create.colors')}</span>
              <span className="range-row">
                <input type="range" min={2} max={64} step={1} value={maxColors} disabled={busy} aria-label={t('create.colorsSlider')} onChange={(e) => setMaxColors(Number(e.target.value))} />
                <input type="number" inputMode="numeric" aria-label={t('create.colors')} min={2} max={64} step={1} value={maxColors} disabled={busy} onChange={(e) => setMaxColors(Math.max(2, Math.min(64, Number(e.target.value) || 2)))} />
              </span>
              <span className="caption">{t('create.colorsHint')}</span>
            </label>
            {grid ? (
              <p className="caption" data-testid="grid-summary">
                {t('create.summary', { w: grid.width, h: grid.height, n: grid.width * grid.height, mm: beadMm, cw: cm(grid.width), ch: cm(grid.height) })}
                {beadMm >= 5 && (grid.width > 29 || grid.height > 29) && grid.width <= 300 && grid.height <= 300 ? ' ' + t('create.boards', { n: boardCount(grid.width, grid.height).total, c: boardCount(grid.width, grid.height).cols, r: boardCount(grid.width, grid.height).rows }) : null}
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

      <div className="actions create-actions">
        <button type="submit" className="btn btn-primary btn-lg" disabled={!img || busy || Boolean(gridError)}>
          {t('create.generate')}
        </button>
        {stage !== null ? (
          <>
            <span className="state" role="status">
              {t(STAGE_KEY[stage])}…
            </span>
            <button type="button" className="btn" onClick={() => job.current?.cancel()}>
              {t('create.cancel')}
            </button>
          </>
        ) : null}
      </div>
      {error ? (
        <p className="state state-error" role="alert">
          {error}
        </p>
      ) : null}

      <details className="guide advanced" open={vecSettings.method !== 'builtin' || undefined} data-testid="advanced">
        <summary>{t('create.advanced')}</summary>
        <div className="guide-body">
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
          <SvgGuide />
        </div>
      </details>
    </form>
  )
}

/** 固定尺寸時的裁切寬高比；ratio 模式回 null。 */
function fixedAspect(mode: SizeMode, w: number, h: number): number | null {
  return mode === 'ratio' ? null : w / h
}
