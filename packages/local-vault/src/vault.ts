import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { parseProject, serializeProject, type BeadProject } from '@ymzz/bead-domain'

export const VAULT_DB = 'beads-yours'
export const VAULT_VERSION = 1

export interface ProjectSummary {
  id: string
  title: string
  updatedAt: string
  gridWidth: number
  gridHeight: number
  beadCount: number
  brandIds: string[]
  sourceAssetId?: string
}

interface ProjectRecord extends ProjectSummary {
  /** serializeProject 的輸出；讀取時一律經過 parseProject（遷移＋驗證），壞資料不會進編輯器 */
  json: string
}

export interface AssetRecord {
  id: string
  projectId: string
  type: string
  bytes: number
  createdAt: string
  blob: Blob
}

interface VaultSchema extends DBSchema {
  projects: { key: string; value: ProjectRecord; indexes: { updatedAt: string } }
  assets: { key: string; value: AssetRecord; indexes: { projectId: string } }
}

export class VaultError extends Error {
  readonly code: 'invalid' | 'not-found' | 'conflict' | 'quota' | 'unavailable' | 'corrupt'
  constructor(code: VaultError['code'], message: string) {
    super(message)
    this.code = code
  }
}

function summarize(p: BeadProject): ProjectSummary {
  const main = p.partGroups[0]
  const summary: ProjectSummary = {
    id: p.id,
    title: p.title,
    updatedAt: p.updatedAt,
    gridWidth: main?.gridWidth ?? 0,
    gridHeight: main?.gridHeight ?? 0,
    beadCount: p.partGroups.reduce((s, g) => s + g.cells.reduce((n, c) => n + (c == null ? 0 : 1), 0), 0),
    brandIds: [...new Set(p.partGroups.map((g) => g.material.brandId))],
  }
  if (p.sourceAssetId) summary.sourceAssetId = p.sourceAssetId
  return summary
}

function isQuota(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')
}

const newId = (prefix: string) => `${prefix}-${globalThis.crypto.randomUUID()}`

export interface SaveOptions {
  /** 樂觀鎖：若庫中版本的 updatedAt 不等於此值則拒絕（另一個分頁已改過） */
  expectedUpdatedAt?: string
  now?: () => Date
}

/** 本機作品庫。所有寫入都在單一 transaction 內完成，失敗不留半套資料。 */
export class LocalVault {
  private readonly db: IDBPDatabase<VaultSchema>
  private constructor(db: IDBPDatabase<VaultSchema>) {
    this.db = db
  }

  static async open(name = VAULT_DB): Promise<LocalVault> {
    if (!globalThis.indexedDB) throw new VaultError('unavailable', '这个浏览器不能使用本地存储（IndexedDB），作品无法保存；可以导出文件备份。')
    try {
      const db = await openDB<VaultSchema>(name, VAULT_VERSION, {
        upgrade(db, oldVersion) {
          if (oldVersion < 1) {
            const projects = db.createObjectStore('projects', { keyPath: 'id' })
            projects.createIndex('updatedAt', 'updatedAt')
            const assets = db.createObjectStore('assets', { keyPath: 'id' })
            assets.createIndex('projectId', 'projectId')
          }
        },
        blocking() {
          // 新版本在別的分頁要升級：關閉自己，避免卡住對方
          db.close()
        },
      })
      return new LocalVault(db)
    } catch (e) {
      throw new VaultError('unavailable', `无法打开本地作品库：${e instanceof Error ? e.message : String(e)}`)
    }
  }

  close(): void {
    this.db.close()
  }

  /** 驗證後儲存；回傳寫入的專案（updatedAt 已更新）。 */
  async saveProject(project: BeadProject, opts: SaveOptions = {}): Promise<BeadProject> {
    const saved: BeadProject = { ...project, updatedAt: (opts.now?.() ?? new Date()).toISOString() }
    let json: string
    try {
      json = serializeProject(saved)
    } catch (e) {
      throw new VaultError('invalid', e instanceof Error ? e.message : String(e))
    }
    const tx = this.db.transaction('projects', 'readwrite')
    try {
      if (opts.expectedUpdatedAt !== undefined) {
        const current = await tx.store.get(project.id)
        if (current && current.updatedAt !== opts.expectedUpdatedAt) {
          tx.abort()
          throw new VaultError('conflict', '这件作品在别的窗口里改过了。请重新打开后再保存，或另存一份。')
        }
      }
      await tx.store.put({ ...summarize(saved), json })
      await tx.done
    } catch (e) {
      if (e instanceof VaultError) {
        await tx.done.catch(() => {})
        throw e
      }
      if (isQuota(e)) throw new VaultError('quota', '设备存储空间不够，没有保存。请导出备份或删除旧作品。')
      throw e
    }
    return saved
  }

  async getProject(id: string): Promise<BeadProject> {
    const rec = await this.db.get('projects', id)
    if (!rec) throw new VaultError('not-found', '找不到这件作品，可能已被删除。')
    const parsed = parseProject(rec.json)
    if (!parsed.ok) throw new VaultError('corrupt', `作品数据无法读取：${parsed.issues.map((i) => `${i.path} ${i.message}`).join('; ')}`)
    return parsed.value
  }

  /** 依最後修改時間新到舊。 */
  async listProjects(): Promise<ProjectSummary[]> {
    const all = await this.db.getAllFromIndex('projects', 'updatedAt')
    return all.reverse().map(({ json: _json, ...summary }) => summary)
  }

  /** 刪除作品和它的所有素材（同一 transaction）。 */
  async deleteProject(id: string): Promise<void> {
    const tx = this.db.transaction(['projects', 'assets'], 'readwrite')
    await tx.objectStore('projects').delete(id)
    const assets = tx.objectStore('assets')
    for (const key of await assets.index('projectId').getAllKeys(id)) await assets.delete(key)
    await tx.done
  }

  async putAsset(projectId: string, blob: Blob, now = new Date()): Promise<string> {
    const id = newId('asset')
    try {
      await this.db.put('assets', { id, projectId, type: blob.type || 'application/octet-stream', bytes: blob.size, createdAt: now.toISOString(), blob })
    } catch (e) {
      if (isQuota(e)) throw new VaultError('quota', '设备存储空间不够，原图没有保存。')
      throw e
    }
    return id
  }

  async getAsset(id: string): Promise<AssetRecord | undefined> {
    return this.db.get('assets', id)
  }

  async listAssets(projectId: string): Promise<AssetRecord[]> {
    return this.db.getAllFromIndex('assets', 'projectId', projectId)
  }
}

export function newProjectId(): string {
  return newId('proj')
}

/** 瀏覽器儲存空間（可能不支援）。 */
export async function storageEstimate(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  const s = globalThis.navigator?.storage
  if (!s?.estimate) return null
  const { usage = 0, quota = 0 } = await s.estimate()
  const persisted = s.persisted ? await s.persisted() : false
  return { usage, quota, persisted }
}

/** 請瀏覽器不要自動清掉作品（使用者同意後才呼叫）。 */
export async function requestPersistence(): Promise<boolean> {
  const s = globalThis.navigator?.storage
  return s?.persist ? s.persist() : false
}

/** 把匯入的專案放進作品庫：素材換新 id；作品 id 已存在時另存為副本，不覆蓋。 */
export async function addImportedProject(
  vault: LocalVault,
  imported: { project: BeadProject; assets: Array<{ id: string; type: string; data: Uint8Array }> },
): Promise<BeadProject> {
  const existing = new Set((await vault.listProjects()).map((p) => p.id))
  const project: BeadProject = { ...imported.project }
  if (existing.has(project.id)) {
    project.id = newProjectId()
    project.title = `${project.title}（导入副本）`.slice(0, 200)
  }
  const idMap = new Map<string, string>()
  for (const a of imported.assets) idMap.set(a.id, await vault.putAsset(project.id, new Blob([a.data as Uint8Array<ArrayBuffer>], { type: a.type })))
  if (project.sourceAssetId) {
    const mapped = idMap.get(project.sourceAssetId)
    if (mapped) project.sourceAssetId = mapped
    else delete project.sourceAssetId
  }
  return vault.saveProject(project)
}
