import { makeSdk, pagePayForm, queryTrade, verifyNotify } from './alipay.ts'
import { ConfigError, normalizeAmount, payConfig, payEnv } from './config.ts'
import { getLicenseByOrder, getOrder, insertLicense, insertNotifyOnce, insertOrder, markPaid, type OrderRow } from './db.ts'
import type { Env } from './env.ts'
import {
  BEAD_PRODUCT,
  importSigningKey,
  LicenseError,
  parseKeyring,
  SANDBOX_KID_PREFIX,
  signLicense,
  verifyLicense,
  b64url,
  type Claims,
  type Keyring,
} from './license.ts'
import { businessFieldsMatch, formToParams, isPaidTradeNotification, redactNotify } from './notify.ts'
import { buyPage, returnPage } from './pages.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const text = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })
const html = (body: string) =>
  new Response(body, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  })

function randomToken(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)))
}
async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('')
}
function newOutTradeNo(now: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  const ts = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`
  const rnd = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `BA${ts}${rnd}`.toUpperCase()
}
function trimTrailingSlashes(s: string): string {
  let end = s.length
  while (end > 0 && s.charCodeAt(end - 1) === 47) end -= 1
  return s.slice(0, end)
}
function publicBase(env: Env, req: Request): string {
  return trimTrailingSlashes((env.PUBLIC_BASE_URL ?? '').trim()) || new URL(req.url).origin
}
function isPublicHttps(base: string): boolean {
  try {
    const u = new URL(base)
    return u.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  } catch {
    return false
  }
}
async function authorizedOrder(env: Env, req: Request, outTradeNo: string): Promise<OrderRow | null> {
  const auth = req.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) return null
  const order = await getOrder(env.DB, outTradeNo)
  if (!order) return null
  return (await sha256Hex(token)) === order.token_hash ? order : null
}
function log(event: string, data: Record<string, unknown>) {
  // Structured, redacted: never keys, signatures, order tokens or license tokens.
  console.log(JSON.stringify({ event, ...data }))
}

async function keyringWithRevocations(env: Env): Promise<Keyring> {
  const kr = parseKeyring(env.LICENSE_PUBLIC_KEYRING)
  const extra = await env.LICENSE_KV.get('revocations')
  if (extra) {
    const r = JSON.parse(extra) as { revokedKids?: string[]; revokedLicenseIds?: string[] }
    kr.revokedKids = [...new Set([...kr.revokedKids, ...(r.revokedKids ?? [])])]
    kr.revokedLicenseIds = [...new Set([...kr.revokedLicenseIds, ...(r.revokedLicenseIds ?? [])])]
  }
  return kr
}

/** Issues (once) the Ed25519 license for a PAID order. Sandbox orders can only be signed with a sandbox- kid and vice versa. */
async function issueLicense(env: Env, order: OrderRow, now = Date.now()): Promise<string> {
  const existing = await getLicenseByOrder(env.DB, order.out_trade_no)
  if (existing) return existing.token
  if (order.status !== 'PAID') throw new LicenseError('order-not-paid')
  const kid = (env.LICENSE_SIGNING_KID ?? '').trim()
  const pem = env.LICENSE_ED25519_PRIVATE_KEY ?? ''
  if (!kid || !pem.trim()) throw new LicenseError('license signing is not configured')
  const sandboxKid = kid.startsWith(SANDBOX_KID_PREFIX)
  if ((order.env === 'sandbox') !== sandboxKid) throw new LicenseError('kid does not match the order environment')
  const key = await importSigningKey(pem)
  const claims: Claims = {
    v: 1,
    kid,
    prod: BEAD_PRODUCT,
    lid: `L${randomToken(12)}`,
    ord: order.out_trade_no,
    iat: Math.floor(now / 1000),
    ...(order.env === 'sandbox' ? { env: 'sandbox' as const } : {}),
  }
  const token = await signLicense(key, claims)
  await insertLicense(env.DB, { license_id: claims.lid, out_trade_no: order.out_trade_no, kid, env: order.env, token, issued_at: now })
  const row = await getLicenseByOrder(env.DB, order.out_trade_no)
  log('license.issued', { out_trade_no: order.out_trade_no, kid, env: order.env, license_id: row?.license_id })
  return row!.token
}

async function createOrder(env: Env, req: Request): Promise<Response> {
  const cfg = payConfig(env)
  const now = new Date()
  const outTradeNo = newOutTradeNo(now)
  const orderToken = randomToken()
  await insertOrder(env.DB, {
    out_trade_no: outTradeNo,
    env: cfg.env,
    amount: cfg.price,
    subject: cfg.subject,
    token_hash: await sha256Hex(orderToken),
    created_at: now.getTime(),
  })
  const base = publicBase(env, req)
  const payForm = pagePayForm(makeSdk(cfg), {
    outTradeNo,
    amount: cfg.price,
    subject: cfg.subject,
    notifyUrl: isPublicHttps(base) ? `${base}/api/alipay/notify` : undefined,
    returnUrl: `${base}/pay/return`,
  })
  log('order.created', { out_trade_no: outTradeNo, env: cfg.env, amount: cfg.price })
  return json({ outTradeNo, orderToken, amount: cfg.price, env: cfg.env, payForm })
}

async function handleNotify(env: Env, req: Request): Promise<Response> {
  let params: Record<string, string>
  try {
    params = formToParams(await req.formData())
  } catch {
    return text('fail')
  }
  try {
    const cfg = payConfig(env)
    if (params.app_id !== cfg.appId) {
      log('notify.reject', { why: 'app_id', ...redactNotify(params) })
      return text('fail')
    }
    if (!verifyNotify(makeSdk(cfg), params)) {
      log('notify.reject', { why: 'signature', ...redactNotify(params) })
      return text('fail')
    }
    const order = await getOrder(env.DB, params.out_trade_no ?? '')
    const check = order ? businessFieldsMatch(order, params, cfg) : ({ ok: false, why: 'unknown order' } as const)
    if (!order || !check.ok) {
      log('notify.reject', { why: check.ok ? 'order' : check.why, ...redactNotify(params) })
      return text('fail')
    }
    if (order.env !== cfg.env) {
      log('notify.reject', { why: 'env', ...redactNotify(params) })
      return text('fail')
    }
    const paid = isPaidTradeNotification(params)
    if (paid) {
      const changed = await markPaid(env.DB, order.out_trade_no, params.trade_no ?? '', 'notify', Date.now())
      if (changed) log('order.paid', { out_trade_no: order.out_trade_no, via: 'notify', env: order.env })
      try {
        await issueLicense(env, { ...order, status: 'PAID' })
      } catch (e) {
        // Payment is recorded; the license is issued again on the next status/sync call.
        log('license.deferred', { out_trade_no: order.out_trade_no, why: e instanceof Error ? e.message : 'error' })
      }
    }
    const first = await insertNotifyOnce(env.DB, {
      notify_id: params.notify_id ?? `${params.trade_no}:${params.trade_status}`,
      out_trade_no: order.out_trade_no,
      trade_no: params.trade_no ?? '',
      trade_status: params.trade_status ?? '',
      paid_event: paid,
      now: Date.now(),
    })
    log('notify.ok', { first, paid, ...redactNotify(params) })
    return text('success')
  } catch (e) {
    log('notify.error', { why: e instanceof ConfigError ? e.message : 'unexpected', ...redactNotify(params) })
    return text('fail')
  }
}

async function orderStatus(env: Env, req: Request, outTradeNo: string): Promise<Response> {
  const order = await authorizedOrder(env, req, outTradeNo)
  if (!order) return json({ error: 'not found' }, 404)
  let license: string | undefined
  if (order.status === 'PAID') {
    try {
      license = await issueLicense(env, order)
    } catch (e) {
      log('license.deferred', { out_trade_no: order.out_trade_no, why: e instanceof Error ? e.message : 'error' })
    }
  }
  return json({ outTradeNo, status: order.status, env: order.env, amount: order.amount, license })
}

/** Compensation query (Skill: required when no notify arrived or the result is unknown). */
async function syncOrder(env: Env, req: Request, outTradeNo: string): Promise<Response> {
  const order = await authorizedOrder(env, req, outTradeNo)
  if (!order) return json({ error: 'not found' }, 404)
  if (order.status === 'PAID') return json({ outTradeNo, status: order.status })
  const cfg = payConfig(env)
  const q = await queryTrade(makeSdk(cfg), outTradeNo)
  if (!q.verified) {
    log('query.unverified', { out_trade_no: outTradeNo, code: q.code, sub_code: q.subCode })
    return json({ outTradeNo, status: order.status, query: { verified: false, code: q.code, subCode: q.subCode } })
  }
  const paid =
    (q.tradeStatus === 'TRADE_SUCCESS' || q.tradeStatus === 'TRADE_FINISHED') &&
    q.outTradeNo === outTradeNo &&
    normalizeAmount(q.totalAmount) === normalizeAmount(order.amount)
  if (paid) {
    const changed = await markPaid(env.DB, outTradeNo, q.tradeNo ?? '', 'query', Date.now())
    if (changed) log('order.paid', { out_trade_no: outTradeNo, via: 'query', env: order.env })
  }
  log('query.ok', { out_trade_no: outTradeNo, code: q.code, sub_code: q.subCode, trade_status: q.tradeStatus })
  return json({
    outTradeNo,
    status: paid ? 'PAID' : order.status,
    query: { verified: true, code: q.code, subCode: q.subCode, tradeStatus: q.tradeStatus },
  })
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    const path = url.pathname
    try {
      if (req.method === 'GET' && path === '/healthz') {
        return json({ ok: true, env: payEnv(env), live: payEnv(env) === 'production' && env.LIVE_PAYMENTS_ENABLED === 'true' })
      }
      if (req.method === 'GET' && path === '/pay') return html(buyPage(payEnv(env), normalizeAmount(env.PRICE_CNY ?? '6.00') ?? '6.00'))
      if (req.method === 'GET' && path === '/pay/return') return html(returnPage(payEnv(env)))
      if (req.method === 'POST' && path === '/api/orders') return await createOrder(env, req)
      if (req.method === 'POST' && path === '/api/alipay/notify') return await handleNotify(env, req)
      const m = path.match(/^\/api\/orders\/([A-Z0-9]{8,64})(\/sync)?$/)
      if (m && req.method === 'GET' && !m[2]) return await orderStatus(env, req, m[1]!)
      if (m && req.method === 'POST' && m[2]) return await syncOrder(env, req, m[1]!)
      if (req.method === 'GET' && path === '/api/license/keyring') return json(await keyringWithRevocations(env))
      if (req.method === 'POST' && path === '/api/license/verify') {
        const body = (await req.json().catch(() => ({}))) as { token?: string }
        try {
          const claims = await verifyLicense(await keyringWithRevocations(env), String(body.token ?? ''), { allowSandbox: payEnv(env) === 'sandbox' })
          return json({ valid: true, claims })
        } catch (e) {
          return json({ valid: false, error: e instanceof LicenseError ? e.code : 'error' })
        }
      }
      if (req.method === 'GET' && path.startsWith('/api/pack/')) {
        // Official convenience packs only (R2, optional). User files never go to R2.
        if (!env.PACKS) return json({ error: 'packs are not enabled' }, 501)
        const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/, '')
        try {
          await verifyLicense(await keyringWithRevocations(env), token, { allowSandbox: payEnv(env) === 'sandbox' })
        } catch {
          return json({ error: 'license required' }, 403)
        }
        const name = path.slice('/api/pack/'.length)
        if (!/^[A-Za-z0-9._-]{1,128}$/.test(name)) return json({ error: 'bad name' }, 400)
        const obj = await env.PACKS.get(`packs/${name}`)
        if (!obj) return json({ error: 'not found' }, 404)
        return new Response(obj.body, { headers: { etag: obj.httpEtag, 'content-type': 'application/octet-stream' } })
      }
      return json({ error: 'not found' }, 404)
    } catch (e) {
      if (e instanceof ConfigError) return json({ error: e.message }, e.status)
      log('error', { path, why: e instanceof Error ? e.name : 'error' })
      return json({ error: 'internal error' }, 500)
    }
  },
}
