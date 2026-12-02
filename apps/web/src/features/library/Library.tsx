import { useCallback, useEffect, useState } from 'react'
import { storageEstimate, type ProjectSummary } from '@ymzz/bead-local-vault'
import { getVault } from './vaultClient.ts'
import { brandById } from '../../engine/palettes.ts'
import { makeT, useLocale } from '../../i18n/index.ts'

interface Props {
  onOpen: (id: string) => void
  /** 匯入 .byproj 的按鈕（BY-011） */
  importSlot?: React.ReactNode
  /** 變動時 +1 讓列表重新整理 */
  refreshKey?: number
}

const fmts = new Map<string, Intl.DateTimeFormat>()
const fmtFor = (l: string) => {
  let f = fmts.get(l)
  if (!f) fmts.set(l, (f = new Intl.DateTimeFormat(l === 'en' ? 'en' : l === 'zh-Hant' ? 'zh-TW' : 'zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })))
  return f
}

function brandName(id: string): string {
  try {
    return brandById(id).name
  } catch {
    return id
  }
}

export function Library({ onOpen, importSlot, refreshKey = 0 }: Props) {
  const [items, setItems] = useState<ProjectSummary[] | null>(null)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const locale = useLocale()
  const t = makeT(locale)
  const [usage, setUsage] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      const vault = await getVault()
      setItems(await vault.listProjects())
      setError('')
      const est = await storageEstimate().catch(() => null)
      if (est && est.quota) setUsage(est.usage)
    } catch (e) {
      setItems([])
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  const remove = async (id: string) => {
    try {
      await (await getVault()).deleteProject(id)
      setConfirming(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="create">
      <p className="caption">
        {t('lib.note')}{usage !== null ? ' ' + t('lib.used', { mb: (usage / 1024 / 1024).toFixed(1) }) : ''}
      </p>
      {importSlot}
      {error ? (
        <p className="state state-error" role="alert">
          {error}
        </p>
      ) : null}
      {items === null ? (
        <p className="state" role="status">
          {t('lib.loading')}
        </p>
      ) : items.length === 0 ? (
        <>
          <p className="state">{t('lib.empty')}</p>
          <p className="caption">{t('library.empty')}</p>
        </>
      ) : (
        <ul className="library" aria-label={t('nav.library')}>
          {items.map((p) => (
            <li key={p.id} className="library-item">
              <div className="meta">
                <strong>{p.title}</strong>
                <span className="caption">
                  {t('lib.meta', { brands: p.brandIds.map(brandName).join(locale === 'en' ? ', ' : '、'), w: p.gridWidth, h: p.gridHeight, n: p.beadCount, at: fmtFor(locale).format(new Date(p.updatedAt)) })}
                </span>
              </div>
              <button type="button" className="btn" onClick={() => onOpen(p.id)}>
                {t('lib.open')}
              </button>
              {confirming === p.id ? (
                <>
                  <button type="button" className="btn btn-danger" onClick={() => void remove(p.id)}>
                    {t('lib.confirm')}
                  </button>
                  <button type="button" className="btn" onClick={() => setConfirming(null)}>
                    {t('lib.keep')}
                  </button>
                </>
              ) : (
                <button type="button" className="btn" onClick={() => setConfirming(p.id)} aria-label={t('lib.deleteLabel', { title: p.title })}>
                  {t('lib.delete')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
