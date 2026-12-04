/** Minimal Cloudflare bindings used by this Worker (kept local so no extra type package is needed). */
export interface D1Result<T = Record<string, unknown>> {
  results: T[]
  success: boolean
  meta: { changes?: number }
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<D1Result>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>
}
export interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}
export interface R2ObjectBody {
  body: ReadableStream
  httpEtag: string
  size: number
}
export interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>
}

export interface Env {
  DB: D1Database
  LICENSE_KV: KVNamespace
  /** Optional: official convenience packs (never user uploads). Unbound until the owner enables R2. */
  PACKS?: R2Bucket

  // ---- plain vars (wrangler.toml [vars]) ----
  /** "sandbox" (default) or "production". */
  ALIPAY_ENV?: string
  /** Must be exactly "true" before production orders are created. Default "false". */
  LIVE_PAYMENTS_ENABLED?: string
  /** Server-side price in yuan, two decimals. Default "6.00". */
  PRICE_CNY?: string
  PRODUCT_SUBJECT?: string
  /** Public https origin of this Worker, used for notify_url / return_url. Empty: derived from the request. */
  PUBLIC_BASE_URL?: string
  /** kid of the Ed25519 key in LICENSE_ED25519_PRIVATE_KEY. Sandbox kids must start with "sandbox-". */
  LICENSE_SIGNING_KID?: string
  /** Public keyring JSON (public keys only), served at /api/license/keyring. */
  LICENSE_PUBLIC_KEYRING?: string

  // ---- secrets (wrangler secret put …; never in git, never logged) ----
  ALIPAY_APP_ID?: string
  ALIPAY_SELLER_ID?: string
  /** Application private key, PKCS#1 (what the Node.js alipay-sdk expects; sandbox field appPrivatePkcsKey). */
  ALIPAY_APP_PRIVATE_KEY?: string
  /** Alipay public key (not the app public key). */
  ALIPAY_PUBLIC_KEY?: string
  /** Ed25519 license signing key, PKCS#8 PEM. */
  LICENSE_ED25519_PRIVATE_KEY?: string
}
