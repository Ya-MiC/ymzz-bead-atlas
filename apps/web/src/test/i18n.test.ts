import { describe, expect, it } from 'vitest'
import { LOCALES, makeT, translate } from '../i18n/index.ts'
import { messages, type MessageKey } from '../i18n/messages.ts'

const keys = Object.keys(messages['zh-CN']) as MessageKey[]
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort()

describe('i18n (zh-CN / zh-Hant / en)', () => {
  it('all three languages have exactly the same keys', () => {
    for (const l of LOCALES) expect(Object.keys(messages[l]).sort(), l).toEqual([...keys].sort())
  })
  it('no empty strings, and the same {placeholders} in every language', () => {
    for (const k of keys) {
      for (const l of LOCALES) expect(messages[l][k].trim().length, `${l}:${k}`).toBeGreaterThan(0)
      expect(vars(messages['zh-Hant'][k]), k).toEqual(vars(messages['zh-CN'][k]))
      expect(vars(messages.en[k]), k).toEqual(vars(messages['zh-CN'][k]))
    }
  })
  it('English is really English and Traditional is not a copy of Simplified', () => {
    const cjk = /[\u4e00-\u9fff]/
    for (const k of keys) {
      if (k === 'vec.m.tracer.detail.standard') continue
      expect(cjk.test(messages.en[k]), `en:${k}`).toBe(false)
    }
    const same = keys.filter((k) => messages['zh-Hant'][k] === messages['zh-CN'][k])
    expect(same.length / keys.length).toBeLessThan(0.15)
  })
  it('interpolates variables and falls back to the key for unknown keys', () => {
    expect(translate('en', 'vec.health.http', { status: 404 })).toContain('HTTP 404')
    expect(makeT('zh-Hant')('vec.use')).toBe('選用')
    expect(translate('zh-CN', 'nope' as MessageKey)).toBe('nope')
  })
  it('states only the verified Baidu facts (MIT, ~6.7 GB, 3.34B / 0.5B, BF16, no CPU path)', () => {
    for (const l of LOCALES) {
      const t = makeT(l)
      const all = [t('vec.m.endpoint.license'), t('vec.m.endpoint.size'), t('vec.m.endpoint.hardware')].join(' ')
      expect(all).toMatch(/MIT/)
      expect(all).toMatch(/6\.7 GB/)
      expect(all).toMatch(/3\.34B/)
      expect(all).toMatch(/0\.5B/)
      expect(all).toMatch(/BF16/)
      expect(all).toMatch(/12 GB/)
      expect(all).toMatch(/CPU/)
    }
  })
})

describe('size presets in every language', async () => {
  const { SIZE_I18N_IDS, presetLabel, presetNote } = await import('../i18n/sizes.ts')
  const { SIZE_PRESETS } = await import('../engine/sizes.ts')
  it('every preset has Traditional Chinese and English text, and English has no CJK', () => {
    expect([...SIZE_I18N_IDS['zh-Hant']].sort()).toEqual([...SIZE_I18N_IDS.all].sort())
    expect([...SIZE_I18N_IDS.en].sort()).toEqual([...SIZE_I18N_IDS.all].sort())
    for (const p of SIZE_PRESETS) expect(/[\u4e00-\u9fff]/.test(presetLabel('en', p) + presetNote('en', p)), p.id).toBe(false)
  })
})
