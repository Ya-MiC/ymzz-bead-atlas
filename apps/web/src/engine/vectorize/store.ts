import { useSyncExternalStore } from 'react'
import { setLocale } from '../../i18n/index.ts'
import { DEFAULT_SETTINGS, loadSettings, normalizeSettings, saveSettings, type KeyValueStorage, type VectorizeSettings } from './settings.ts'

/** 向量化設定的可訂閱容器：面板與建立圖紙頁共用同一份。 */
function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

let storage: KeyValueStorage | null = null
let state: VectorizeSettings | null = null
let persisted = true
const listeners = new Set<() => void>()

function ensure(): VectorizeSettings {
  if (!state) {
    storage = browserStorage()
    state = loadSettings(storage)
    setLocale(state.locale)
  }
  return state
}

export function getSettings(): VectorizeSettings {
  return ensure()
}

/** 設定是否真的寫進了本機儲存（false 時介面要提醒「重新整理後會忘記」）。 */
export function isPersisted(): boolean {
  return persisted
}

export function updateSettings(patch: (s: VectorizeSettings) => VectorizeSettings): VectorizeSettings {
  const next = normalizeSettings(patch(structuredClone(ensure())))
  state = next
  persisted = saveSettings(storage, next)
  setLocale(next.locale)
  listeners.forEach((fn) => fn())
  return next
}

export function subscribeSettings(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useSettings(): VectorizeSettings {
  return useSyncExternalStore(subscribeSettings, getSettings, () => DEFAULT_SETTINGS)
}

/** 只給測試：清掉記憶體狀態，下次讀取會重新從 localStorage 載入。 */
export function resetSettingsForTests(): void {
  state = null
  storage = null
  persisted = true
}
