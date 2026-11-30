import { Unzip, UnzipInflate, zipSync, strToU8, strFromU8, type Zippable } from 'fflate'
import { parseProject, serializeProject, type BeadProject } from '@ymzz/bead-domain'

/**
 * .byproj = ZIP：
 *   manifest.json   格式、版本、每個檔案的 sha256 與大小
 *   project.json    BeadProject（serializeProject）
 *   assets/<id>.<ext>  可選，原圖等
 */
export const BYPROJ_FORMAT = 'beads-yours.byproj'
export const BYPROJ_VERSION = 1

export const LIMITS = {
  /** 壓縮檔本身 */
  maxArchiveBytes: 50 * 1024 * 1024,
  /** 解壓後總量 */
  maxTotalBytes: 64 * 1024 * 1024,
  maxEntryBytes: 40 * 1024 * 1024,
  maxProjectJsonBytes: 8 * 1024 * 1024,
  maxEntries: 64,
  /** 整體壓縮比上限（解壓後 / 壓縮前），超過視為壓縮炸彈 */
  maxRatio: 200,
}

export interface ManifestFile {
  path: string
  sha256: string
  bytes: number
}
export interface Manifest {
  format: typeof BYPROJ_FORMAT
  formatVersion: number
  createdBy: string
  projectId: string
  files: ManifestFile[]
}

export interface ByprojAsset {
  id: string
  type: string
  data: Uint8Array
}

export class ByprojError extends Error {
  readonly code: 'too-large' | 'bomb' | 'bad-path' | 'bad-zip' | 'missing' | 'checksum' | 'newer' | 'invalid'
  constructor(code: ByprojError['code'], message: string) {
    super(message)
    this.code = code
  }
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
const TYPE: Record<string, string> = Object.fromEntries(Object.entries(EXT).map(([t, e]) => [e, t]))
const ASSET_RE = /^assets\/([A-Za-z0-9_-]{1,80})\.(png|jpg|webp|gif)$/

/** 只接受白名單路徑；擋掉絕對路徑、`..`、反斜線、磁碟代號、控制字元（zip-slip）。 */
export function checkEntryPath(path: string): 'manifest' | 'project' | 'asset' {
  if (path === 'manifest.json') return 'manifest'
  if (path === 'project.json') return 'project'
  if (ASSET_RE.test(path)) return 'asset'
  throw new ByprojError('bad-path', `专案档里有不允许的路径：${JSON.stringify(path.slice(0, 120))}`)
}

async function sha256(data: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function exportByproj(project: BeadProject, assets: ByprojAsset[] = [], createdBy = 'Beads, Yours'): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = { 'project.json': strToU8(serializeProject(project)) }
  for (const a of assets) {
    const ext = EXT[a.type]
    if (!ext) continue // 只匯出白名單圖片類型
    files[`assets/${a.id}.${ext}`] = a.data
  }
  const manifest: Manifest = {
    format: BYPROJ_FORMAT,
    formatVersion: BYPROJ_VERSION,
    createdBy,
    projectId: project.id,
    files: await Promise.all(Object.entries(files).map(async ([path, data]) => ({ path, sha256: await sha256(data), bytes: data.byteLength }))),
  }
  // 固定 mtime，讓同一內容匯出的位元組相同
  const mtime = new Date(project.updatedAt)
  const zippable: Zippable = { 'manifest.json': [strToU8(JSON.stringify(manifest, null, 2) + '\n'), { mtime }] }
  for (const [path, data] of Object.entries(files)) zippable[path] = [data, { mtime, level: path.startsWith('assets/') ? 0 : 6 }]
  return zipSync(zippable)
}

/** 串流解壓，邊解邊數位元組；超過上限立即停止，不相信 ZIP 自己宣告的大小。 */
function safeUnzip(archive: Uint8Array): Map<string, Uint8Array> {
  if (archive.byteLength > LIMITS.maxArchiveBytes) throw new ByprojError('too-large', '专案档太大（超过 50 MB）。')
  if (archive.byteLength < 22 || archive[0] !== 0x50 || archive[1] !== 0x4b) throw new ByprojError('bad-zip', '这不是 .byproj 专案档。')
  const out = new Map<string, Uint8Array>()
  let total = 0
  let entries = 0
  let failure: ByprojError | null = null
  const unzip = new Unzip((file) => {
    if (failure) return
    entries++
    if (entries > LIMITS.maxEntries) {
      failure = new ByprojError('bomb', '专案档里的文件太多。')
      return
    }
    try {
      checkEntryPath(file.name)
    } catch (e) {
      failure = e as ByprojError
      return
    }
    if (out.has(file.name)) {
      failure = new ByprojError('bad-path', `专案档里有重复的文件：${file.name}`)
      return
    }
    const chunks: Uint8Array[] = []
    let size = 0
    file.ondata = (err, data, final) => {
      if (failure) return
      if (err) {
        failure = new ByprojError('bad-zip', `专案档损坏：${err.message}`)
        return
      }
      size += data.byteLength
      total += data.byteLength
      const cap = file.name === 'project.json' ? LIMITS.maxProjectJsonBytes : LIMITS.maxEntryBytes
      if (size > cap || total > LIMITS.maxTotalBytes || total > Math.max(1024 * 1024, archive.byteLength * LIMITS.maxRatio)) {
        failure = new ByprojError('bomb', '专案档解压后太大，可能已损坏或不安全，已停止。')
        file.terminate()
        return
      }
      chunks.push(data)
      if (final) {
        const buf = new Uint8Array(size)
        let o = 0
        for (const c of chunks) {
          buf.set(c, o)
          o += c.byteLength
        }
        out.set(file.name, buf)
      }
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  const CHUNK = 64 * 1024
  try {
    for (let i = 0; i < archive.byteLength && !failure; i += CHUNK) unzip.push(archive.subarray(i, i + CHUNK), i + CHUNK >= archive.byteLength)
  } catch (e) {
    if (!failure) failure = new ByprojError('bad-zip', `专案档损坏：${e instanceof Error ? e.message : String(e)}`)
  }
  if (failure) throw failure
  return out
}

export interface ImportedByproj {
  project: BeadProject
  assets: ByprojAsset[]
  manifest: Manifest
}

export async function importByproj(archive: Uint8Array): Promise<ImportedByproj> {
  const files = safeUnzip(archive)
  const manifestBytes = files.get('manifest.json')
  const projectBytes = files.get('project.json')
  if (!manifestBytes || !projectBytes) throw new ByprojError('missing', '专案档缺少 manifest.json 或 project.json。')
  let manifest: Manifest
  try {
    manifest = JSON.parse(strFromU8(manifestBytes)) as Manifest
  } catch {
    throw new ByprojError('invalid', 'manifest.json 不是有效的 JSON。')
  }
  if (manifest.format !== BYPROJ_FORMAT || typeof manifest.formatVersion !== 'number' || !Array.isArray(manifest.files))
    throw new ByprojError('invalid', '这不是 Beads, Yours 的专案档。')
  if (manifest.formatVersion > BYPROJ_VERSION) throw new ByprojError('newer', '这个专案档来自较新的版本，请更新后再打开。')
  // 每個實際檔案都必須在 manifest 裡且 sha256 相符；manifest 列了但缺檔也拒絕
  const listed = new Map(manifest.files.map((f) => [f.path, f]))
  for (const [path, data] of files) {
    if (path === 'manifest.json') continue
    const entry = listed.get(path)
    if (!entry) throw new ByprojError('checksum', `文件 ${path} 不在清单里。`)
    if (entry.bytes !== data.byteLength || entry.sha256 !== (await sha256(data))) throw new ByprojError('checksum', `文件 ${path} 校验失败，专案档可能已损坏。`)
  }
  for (const path of listed.keys()) if (!files.has(path)) throw new ByprojError('missing', `专案档缺少 ${path}。`)

  const parsed = parseProject(strFromU8(projectBytes))
  if (!parsed.ok) {
    const newer = parsed.issues.some((i) => i.path === '/schemaVersion')
    throw new ByprojError(newer ? 'newer' : 'invalid', `作品数据不合格：${parsed.issues.slice(0, 3).map((i) => `${i.path} ${i.message}`).join('; ')}`)
  }
  const assets: ByprojAsset[] = []
  for (const [path, data] of files) {
    const m = ASSET_RE.exec(path)
    if (m) assets.push({ id: m[1]!, type: TYPE[m[2]!]!, data })
  }
  return { project: parsed.value, assets, manifest }
}
