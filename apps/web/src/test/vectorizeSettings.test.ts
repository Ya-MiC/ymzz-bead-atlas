import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, loadSettings, normalizeSettings, saveSettings, SETTINGS_KEY, type KeyValueStorage } from '../engine/vectorize/settings.ts'
import { getSettings, isPersisted, resetSettingsForTests, updateSettings } from '../engine/vectorize/store.ts'
import { getLocale, setLocale } from '../i18n/index.ts'

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  }
}

describe('vectorize settings', () => {
  it('defaults to the built-in method, zh-CN, and a local endpoint address', () => {
    const d = normalizeSettings(undefined)
    expect(d.method).toBe('builtin')
    expect(d.locale).toBe('zh-CN')
    expect(d.endpoint.url).toBe('http://127.0.0.1:10000/v1')
    expect(d.endpoint.model).toBe('Unlimited-SVG')
    expect(d.endpoint.allowRemote).toBe(false)
    expect(d.endpoint.temperature).toBe(0)
  })
  it('repairs garbage: unknown method, out-of-range numbers, wrong types', () => {
    const s = normalizeSettings({ method: 'rm -rf', locale: 'fr', tracer: { colors: 9999, detail: 'ultra' }, endpoint: { url: 5, model: '', temperature: -3, timeoutMin: 'x', allowRemote: 'yes' } })
    expect(s.method).toBe('builtin')
    expect(s.locale).toBe('zh-CN')
    expect(s.tracer).toEqual({ colors: 64, detail: 'standard' })
    expect(s.endpoint).toEqual({ ...DEFAULT_SETTINGS.endpoint, temperature: 0 })
    expect(normalizeSettings({ endpoint: { allowRemote: true } }).endpoint.allowRemote).toBe(true)
  })
  it('round-trips through storage and survives corrupt JSON', () => {
    const st = memoryStorage()
    const next = normalizeSettings({ method: 'tracer', locale: 'en', tracer: { colors: 8, detail: 'fine' } })
    expect(saveSettings(st, next)).toBe(true)
    expect(JSON.parse(st.data[SETTINGS_KEY]!).method).toBe('tracer')
    expect(loadSettings(st)).toEqual(next)
    expect(loadSettings(memoryStorage({ [SETTINGS_KEY]: '{not json' }))).toEqual(DEFAULT_SETTINGS)
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS)
  })
  it('reports a failed write instead of throwing (private mode / quota)', () => {
    const broken: KeyValueStorage = { getItem: () => null, setItem: () => { throw new Error('quota') }, removeItem: () => {} }
    expect(saveSettings(broken, DEFAULT_SETTINGS)).toBe(false)
    expect(saveSettings(null, DEFAULT_SETTINGS)).toBe(false)
  })
  it('stores no secrets or identifiers: only the documented keys', () => {
    expect(Object.keys(DEFAULT_SETTINGS).sort()).toEqual(['endpoint', 'locale', 'method', 'tracer', 'version'])
    expect(Object.keys(DEFAULT_SETTINGS.endpoint).sort()).toEqual(['allowRemote', 'model', 'temperature', 'timeoutMin', 'url'])
  })
})

describe('settings store', () => {
  beforeEach(() => {
    localStorage.clear()
    resetSettingsForTests()
    setLocale('zh-CN')
  })
  afterEach(() => {
    localStorage.clear()
    resetSettingsForTests()
    setLocale('zh-CN')
  })
  it('persists updates to localStorage and restores them after a reload', () => {
    updateSettings((s) => ({ ...s, method: 'tracer', locale: 'zh-Hant' }))
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).method).toBe('tracer')
    expect(getLocale()).toBe('zh-Hant')
    expect(isPersisted()).toBe(true)
    resetSettingsForTests() // 模擬重新整理
    setLocale('zh-CN')
    expect(getSettings().method).toBe('tracer')
    expect(getLocale()).toBe('zh-Hant')
  })
  it('keeps working in memory when storage is unavailable', () => {
    resetSettingsForTests()
    const spy = Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem')!
    Storage.prototype.setItem = () => {
      throw new Error('denied')
    }
    try {
      updateSettings((s) => ({ ...s, method: 'tracer' }))
      expect(getSettings().method).toBe('tracer')
      expect(isPersisted()).toBe(false)
    } finally {
      Object.defineProperty(Storage.prototype, 'setItem', spy)
    }
  })
  it('normalises every update (cannot store an invalid method)', () => {
    updateSettings((s) => ({ ...s, method: 'evil' as never }))
    expect(getSettings().method).toBe('builtin')
  })
})
