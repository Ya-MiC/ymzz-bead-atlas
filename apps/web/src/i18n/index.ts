import { useSyncExternalStore } from 'react'
import { messages, type MessageKey } from './messages.ts'

/**
 * 極小的 i18n：目前只有「向量化模型」面板與它在建立圖紙頁的提示用到（其餘介面仍是簡體中文）。
 * 預設 zh-CN，和頁面其他部分一致；使用者可在面板裡切 zh-Hant／en，選擇存在本機設定裡。
 */
export const LOCALES = ['zh-CN', 'zh-Hant', 'en'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'zh-CN'
export const LOCALE_NAMES: Record<Locale, string> = { 'zh-CN': '简体中文', 'zh-Hant': '繁體中文', en: 'English' }

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v)
}

export type Vars = Record<string, string | number>

/** 取字串；缺鍵時退回 zh-CN，再退回鍵名（測試會確認三種語言鍵一致）。 */
export function translate(locale: Locale, key: MessageKey, vars?: Vars): string {
  const raw = messages[locale][key] ?? messages[DEFAULT_LOCALE][key] ?? key
  return vars ? raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : raw
}

export type T = (key: MessageKey, vars?: Vars) => string
export function makeT(locale: Locale): T {
  return (key, vars) => translate(locale, key, vars)
}

// 語言目前存在向量化設定裡（見 engine/vectorize/store.ts）；這裡只放一個可訂閱的容器避免循環相依。
let current: Locale = DEFAULT_LOCALE
const listeners = new Set<() => void>()
export function setLocale(l: Locale): void {
  if (l === current) return
  current = l
  listeners.forEach((fn) => fn())
}
export function getLocale(): Locale {
  return current
}
/** HTML lang 屬性值（只加在面板容器上，不改整頁）。 */
export function htmlLang(l: Locale): string {
  return l === 'en' ? 'en' : l === 'zh-Hant' ? 'zh-Hant' : 'zh-Hans'
}
export function useLocale(): Locale {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    getLocale,
    () => DEFAULT_LOCALE,
  )
}
export function useT(): T {
  return makeT(useLocale())
}
