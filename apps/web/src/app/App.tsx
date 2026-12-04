import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { exportByproj, VaultError } from '@ymzz/bead-local-vault'
import { ImportButton } from '../features/library/ImportButton.tsx'
import { downloadBlob, safeFilename } from '../features/project/download.ts'
import { ExportPanel, type ExportRequest } from '../features/export/ExportPanel.tsx'
import { EditorNext } from './EditorNext.tsx'
import { buildCsv, buildJson, renderPng, type PatternSnapshot } from '../features/export/formats.ts'
import { paletteIdFor } from '../features/project/session.ts'
import { CreatePanel, type CreateResult } from '../features/create/CreatePanel.tsx'
import { EditorView } from '../features/editor/EditorView.tsx'
import { Library } from '../features/library/Library.tsx'
import { getVault } from '../features/library/vaultClient.ts'
import { fromProject, newSession, toProject, type Session } from '../features/project/session.ts'
import { brandById } from '../engine/palettes.ts'
import { VectorizePanel } from '../features/settings/VectorizePanel.tsx'
import { htmlLang, LOCALES, LOCALE_NAMES, isLocale, makeT, useLocale } from '../i18n/index.ts'
import { updateSettings } from '../engine/vectorize/store.ts'
import { renderPrintPdf } from '../features/print/render.ts'
import { shoppingListText } from '../features/print/sheets.ts'
import { MINI_BOARDS, type ExportFormat } from '../features/export/ExportPanel.tsx'
import { ServiceSection } from './ServiceSection.tsx'
import { Hero } from './Hero.tsx'
import { useSettings } from '../engine/vectorize/store.ts'
import { activeEndpointHost } from '../engine/vectorize/endpoint.ts'
import { COMMERCIAL_URL, COPYRIGHT_URL, REPO } from '../download/links.ts'

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; at: string } | { kind: 'error'; message: string }

export function sessionFromResult({ file, result }: CreateResult): Session {
  return newSession({
    title: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || '未命名作品',
    brandId: result.brandId,
    width: result.width,
    height: result.height,
    cells: result.cells,
    palette: result.palette,
  })
}

const timeFmt = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' })

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [title, setTitle] = useState('')
  const [revDirty, setRevDirty] = useState(false)
  const [save, setSave] = useState<SaveState>({ kind: 'idle' })
  const [libraryKey, setLibraryKey] = useState(0)
  const [openError, setOpenError] = useState('')
  const [exportError, setExportError] = useState('')
  const [exportOpen, setExportOpen] = useState(false)
  const [vecOpen, setVecOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf')
  const [exportKey, setExportKey] = useState(0)
  const [sampleRequest, setSampleRequest] = useState(0)
  const locale = useLocale()
  const t = useMemo(() => makeT(locale), [locale])
  const vecSettings = useSettings()
  const endpointHost = activeEndpointHost(vecSettings.method, vecSettings.endpoint)
  const pendingSource = useRef<Blob | null>(null)
  const savedRevision = useRef(0)

  const open = useCallback((s: Session, source: Blob | null, isNew: boolean) => {
    pendingSource.current = source
    savedRevision.current = 0
    setSession(s)
    setTitle(s.title)
    setRevDirty(isNew)
    setSave({ kind: 'idle' })
    setExportError('')
    setExportOpen(false)
  }, [])

  const onCreated = useCallback((r: CreateResult) => open(sessionFromResult(r), r.file, true), [open])

  const onOpenSaved = useCallback(
    async (id: string) => {
      setOpenError('')
      try {
        const project = await (await getVault()).getProject(id)
        open(await fromProject(project), null, false)
      } catch (e) {
        setOpenError(e instanceof Error ? e.message : String(e))
      }
    },
    [open],
  )

  const onRevision = useCallback((rev: number) => setRevDirty(rev !== savedRevision.current || pendingSource.current !== null), [])
  const dirty = session !== null && (revDirty || (title.trim() || t('editor.untitled')) !== session.title)

  const doSave = useCallback(async () => {
    if (!session) return
    setSave({ kind: 'saving' })
    try {
      const vault = await getVault()
      const nextTitle = title.trim() || t('editor.untitled')
      if (pendingSource.current && !session.sourceAssetId) {
        session.sourceAssetId = await vault.putAsset(session.projectId, pendingSource.current)
        pendingSource.current = null
      }
      const opts = session.savedUpdatedAt ? { expectedUpdatedAt: session.savedUpdatedAt } : {}
      const saved = await vault.saveProject(toProject({ ...session, title: nextTitle }), opts)
      session.savedUpdatedAt = saved.updatedAt
      session.title = nextTitle
      setTitle(nextTitle)
      savedRevision.current = session.editor.history().revision
      setRevDirty(false)
      setSave({ kind: 'saved', at: timeFmt.format(new Date(saved.updatedAt)) })
      setLibraryKey((k) => k + 1)
    } catch (e) {
      setSave({ kind: 'error', message: e instanceof VaultError || e instanceof Error ? e.message : String(e) })
    }
  }, [session, title, t])

  const snapshot = useCallback((): PatternSnapshot | null => {
    if (!session) return null
    const brand = brandById(session.brandId)
    return {
      title: title.trim() || t('editor.untitled'),
      brand: { id: brand.id, name: brand.name, beadDiameterMm: brand.bead_mm },
      paletteId: paletteIdFor(brand.id),
      width: session.editor.width,
      height: session.editor.height,
      cells: session.editor.getCells(),
      materials: session.editor.counts(),
      palette: new Map(session.palette.map((p) => [p.code, p])),
    }
  }, [session, title, t])

  const listText = useCallback(() => {
    const snap = snapshot()
    if (!snap) return ''
    return shoppingListText({
      title: snap.title,
      brand: snap.brand.name,
      width: snap.width,
      height: snap.height,
      materials: snap.materials,
      names: new Map([...snap.palette].map(([k, v]) => [k, v.name])),
      labels: { header: t('list.header'), line: t('list.line'), total: t('list.total'), note: t('list.note') },
    })
  }, [snapshot, t])

  const doExport = useCallback(
    async (req: ExportRequest) => {
      if (!session) return
      setExportError('')
      try {
        const nextTitle = title.trim() || t('editor.untitled')
        if (req.format !== 'byproj') {
          const snap = snapshot()!
          const font = getComputedStyle(document.body).fontFamily
          if (req.format === 'pdf') {
            const board = req.board ?? 29
            const beadMm = MINI_BOARDS.includes(board) ? 2.6 : snap.brand.beadDiameterMm
            const pdf = await renderPrintPdf(snap, { board, font, beadMm, t: (k, v) => t(k as Parameters<typeof t>[0], v) })
            downloadBlob(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), safeFilename(nextTitle, 'pdf'))
          } else if (req.format === 'list') downloadBlob(new Blob(['\ufeff' + listText()], { type: 'text/plain;charset=utf-8' }), safeFilename(nextTitle, 'txt'))
          else if (req.format === 'csv') downloadBlob(new Blob([buildCsv(snap)], { type: 'text/csv;charset=utf-8' }), safeFilename(nextTitle, 'csv'))
          else if (req.format === 'json') downloadBlob(new Blob([JSON.stringify(buildJson(snap), null, 2) + '\n'], { type: 'application/json' }), safeFilename(nextTitle, 'json'))
          else downloadBlob(await renderPng(snap, font), safeFilename(nextTitle, 'png'))
          return
        }
        const assets: Array<{ id: string; type: string; data: Uint8Array }> = []
        if (req.includeSource) {
          const source = pendingSource.current
          if (source && /^image\/(png|jpeg|webp|gif)$/.test(source.type)) assets.push({ id: 'source', type: source.type, data: new Uint8Array(await source.arrayBuffer()) })
          else if (session.sourceAssetId) {
            const rec = await (await getVault()).getAsset(session.sourceAssetId)
            if (rec) assets.push({ id: rec.id, type: rec.type, data: new Uint8Array(await rec.blob.arrayBuffer()) })
          }
        }
        // 不含原圖時，專案檔裡也不留原圖的 id
        const { sourceAssetId: _omit, ...rest } = session
        const project = toProject({ ...rest, title: nextTitle, ...(assets[0] ? { sourceAssetId: assets[0].id } : {}) })
        project.updatedAt = new Date().toISOString()
        const zip = await exportByproj(project, assets, 'Beads, Yours 0.1.1')
        downloadBlob(new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), safeFilename(nextTitle, 'byproj'))
      } catch (e) {
        setExportError(e instanceof Error ? e.message : String(e))
      }
    },
    [session, title, t, snapshot, listText],
  )

  // Ctrl/⌘+S 保存；有未保存改動時離開頁面先提醒
  useEffect(() => {
    if (!session) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void doSave()
      }
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [session, dirty, doSave])

  // 語言：整頁 lang 與標題跟著切換
  useEffect(() => {
    document.documentElement.lang = htmlLang(locale)
    document.title = `${t('app.name')} — ${t('hero.title')}`
  }, [locale, t])

  const close = () => {
    if (dirty && !window.confirm(t('editor.leave'))) return
    setSession(null)
  }

  const openExport = (f: ExportFormat) => {
    setExportFormat(f)
    setExportOpen(true)
    setExportKey((k) => k + 1)
  }

  const startUpload = () => {
    setSession(null)
    requestAnimationFrame(() => {
      document.getElementById('create')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
      document.getElementById('photo-input')?.click()
    })
  }
  const startSample = () => {
    setSampleRequest((n) => n + 1)
    requestAnimationFrame(() => document.getElementById('create')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }

  const saveText =
    save.kind === 'saving' ? t('editor.saving') : save.kind === 'saved' && !dirty ? t('editor.saved', { at: save.at }) : dirty ? t('editor.dirty') : session?.savedUpdatedAt ? t('editor.savedPlain') : ''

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
          {session ? null : (
            <>
              <a className="nav-link" href="#create">
                {t('nav.create')}
              </a>
              <a className="nav-link" href="#library">
                {t('nav.library')}
              </a>
            </>
          )}
          <a className="nav-link" href="#service">
            {t('nav.service')}
          </a>
          <a className="nav-link" href="./download.html" data-testid="nav-download">
            {t('nav.download')}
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

      <main id="main">
        {session ? (
          <section className="panel" aria-label={t('editor.section')}>
            <div className="panel-head">
              <input
                className="title-input"
                aria-label={t('editor.title')}
                maxLength={80}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                }}
              />
              <button type="button" className="btn" onClick={close}>
                {t('editor.back')}
              </button>
            </div>
            <EditorNext onPrint={() => openExport('pdf')} getList={listText} />
            <EditorView
              editor={session.editor}
              palette={session.palette}
              brandLabel={brandById(session.brandId).name}
              onRevision={onRevision}
              actions={
                <>
                  <span className="caption" role="status" aria-live="polite" data-testid="save-status">
                    {saveText}
                  </span>
                  <button type="button" className="btn" aria-expanded={exportOpen} onClick={() => (exportOpen ? setExportOpen(false) : openExport('pdf'))}>
                    {t('editor.export')}
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => void doSave()} disabled={save.kind === 'saving'} title={t('editor.saveTitle')}>
                    {t('editor.save')}
                  </button>
                </>
              }
            />
            {save.kind === 'error' ? (
              <p className="state state-error" role="alert">
                {t('editor.saveErr', { reason: save.message })}
              </p>
            ) : null}
            {exportOpen ? (
              <ExportPanel
                key={exportKey}
                initialFormat={exportFormat}
                width={session.editor.width}
                height={session.editor.height}
                beadMm={brandById(session.brandId).bead_mm}
                hasSource={pendingSource.current !== null || Boolean(session.sourceAssetId)}
                onExport={doExport}
                onClose={() => setExportOpen(false)}
              />
            ) : null}
            {exportError ? (
              <p className="state state-error" role="alert">
                {t('editor.exportErr', { reason: exportError })}
              </p>
            ) : null}
          </section>
        ) : (
          <>
            <Hero onUpload={startUpload} onSample={startSample} />
            {vecOpen ? <VectorizePanel onClose={() => setVecOpen(false)} /> : null}

            <section id="create" className="panel" aria-labelledby="create-title">
              <h2 id="create-title">{t('create.title')}</h2>
              <CreatePanel
                onCreated={onCreated}
                sampleRequest={sampleRequest}
                onOpenVectorize={() => {
                  setVecOpen(true)
                  requestAnimationFrame(() => document.getElementById('vectorize')?.scrollIntoView({ block: 'start' }))
                }}
              />
            </section>

            <section id="library" className="panel" aria-labelledby="library-title">
              <h2 id="library-title">{t('nav.library')}</h2>
              {openError ? (
                <p className="state state-error" role="alert">
                  {t('editor.openErr', { reason: openError })}
                </p>
              ) : null}
              <Library onOpen={(id) => void onOpenSaved(id)} refreshKey={libraryKey} importSlot={<ImportButton onImported={() => setLibraryKey((k) => k + 1)} />} />
            </section>
          </>
        )}

        <ServiceSection />

        <p className="privacy">
          {t('privacy')}
          {endpointHost ? ` ${t('vec.privacyNote', { host: endpointHost })}` : ''}
        </p>
      </main>

      <footer className="site-footer">
        <span>{t('app.name')} · 晏铭湛箴</span>
        <span>
          <a href={REPO} target="_blank" rel="noreferrer noopener">
            {t('footer.license')}
          </a>
          {' · '}
          <a href={COMMERCIAL_URL} target="_blank" rel="noreferrer noopener" data-testid="footer-commercial">
            {t('footer.commercial')}
          </a>
          {' · '}
          <a href={COPYRIGHT_URL} target="_blank" rel="noreferrer noopener" data-testid="footer-copyright">
            {t('footer.copyright')}
          </a>
          {' · '}
          <button type="button" className="link-btn" aria-expanded={vecOpen} aria-controls="vectorize" onClick={() => setVecOpen((o) => !o)} data-testid="vec-open" hidden={Boolean(session)}>
            {t('vec.open')}
          </button>
        </span>
        <span className="caption">{t('footer.trademark')}</span>
      </footer>
    </div>
  )
}
