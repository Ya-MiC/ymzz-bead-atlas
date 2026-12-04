/**
 * Ed25519 license tokens, same envelope as ymz-atlas PR-A (fix/ed25519-license-rotation, `ATLAS2.`):
 *
 *   <PREFIX><payload b64url>.<signature b64url>
 *   signature = Ed25519( ASCII bytes of "<PREFIX><payload b64url>" )   (prefix is the domain separator)
 *   payload   = UTF-8 JSON {"v":1,"kid","prod","lid","ord","iat"[, "env"]}
 *
 * Bead Atlas uses PREFIX "BEAD1." and prod "ymzz-bead-atlas"; ymz-atlas uses "ATLAS2." and "ymz-atlas".
 * Keyrings have the same shape (schema differs per product): keys[{kid, alg:"Ed25519", publicKey (raw 32 bytes,
 * b64url), status:"active"|"retired"|"revoked", addedAt?}], revokedKids[], revokedLicenseIds[].
 * See docs/LICENSE-FORMAT.md. Only public keys ever leave the Worker.
 */

export const BEAD_PREFIX = 'BEAD1.'
export const BEAD_PRODUCT = 'ymzz-bead-atlas'
export const BEAD_KEYRING_SCHEMA = 'ymzz.bead-atlas.license-keyring/1'
export const SANDBOX_KID_PREFIX = 'sandbox-'

export interface Claims {
  v: 1
  kid: string
  prod: string
  lid: string
  ord: string
  iat: number
  /** "sandbox" on sandbox-issued tokens. Extra field: PR-A's verifier ignores unknown fields. */
  env?: 'sandbox'
}

export interface KeyEntry {
  kid: string
  alg: 'Ed25519'
  publicKey: string
  status: 'active' | 'retired' | 'revoked'
  addedAt?: string
}
export interface Keyring {
  schema: string
  product: string
  keys: KeyEntry[]
  revokedKids: string[]
  revokedLicenseIds: string[]
}

export class LicenseError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

const enc = new TextEncoder()
const dec = new TextDecoder()

export function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new LicenseError('malformed')
  const pad = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  const bin = atob(pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function pemBody(pem: string): Uint8Array<ArrayBuffer> {
  const m = pem.replace(/\\n/g, '\n').match(/-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/)
  if (!m) throw new LicenseError('signing key must be a PKCS#8 PEM (BEGIN PRIVATE KEY)')
  const bin = atob(m[1]!.replace(/\s+/g, ''))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function importSigningKey(pkcs8Pem: string): Promise<CryptoKey> {
  try {
    return await crypto.subtle.importKey('pkcs8', pemBody(pkcs8Pem), { name: 'Ed25519' }, false, ['sign'])
  } catch (e) {
    if (e instanceof LicenseError) throw e
    throw new LicenseError('signing key is not a valid Ed25519 PKCS#8 key')
  }
}

export async function signLicense(key: CryptoKey, claims: Claims, prefix = BEAD_PREFIX): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify(claims)))
  const msg = `${prefix}${payload}`
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, enc.encode(msg)))
  return `${msg}.${b64url(sig)}`
}

/** Offline verification with public keys only (same order of checks as PR-A's Rust verifier). */
export async function verifyLicense(
  keyring: Keyring,
  token: string,
  opts: { prefix?: string; product?: string; allowSandbox?: boolean } = {},
): Promise<Claims> {
  const prefix = opts.prefix ?? BEAD_PREFIX
  const product = opts.product ?? BEAD_PRODUCT
  const t = token.replace(/\s+/g, '')
  if (!t.startsWith(prefix)) throw new LicenseError('malformed')
  const parts = t.slice(prefix.length).split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new LicenseError('malformed')
  const [payloadB64, sigB64] = parts as [string, string]
  const sig = fromB64url(sigB64)
  if (sig.length !== 64) throw new LicenseError('malformed')
  let claims: Claims
  try {
    claims = JSON.parse(dec.decode(fromB64url(payloadB64))) as Claims
  } catch {
    throw new LicenseError('malformed')
  }
  if (claims.v !== 1) throw new LicenseError('unsupported-version')
  if (!keyring.keys.length) throw new LicenseError('no-keys')
  if (keyring.revokedKids.includes(claims.kid)) throw new LicenseError('revoked-kid')
  const entry = keyring.keys.find((k) => k.kid === claims.kid)
  if (!entry) throw new LicenseError('unknown-kid')
  if (entry.status === 'revoked') throw new LicenseError('revoked-kid')
  const raw = fromB64url(entry.publicKey)
  if (raw.length !== 32) throw new LicenseError('bad-keyring')
  const pub = await crypto.subtle.importKey('raw', raw, { name: 'Ed25519' }, false, ['verify'])
  const ok = await crypto.subtle.verify({ name: 'Ed25519' }, pub, sig, enc.encode(`${prefix}${payloadB64}`))
  if (!ok) throw new LicenseError('bad-signature')
  if (claims.prod !== product) throw new LicenseError('wrong-product')
  if (keyring.revokedLicenseIds.includes(claims.lid)) throw new LicenseError('revoked-license')
  if (!opts.allowSandbox && (claims.env === 'sandbox' || claims.kid.startsWith(SANDBOX_KID_PREFIX))) {
    throw new LicenseError('sandbox-license')
  }
  return claims
}

/** Public key (raw 32 bytes, b64url) of a signing key: used only to check that the secret matches the keyring. */
export async function publicKeyOf(pkcs8Pem: string): Promise<string> {
  const k = await crypto.subtle.importKey('pkcs8', pemBody(pkcs8Pem), { name: 'Ed25519' }, true, ['sign'])
  const jwk = (await crypto.subtle.exportKey('jwk', k)) as JsonWebKey
  if (!jwk.x) throw new LicenseError('cannot derive public key')
  return jwk.x
}

export function parseKeyring(json: string | undefined): Keyring {
  const empty: Keyring = { schema: BEAD_KEYRING_SCHEMA, product: BEAD_PRODUCT, keys: [], revokedKids: [], revokedLicenseIds: [] }
  if (!json || !json.trim()) return empty
  const kr = JSON.parse(json) as Partial<Keyring>
  if (kr.schema !== BEAD_KEYRING_SCHEMA || kr.product !== BEAD_PRODUCT) throw new LicenseError('bad-keyring')
  for (const k of kr.keys ?? []) {
    if (k.alg !== 'Ed25519' || fromB64url(k.publicKey).length !== 32) throw new LicenseError('bad-keyring')
  }
  return { ...empty, ...kr, keys: kr.keys ?? [], revokedKids: kr.revokedKids ?? [], revokedLicenseIds: kr.revokedLicenseIds ?? [] }
}
