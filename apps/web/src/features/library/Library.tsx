import { useCallback, useEffect, useState } from 'react'
import { storageEstimate, type ProjectSummary } from '@ymzz/bead-local-vault'
import { getVault } from './vaultClient.ts'
import { brandById } from '../../engine/palettes.ts'

interface Props {
  onOpen: (id: string) => void
  /** 匯入 .byproj 的按鈕（BY-011） */
  importSlot?: React.ReactNode
  /** 變動時 +1 讓列表重新整理 */
  refreshKey?: number
}

const fmt = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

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
  const [usage, setUsage] = useState('')

  const load = useCallback(async () => {
    try {
      const vault = await getVault()
      setItems(await vault.listProjects())
      setError('')
      const est = await storageEstimate().catch(() => null)
      if (est && est.quota) setUsage(`已用 ${(est.usage / 1024 / 1024).toFixed(1)} MB`)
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
        作品保存在这个浏览器里。清除浏览器的网站数据时，没导出的作品会一起删除，请定期导出备份。{usage ? ` ${usage}。` : ''}
      </p>
      {importSlot}
      {error ? (
        <p className="state state-error" role="alert">
          {error}
        </p>
      ) : null}
      {items === null ? (
        <p className="state" role="status">
          正在读取作品库…
        </p>
      ) : items.length === 0 ? (
        <p className="state">还没有保存的作品。</p>
      ) : (
        <ul className="library" aria-label="我的作品">
          {items.map((p) => (
            <li key={p.id} className="library-item">
              <div className="meta">
                <strong>{p.title}</strong>
                <span className="caption">
                  {p.brandIds.map(brandName).join('、')} · {p.gridWidth}×{p.gridHeight} 格 · <span className="num">{p.beadCount}</span> 颗 · {fmt.format(new Date(p.updatedAt))}
                </span>
              </div>
              <button type="button" className="btn" onClick={() => onOpen(p.id)}>
                打开
              </button>
              {confirming === p.id ? (
                <>
                  <button type="button" className="btn btn-danger" onClick={() => void remove(p.id)}>
                    确认删除
                  </button>
                  <button type="button" className="btn" onClick={() => setConfirming(null)}>
                    保留
                  </button>
                </>
              ) : (
                <button type="button" className="btn" onClick={() => setConfirming(p.id)} aria-label={`删除 ${p.title}`}>
                  删除
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
