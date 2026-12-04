import type { Env } from './env.ts'

export const SANDBOX_GATEWAY = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do'
export const PRODUCTION_GATEWAY = 'https://openapi.alipay.com/gateway.do'

export class ConfigError extends Error {
  readonly status: number
  constructor(message: string, status = 503) {
    super(message)
    this.status = status
  }
}

export interface PayConfig {
  env: 'sandbox' | 'production'
  gateway: string
  appId: string
  sellerId: string
  appPrivateKey: string
  alipayPublicKey: string
  price: string
  subject: string
}

/** Two-decimal yuan amount as text, or null. Never use floats for money. */
export function normalizeAmount(value: unknown): string | null {
  if (value == null) return null
  const m = String(value).trim().match(/^(\d+)(?:\.(\d{1,2}))?$/)
  if (!m) return null
  return `${BigInt(m[1]!).toString()}.${(m[2] ?? '').padEnd(2, '0')}`
}

export function payEnv(env: Env): 'sandbox' | 'production' {
  const v = (env.ALIPAY_ENV ?? 'sandbox').trim()
  if (v === 'sandbox' || v === 'production') return v
  throw new ConfigError('ALIPAY_ENV must be "sandbox" or "production"', 500)
}

/** Reads payment config. Production stays closed unless LIVE_PAYMENTS_ENABLED is exactly "true". */
export function payConfig(env: Env): PayConfig {
  const mode = payEnv(env)
  if (mode === 'production' && env.LIVE_PAYMENTS_ENABLED !== 'true') {
    throw new ConfigError('live payments are disabled (LIVE_PAYMENTS_ENABLED is not "true")')
  }
  const missing = (['ALIPAY_APP_ID', 'ALIPAY_SELLER_ID', 'ALIPAY_APP_PRIVATE_KEY', 'ALIPAY_PUBLIC_KEY'] as const).filter(
    (k) => !(env[k] ?? '').trim(),
  )
  if (missing.length) throw new ConfigError(`payment is not configured; missing secrets: ${missing.join(', ')}`)
  const price = normalizeAmount(env.PRICE_CNY ?? '6.00')
  if (!price || price === '0.00') throw new ConfigError('PRICE_CNY must be a positive amount like 6.00', 500)
  return {
    env: mode,
    gateway: mode === 'production' ? PRODUCTION_GATEWAY : SANDBOX_GATEWAY,
    appId: env.ALIPAY_APP_ID!.trim(),
    sellerId: env.ALIPAY_SELLER_ID!.trim(),
    appPrivateKey: env.ALIPAY_APP_PRIVATE_KEY!.trim(),
    alipayPublicKey: env.ALIPAY_PUBLIC_KEY!.trim(),
    price,
    subject: (env.PRODUCT_SUBJECT ?? '').trim() || 'Beads, Yours 官方便利包（買斷）',
  }
}
