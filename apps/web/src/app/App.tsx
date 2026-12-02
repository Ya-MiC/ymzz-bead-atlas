import { useCallback, useEffect, useRef, useState } from 'react'
import { exportByproj, VaultError } from '@ymzz/bead-local-vault'
import { ImportButton } from '../features/library/ImportButton.tsx'
import { downloadBlob, safeFilename } from '../features/project/download.ts'
import { ExportPanel, type ExportRequest } from '../features/export/ExportPanel.tsx'
import { buildCsv, buildJson, renderPng, type PatternSnapshot } from '../features/export/formats.ts'
import { paletteIdFor } from '../features/project/session.ts'
import { SamplePattern } from '../features/sample/SamplePattern.tsx'
import { CreatePanel, type CreateResult } from '../features/create/CreatePanel.tsx'
import { EditorView } from '../features/editor/EditorView.tsx'
import { Library } from '../features/library/Library.tsx'
import { getVault } from '../features/library/vaultClient.ts'
import { fromProject, newSession, toProject, type Session } from '../features/project/session.ts'
import { brandById } from '../engine/palettes.ts'
import { VectorizePanel } from '../features/settings/VectorizePanel.tsx'
import { makeT, useLocale } from '../i18n/index.ts'
import { useSettings } from '../engine/vectorize/store.ts'
import { activeEndpointHost } from '../engine/vectorize/endpoint.ts'

const upcoming = [
  { title: '多品牌材料', body: '一件作品分成几个部件，每个部件选自己的品牌和珠径。' },
  { title: '导出图纸', body: '导出 PNG 图纸、CSV 材料表，打印出来照着拼。' },
  { title: '熨烫效果', body: '按熨烫程度预览成品的样子，提前知道颜色和孔洞会怎么变。' },
]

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
  const locale = useLocale()
  const t = makeT(locale)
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
  const dirty = session !== null && (revDirty || (title.trim() || '未命名作品') !== session.title)

  const doSave = useCallback(async () => {
    if (!session) return
    setSave({ kind: 'saving' })
    try {
      const vault = await getVault()
      const nextTitle = title.trim() || '未命名作品'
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
  }, [session, title])

  const doExport = useCallback(
    async (req: ExportRequest) => {
      if (!session) return
      setExportError('')
      try {
        const nextTitle = title.trim() || '未命名作品'
        if (req.format !== 'byproj') {
          const brand = brandById(session.brandId)
          const snap: PatternSnapshot = {
            title: nextTitle,
            brand: { id: brand.id, name: brand.name, beadDiameterMm: brand.bead_mm },
            paletteId: paletteIdFor(brand.id),
            width: session.editor.width,
            height: session.editor.height,
            cells: session.editor.getCells(),
            materials: session.editor.counts(),
            palette: new Map(session.palette.map((p) => [p.code, p])),
          }
          if (req.format === 'csv') downloadBlob(new Blob([buildCsv(snap)], { type: 'text/csv;charset=utf-8' }), safeFilename(nextTitle, 'csv'))
          else if (req.format === 'json') downloadBlob(new Blob([JSON.stringify(buildJson(snap), null, 2) + '\n'], { type: 'application/json' }), safeFilename(nextTitle, 'json'))
          else downloadBlob(await renderPng(snap, getComputedStyle(document.body).fontFamily), safeFilename(nextTitle, 'png'))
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
    [session, title],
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

  const close = () => {
    if (dirty && !window.confirm('还有没保存的修改，确定离开吗？')) return
    setSession(null)
  }

  const saveText =
    save.kind === 'saving' ? '正在保存…' : save.kind === 'saved' && !dirty ? `已保存 ${save.at}` : dirty ? '有未保存的修改' : session?.savedUpdatedAt ? '已保存' : ''

  return (
    <div className="page">
      <header className="site-header">
        <a className="brand" href="./">
          Beads, Yours
        </a>
        <span className="header-actions">
          {session ? null : (
            <button type="button" className="btn" aria-expanded={vecOpen} aria-controls="vectorize" onClick={() => setVecOpen((o) => !o)} data-testid="vec-open">
              {t('vec.open')}
            </button>
          )}
          <span className="chip">0.1.1 开发版</span>
        </span>
      </header>

      <main id="main">
        {session ? (
          <section className="panel" aria-label="编辑作品">
            <div className="panel-head">
              <input
                className="title-input"
                aria-label="作品名称"
                maxLength={80}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                }}
              />
              <button type="button" className="btn" onClick={close}>
                返回
              </button>
            </div>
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
                  <button type="button" className="btn" aria-expanded={exportOpen} onClick={() => setExportOpen((o) => !o)}>
                    导出
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => void doSave()} disabled={save.kind === 'saving'} title="保存（Ctrl+S）">
                    保存
                  </button>
                </>
              }
            />
            {save.kind === 'error' ? (
              <p className="state state-error" role="alert">
                没有保存：{save.message}
              </p>
            ) : null}
            {exportOpen ? (
              <ExportPanel hasSource={pendingSource.current !== null || Boolean(session.sourceAssetId)} onExport={doExport} onClose={() => setExportOpen(false)} />
            ) : null}
            {exportError ? (
              <p className="state state-error" role="alert">
                没有导出：{exportError}
              </p>
            ) : null}
          </section>
        ) : (
          <>
            {vecOpen ? <VectorizePanel onClose={() => setVecOpen(false)} /> : null}
            <section className="hero" aria-labelledby="hero-title">
              <h1 id="hero-title">把灵感拼成真的作品</h1>
              <p className="lead">从一张图片开始，得到能照着拼的图纸、清楚的材料表，作品留在你自己手里。</p>
            </section>

            <section id="create" className="panel" aria-labelledby="create-title">
              <h2 id="create-title">从图片开始</h2>
              <CreatePanel
                onCreated={onCreated}
                onOpenVectorize={() => {
                  setVecOpen(true)
                  requestAnimationFrame(() => document.getElementById('vectorize')?.scrollIntoView({ block: 'start' }))
                }}
              />
            </section>

            <section id="library" className="panel" aria-labelledby="library-title">
              <h2 id="library-title">我的作品</h2>
              {openError ? (
                <p className="state state-error" role="alert">
                  打不开：{openError}
                </p>
              ) : null}
              <Library onOpen={(id) => void onOpenSaved(id)} refreshKey={libraryKey} importSlot={<ImportButton onImported={() => setLibraryKey((k) => k + 1)} />} />
            </section>

            <section id="sample" className="panel" aria-labelledby="sample-title">
              <h2 id="sample-title">示例图纸</h2>
              <SamplePattern />
            </section>

            <section className="upcoming" aria-labelledby="upcoming-title">
              <h2 id="upcoming-title">即将提供</h2>
              <ul className="cards">
                {upcoming.map((item) => (
                  <li key={item.title} className="card">
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        <p className="privacy">你的图片只在本浏览器里处理，本网站不会把图片发送到任何服务器。作品保存在你的设备上，可随时导出或删除。{endpointHost ? ` ${t('vec.privacyNote', { host: endpointHost })}` : ''}</p>
      </main>

      <footer className="site-footer">
        <span>Beads, Yours · 晏铭湛箴</span>
        <span>开源：MIT</span>
        <span className="caption">MARD、Hama、Perler、Artkal 等为各自权利人的商标，这里只用来标明色号相容，与这些品牌无关。色值是屏幕参考值。</span>
      </footer>
    </div>
  )
}
