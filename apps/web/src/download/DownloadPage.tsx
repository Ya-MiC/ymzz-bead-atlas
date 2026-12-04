import { useEffect, useMemo, useState } from 'react'
import { htmlLang, isLocale, LOCALES, LOCALE_NAMES, makeT, useLocale, type T } from '../i18n/index.ts'
import { updateSettings, useSettings } from '../engine/vectorize/store.ts'
import { appCmd, ASSETS, CMD, COMMERCIAL_URL, LICENSE_URL, REPO } from './links.ts'

type CopyState = 'idle' | 'ok' | 'fail'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 舊瀏覽器或非安全來源：退回選取＋execCommand
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }
}

function CopyBlock({ label, text, t, id, multiline = false }: { label: string; text: string; t: T; id: string; multiline?: boolean }) {
  const [state, setState] = useState<CopyState>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const h = window.setTimeout(() => setState('idle'), 2000)
    return () => window.clearTimeout(h)
  }, [state])
  return (
    <div className="dl-copy">
      <div className="dl-copy-head">
        <span className="caption" id={`${id}-label`}>
          {label}
        </span>
        <button
          type="button"
          className="btn btn-sm"
          aria-describedby={`${id}-label`}
          data-testid={`copy-${id}`}
          onClick={() => void copyText(text).then((ok) => setState(ok ? 'ok' : 'fail'))}
        >
          {state === 'ok' ? t('dl.copied') : t('dl.copy')}
        </button>
      </div>
      <pre className={multiline ? 'dl-code dl-code-wrap' : 'dl-code'} data-testid={`code-${id}`} aria-labelledby={`${id}-label`}>
        <code>{text}</code>
      </pre>
      <span className="caption dl-copy-status" role="status" aria-live="polite">
        {state === 'fail' ? t('dl.copyFail') : ''}
      </span>
    </div>
  )
}

export function DownloadPage() {
  useSettings() // 讀出本機記住的語言（和首頁共用同一份設定）
  const locale = useLocale()
  const t = useMemo(() => makeT(locale), [locale])
  const app = useMemo(() => appCmd(), [])
  useEffect(() => {
    document.title = t('dl.pageTitle')
    document.documentElement.lang = htmlLang(locale)
  }, [t, locale])

  return (
    <div className="page">
      <a className="skip-link" href="#main">
        {t('nav.skip')}
      </a>
      <header className="site-header">
        <a className="brand" href="./" aria-label={t('app.name')}>
          <img src="./favicon.svg" alt="" width="28" height="28" />
          <span>{t('app.name')}</span>
        </a>
        <nav className="header-actions" aria-label={t('app.name')}>
          <a className="nav-link" href="./">
            {t('dl.back')}
          </a>
          <label className="lang-switch">
            <span className="visually-hidden">{t('nav.lang')}</span>
            <select
              value={locale}
              data-testid="app-lang"
              aria-label={t('nav.lang')}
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
        </nav>
      </header>

      <main id="main" className="dl">
        <section className="dl-hero" aria-labelledby="dl-title">
          <h1 id="dl-title">{t('dl.title')}</h1>
          <p className="lead">{t('dl.lead')}</p>
          <div className="actions">
            <a className="btn" href="./">
              {t('dl.web')}
            </a>
          </div>
        </section>

        <section className="panel" id="packaged" aria-labelledby="m1-title">
          <h2 id="m1-title">{t('dl.m1.title')}</h2>
          <p>{t('dl.m1.body')}</p>
          <div className="actions">
            <a className="btn btn-primary" href={ASSETS.setup} data-testid="dl-setup">
              {t('dl.m1.setup')}
            </a>
            <a className="btn" href={ASSETS.zip} data-testid="dl-zip">
              {t('dl.m1.zip')}
            </a>
            <a className="btn" href={ASSETS.sums} data-testid="dl-sums">
              {t('dl.m1.sums')}
            </a>
          </div>
          <p className="caption">{t('dl.m1.note')}</p>
          <h3>{t('dl.m1.cmdTitle')}</h3>
          <p>{t('dl.m1.cmdBody')}</p>
          <CopyBlock id="ps-app" label={t('dl.m2.win')} text={app.win} t={t} />
          <CopyBlock id="ps-app-setup" label={t('dl.m1.cmdSetup')} text={app.setup} t={t} />
          <details className="guide">
            <summary>{t('dl.m1.verifyTitle')}</summary>
            <div className="guide-body">
              <p>{t('dl.m1.verifyBody')}</p>
              <CopyBlock id="ps-app-verify" label={t('dl.m2.win')} text={app.verify} t={t} multiline />
              <CopyBlock id="ps-app-un" label={t('dl.m2.uninstall')} text={app.uninstall} t={t} />
            </div>
          </details>
        </section>

        <section className="panel" id="command" aria-labelledby="m2-title">
          <h2 id="m2-title">{t('dl.m2.title')}</h2>
          <p>{t('dl.m2.body')}</p>
          <CopyBlock id="ps" label={t('dl.m2.win')} text={CMD.win} t={t} />
          <CopyBlock id="sh" label={t('dl.m2.unix')} text={CMD.unix} t={t} />
          <p className="caption">{t('dl.m2.note')}</p>
          <details className="guide">
            <summary>{t('dl.m2.uninstall')}</summary>
            <div className="guide-body">
              <CopyBlock id="ps-un" label={t('dl.m2.win')} text={CMD.winUninstall} t={t} />
              <CopyBlock id="sh-un" label={t('dl.m2.unix')} text={CMD.unixUninstall} t={t} />
            </div>
          </details>
        </section>

        <section className="panel" id="npm" aria-labelledby="m3-title">
          <h2 id="m3-title">{t('dl.m3.title')}</h2>
          <p>{t('dl.m3.body')}</p>
          <CopyBlock id="npm" label={t('dl.m3.npm')} text={CMD.npm} t={t} />
          <CopyBlock id="pnpm" label={t('dl.m3.pnpm')} text={CMD.pnpm} t={t} />
          <CopyBlock id="start" label={t('dl.m3.start')} text={CMD.start} t={t} />
          <p className="caption">{t('dl.m3.note')}</p>
          <h3>{t('dl.ai.title')}</h3>
          <p>{t('dl.ai.body')}</p>
          <CopyBlock id="prompt" label={t('dl.ai.title')} text={t('dl.ai.prompt')} t={t} multiline />
        </section>

        <section className="panel" id="requirements" aria-labelledby="req-title">
          <h2 id="req-title">{t('dl.req.title')}</h2>
          <ul className="dl-list">
            {(['dl.req.1', 'dl.req.2', 'dl.req.3', 'dl.req.4'] as const).map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </section>

        <section className="panel" id="license" aria-labelledby="lic-title">
          <h2 id="lic-title">{t('dl.lic.title')}</h2>
          <p>{t('dl.lic.body')}</p>
          <p>{t('dl.lic.commercial')}</p>
          <div className="actions">
            <a className="btn btn-primary" href={COMMERCIAL_URL} target="_blank" rel="noreferrer noopener" data-testid="dl-commercial">
              {t('dl.lic.link')}
            </a>
            <a className="btn" href={LICENSE_URL} target="_blank" rel="noreferrer noopener">
              {t('dl.lic.agpl')}
            </a>
          </div>
          <p className="caption">{t('dl.lic.old')}</p>
        </section>

        <section className="panel" id="faq" aria-labelledby="faq-title">
          <h2 id="faq-title">{t('dl.faq.title')}</h2>
          {(['1', '2', '3', '4', '5'] as const).map((n) => (
            <details key={n} className="guide">
              <summary>{t(`dl.faq.q${n}`)}</summary>
              <div className="guide-body">
                <p>{t(`dl.faq.a${n}`)}</p>
              </div>
            </details>
          ))}
        </section>
      </main>

      <footer className="site-footer">
        <span>{t('app.name')} · 晏铭湛箴</span>
        <span>
          <a href={REPO} target="_blank" rel="noreferrer noopener">
            {t('footer.license')}
          </a>
        </span>
        <span className="caption">{t('footer.trademark')}</span>
      </footer>
    </div>
  )
}
