import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { htmlLang, LOCALES, LOCALE_NAMES, isLocale, makeT, useLocale, type T } from '../../i18n/index.ts'
import { checkHealth, HEALTH_TIMEOUT_MS, parseEndpointUrl, type FetchLike, type HealthResult } from '../../engine/vectorize/endpoint.ts'
import { isPersisted, updateSettings, useSettings } from '../../engine/vectorize/store.ts'
import { TRACER_DETAILS, type MethodId, type TracerDetail, type VectorizeSettings } from '../../engine/vectorize/settings.ts'
import { TRACE_LONG_EDGE } from '../../engine/vectorize/tracer.ts'
import { CMD_BAIDU_INSTALL, CMD_BAIDU_PATCH, CMD_BAIDU_SERVE, CMD_POTRACE, CMD_VTRACER, LINKS, TRACER_APPROX_KB } from './guideData.ts'

/**
 * 設定 →「向量化模型」。排版與互動仿照 t3code 的 Settings → Voice 模型清單（pingdotgg/t3code，MIT；只參考模式，沒有複製程式）：
 * 每個選項一張卡（名稱＋徽章、說明、事實、單一主按鈕「選用／已選用」）；需要使用者自己準備的東西（模型、服務）
 * 只給「怎麼做」與「連到哪」，由使用者自己下載和啟動；沒選就不連線、不傳任何東西；有「檢測連線」按鈕確認能用才允許選用。
 */

export const methodLabelKey = {
  builtin: 'vec.m.builtin.name',
  tracer: 'vec.m.tracer.name',
  endpoint: 'vec.m.endpoint.name',
} as const

export function CodeBlock({ code, label, t }: { code: string; label: string; t: T }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* 沒有剪貼簿權限：使用者仍可手動選取文字 */
    }
  }
  return (
    <div className="vec-code">
      <pre tabIndex={0} aria-label={label}>
        <code>{code}</code>
      </pre>
      <button type="button" className="btn" onClick={() => void copy()} aria-label={`${t('vec.copy')}：${label}`}>
        {copied ? t('vec.copied') : t('vec.copy')}
      </button>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="vec-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  )
}

function Card({ id, selected, name, badges, desc, children, actions }: { id: string; selected?: boolean; name: string; badges: string[]; desc: string; children?: ReactNode; actions?: ReactNode }) {
  const headId = useId()
  return (
    <li className="vec-card" data-testid={`vec-card-${id}`} data-selected={selected ? 'true' : 'false'} {...(selected ? { 'aria-current': 'true' as const } : {})} aria-labelledby={headId}>
      <div className="vec-head">
        <h3 id={headId}>{name}</h3>
        <span className="vec-badges">
          {badges.map((b) => (
            <span key={b} className="chip">
              {b}
            </span>
          ))}
        </span>
      </div>
      <p className="vec-desc">{desc}</p>
      {children}
      {actions ? <div className="actions">{actions}</div> : null}
    </li>
  )
}

/** 數字欄：輸入中保留草稿，合法才寫入設定，離開欄位時回到已存的值。 */
function NumberField({ label, value, min, max, step, onCommit, testId, hint }: { label: string; value: number; min: number; max: number; step: number; onCommit: (n: number) => void; testId: string; hint?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const hintId = useId()
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={draft ?? String(value)}
        data-testid={testId}
        {...(hint ? { 'aria-describedby': hintId } : {})}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = Number(e.target.value)
          if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) onCommit(n)
        }}
        onBlur={() => setDraft(null)}
      />
      {hint ? (
        <span id={hintId} className="caption">
          {hint}
        </span>
      ) : null}
    </label>
  )
}

export type HealthState = { kind: 'idle' } | { kind: 'checking' } | { kind: 'done'; result: HealthResult; host: string }

export function healthMessage(h: HealthState, s: VectorizeSettings['endpoint'], t: T): string {
  if (h.kind === 'idle') return t('vec.health.idle')
  if (h.kind === 'checking') return t('vec.cfg.checking')
  const r = h.result
  if (r.state === 'ok') return t('vec.health.ok', { models: r.models.join(', ') })
  if (r.state === 'ok-no-model') return t('vec.health.okNoModel', { model: s.model, models: r.models.join(', ') })
  if (r.state === 'empty') return t('vec.health.emptyModels')
  switch (r.kind) {
    case 'invalid-url':
      return t('vec.health.invalidUrl')
    case 'remote-blocked':
      return t('vec.health.remoteBlocked')
    case 'http':
      return t('vec.health.http', { status: r.status ?? 0 })
    case 'bad-response':
      return t('vec.health.badResponse')
    case 'timeout':
      return t('vec.health.timeout', { sec: HEALTH_TIMEOUT_MS / 1000 })
    default:
      return t('vec.health.unreachable', { host: h.host })
  }
}

function EndpointCard({ t, settings, fetchImpl }: { t: T; settings: VectorizeSettings; fetchImpl?: FetchLike }) {
  const ep = settings.endpoint
  const selected = settings.method === 'endpoint'
  const [health, setHealth] = useState<HealthState>({ kind: 'idle' })
  const [urlDraft, setUrlDraft] = useState(ep.url)
  const [modelDraft, setModelDraft] = useState(ep.model)
  const seq = useRef(0)

  let parsedHost = ''
  let loopback = true
  let urlOk = true
  try {
    const p = parseEndpointUrl(ep.url)
    parsedHost = p.host
    loopback = p.loopback
  } catch {
    urlOk = false
  }

  const reset = () => {
    seq.current++
    setHealth({ kind: 'idle' })
  }
  const setEndpoint = (patch: Partial<VectorizeSettings['endpoint']>) => {
    reset()
    updateSettings((s) => ({ ...s, endpoint: { ...s.endpoint, ...patch } }))
  }
  const check = async () => {
    const mine = ++seq.current
    setHealth({ kind: 'checking' })
    const result = await checkHealth(ep, fetchImpl)
    if (mine === seq.current) setHealth({ kind: 'done', result, host: parsedHost || ep.url })
  }
  const passed = health.kind === 'done' && health.result.state === 'ok'
  const checking = health.kind === 'checking'
  const message = healthMessage(health, ep, t)
  const tone = health.kind === 'done' ? (passed ? 'ok' : 'warn') : 'idle'

  return (
    <Card
      id="endpoint"
      selected={selected}
      name={t('vec.m.endpoint.name')}
      badges={[t('vec.badge.optional'), t('vec.badge.local'), t('vec.badge.gpu')]}
      desc={t('vec.m.endpoint.desc')}
      actions={
        <>
          <button type="button" className="btn" onClick={() => void check()} disabled={checking} data-testid="vec-check">
            {checking ? t('vec.cfg.checking') : t('vec.cfg.check')}
          </button>
          {selected ? (
            <>
              <button type="button" className="btn btn-primary" disabled data-testid="vec-use-endpoint">
                {t('vec.selected')}
              </button>
              <button type="button" className="btn" onClick={() => updateSettings((s) => ({ ...s, method: 'builtin' }))} data-testid="vec-stop-endpoint">
                {t('vec.cfg.stop')}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" disabled={!passed} onClick={() => updateSettings((s) => ({ ...s, method: 'endpoint' }))} data-testid="vec-use-endpoint">
              {t('vec.use')}
            </button>
          )}
          {!selected && !passed ? <span className="caption">{t('vec.health.needCheck')}</span> : null}
        </>
      }
    >
      <dl className="vec-facts">
        <Fact label={t('vec.fact.where')}>{t('vec.m.endpoint.where')}</Fact>
        <Fact label={t('vec.fact.network')}>{t('vec.m.endpoint.network')}</Fact>
        <Fact label={t('vec.fact.license')}>{t('vec.m.endpoint.license')}</Fact>
        <Fact label={t('vec.fact.size')}>{t('vec.m.endpoint.size')}</Fact>
        <Fact label={t('vec.fact.hardware')}>{t('vec.m.endpoint.hardware')}</Fact>
        <Fact label={t('vec.fact.source')}>
          <ExtLink href={LINKS.baiduRepo}>{t('vec.m.endpoint.linkRepo')}</ExtLink>
          {' · '}
          <ExtLink href={LINKS.baiduHf}>{t('vec.m.endpoint.linkHf')}</ExtLink>
          {' · '}
          <ExtLink href={LINKS.baiduModelScope}>{t('vec.m.endpoint.linkModelScope')}</ExtLink>
        </Fact>
      </dl>
      <p className="caption">{t('vec.m.endpoint.unverified')}</p>

      <details className="guide" data-testid="vec-guide-endpoint">
        <summary>{t('vec.guide.title')}</summary>
        <div className="guide-body">
          <ol>
            <li>{t('vec.guide.s1')}</li>
            <li>
              {t('vec.guide.s2')}
              <CodeBlock code={CMD_BAIDU_INSTALL} label="uv + vLLM" t={t} />
            </li>
            <li>
              {t('vec.guide.s3')}
              <CodeBlock code={CMD_BAIDU_PATCH} label="processor patch" t={t} />
            </li>
            <li>
              {t('vec.guide.s4')}
              <CodeBlock code={CMD_BAIDU_SERVE} label="vllm serve" t={t} />
            </li>
            <li>{t('vec.guide.s5')}</li>
            <li>{t('vec.guide.s6')}</li>
          </ol>
          <p className="caption">{t('vec.guide.cors')}</p>
        </div>
      </details>

      <div className="vec-config">
        <label className="field vec-wide">
          <span>{t('vec.cfg.url')}</span>
          <input
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={urlDraft}
            data-testid="vec-url"
            aria-describedby="vec-url-hint"
            onChange={(e) => {
              setUrlDraft(e.target.value)
              if (e.target.value.trim()) setEndpoint({ url: e.target.value })
            }}
            onBlur={() => setUrlDraft(ep.url)}
          />
          <span id="vec-url-hint" className="caption">
            {t('vec.cfg.urlHint')}
          </span>
        </label>
        <label className="field">
          <span>{t('vec.cfg.model')}</span>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={modelDraft}
            data-testid="vec-model"
            onChange={(e) => {
              setModelDraft(e.target.value)
              if (e.target.value.trim()) setEndpoint({ model: e.target.value })
            }}
            onBlur={() => setModelDraft(ep.model)}
          />
        </label>
        <NumberField label={t('vec.cfg.temperature')} value={ep.temperature} min={0} max={2} step={0.1} testId="vec-temperature" hint={t('vec.cfg.temperatureHint')} onCommit={(n) => setEndpoint({ temperature: n })} />
        <NumberField label={t('vec.cfg.timeout')} value={ep.timeoutMin} min={1} max={60} step={1} testId="vec-timeout" onCommit={(n) => setEndpoint({ timeoutMin: n })} />
        <label className="choice-row vec-wide">
          <input type="checkbox" checked={ep.allowRemote} data-testid="vec-allow-remote" onChange={(e) => setEndpoint({ allowRemote: e.target.checked })} />
          <span>{t('vec.cfg.allowRemote')}</span>
        </label>
        {urlOk && !loopback ? (
          <p className="state state-error vec-wide" role="alert" data-testid="vec-remote-warning">
            {t('vec.cfg.remoteWarn', { host: parsedHost })}
          </p>
        ) : null}
        {urlOk && (loopback || ep.allowRemote) ? (
          <p className="caption vec-wide" data-testid="vec-sends-to">
            {t('vec.cfg.sendsTo', { host: parsedHost })}
          </p>
        ) : null}
      </div>
      <p className="vec-health" role="status" aria-live="polite" data-testid="vec-health" data-tone={tone}>
        {message}
      </p>
    </Card>
  )
}

export function VectorizePanel({ onClose, fetchImpl }: { onClose?: () => void; fetchImpl?: FetchLike }) {
  const settings = useSettings()
  const locale = useLocale()
  const t = makeT(locale)
  const titleId = useId()
  const use = (m: MethodId) => updateSettings((s) => ({ ...s, method: m }))

  return (
    <section id="vectorize" className="panel vec-panel" aria-labelledby={titleId} lang={htmlLang(locale)} data-testid="vectorize-panel">
      <div className="panel-head">
        <h2 id={titleId}>{t('vec.title')}</h2>
        <div className="actions">
          <label className="field-inline">
            <span className="caption">{t('vec.language')}</span>
            <select
              value={locale}
              data-testid="vec-lang"
              aria-label={t('vec.language')}
              onChange={(e) => {
                if (isLocale(e.target.value)) updateSettings((s) => ({ ...s, locale: e.target.value as typeof s.locale }))
              }}
            >
              {LOCALES.map((l) => (
                <option key={l} value={l} lang={htmlLang(l)}>
                  {LOCALE_NAMES[l]}
                </option>
              ))}
            </select>
          </label>
          {onClose ? (
            <button type="button" className="btn" onClick={onClose}>
              {t('vec.close')}
            </button>
          ) : null}
        </div>
      </div>
      <p className="lead">{t('vec.intro')}</p>
      <p className="caption">{t('vec.persisted')}</p>
      {!isPersisted() ? (
        <p className="state state-error" role="alert" data-testid="vec-persist-fail">
          {t('vec.persistFail')}
        </p>
      ) : null}

      <ul className="vec-list" aria-label={t('vec.title')}>
        <Card
          id="builtin"
          selected={settings.method === 'builtin'}
          name={t('vec.m.builtin.name')}
          badges={[t('vec.badge.default'), t('vec.badge.local')]}
          desc={t('vec.m.builtin.desc')}
          actions={
            <button type="button" className="btn btn-primary" disabled={settings.method === 'builtin'} onClick={() => use('builtin')} data-testid="vec-use-builtin">
              {settings.method === 'builtin' ? t('vec.selected') : t('vec.use')}
            </button>
          }
        >
          <dl className="vec-facts">
            <Fact label={t('vec.fact.where')}>{t('vec.m.builtin.where')}</Fact>
            <Fact label={t('vec.fact.network')}>{t('vec.m.builtin.network')}</Fact>
            <Fact label={t('vec.fact.license')}>{t('vec.m.builtin.license')}</Fact>
            <Fact label={t('vec.fact.size')}>{t('vec.m.builtin.size')}</Fact>
            <Fact label={t('vec.fact.hardware')}>{t('vec.m.builtin.hardware')}</Fact>
          </dl>
        </Card>

        <Card
          id="tracer"
          selected={settings.method === 'tracer'}
          name={t('vec.m.tracer.name')}
          badges={[t('vec.badge.optional'), t('vec.badge.local')]}
          desc={t('vec.m.tracer.desc')}
          actions={
            <button type="button" className="btn btn-primary" disabled={settings.method === 'tracer'} onClick={() => use('tracer')} data-testid="vec-use-tracer">
              {settings.method === 'tracer' ? t('vec.selected') : t('vec.use')}
            </button>
          }
        >
          <dl className="vec-facts">
            <Fact label={t('vec.fact.where')}>{t('vec.m.tracer.where')}</Fact>
            <Fact label={t('vec.fact.network')}>{t('vec.m.tracer.network')}</Fact>
            <Fact label={t('vec.fact.license')}>{t('vec.m.tracer.license')}</Fact>
            <Fact label={t('vec.fact.size')}>{t('vec.m.tracer.size', { kb: TRACER_APPROX_KB })}</Fact>
            <Fact label={t('vec.fact.hardware')}>{t('vec.m.tracer.hardware', { px: TRACE_LONG_EDGE })}</Fact>
            <Fact label={t('vec.fact.source')}>
              <ExtLink href={LINKS.imagetracerjs}>imagetracerjs</ExtLink>
            </Fact>
          </dl>
          <div className="vec-config">
            <NumberField label={t('vec.m.tracer.colors')} value={settings.tracer.colors} min={2} max={64} step={1} testId="vec-tracer-colors" onCommit={(n) => updateSettings((s) => ({ ...s, tracer: { ...s.tracer, colors: n } }))} />
            <label className="field">
              <span>{t('vec.m.tracer.detail')}</span>
              <select
                value={settings.tracer.detail}
                data-testid="vec-tracer-detail"
                onChange={(e) => {
                  const v = e.target.value as TracerDetail
                  if (TRACER_DETAILS.includes(v)) updateSettings((s) => ({ ...s, tracer: { ...s.tracer, detail: v } }))
                }}
              >
                {TRACER_DETAILS.map((d) => (
                  <option key={d} value={d}>
                    {t(`vec.m.tracer.detail.${d}` as const)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="caption">{t('vec.m.tracer.note')}</p>
        </Card>

        <EndpointCard t={t} settings={settings} {...(fetchImpl ? { fetchImpl } : {})} />

        <Card id="cli" name={t('vec.m.cli.name')} badges={[t('vec.badge.optional'), t('vec.guideOnly')]} desc={t('vec.m.cli.desc')}>
          <p>{t('vec.m.cli.vtracer')}</p>
          <CodeBlock code={CMD_VTRACER} label="VTracer" t={t} />
          <p>{t('vec.m.cli.potrace')}</p>
          <CodeBlock code={CMD_POTRACE} label="Potrace" t={t} />
          <p className="caption">{t('vec.m.cli.licenseNote')}</p>
          <p className="caption">
            <ExtLink href={LINKS.vtracer}>{t('vec.m.cli.linkVtracer')}</ExtLink>
            {' · '}
            <ExtLink href={LINKS.potrace}>{t('vec.m.cli.linkPotrace')}</ExtLink>
            {' · '}
            {t('vec.m.cli.upload')}
          </p>
        </Card>
      </ul>
    </section>
  )
}
