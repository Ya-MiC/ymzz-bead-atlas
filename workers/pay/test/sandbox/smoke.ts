/**
 * REAL Alipay sandbox smoke check (not part of `npm test`; needs network and sandbox credentials).
 *   ALIPAY_SANDBOX_CONFIG=/abs/path/.alipay-sandbox.json node test/sandbox/smoke.ts
 * The JSON is the file the official alipay-aipay Skill writes (appIds[0].appId / appPrivatePkcsKey / alipayPublicKey,
 * sandboxAccounts.partner.userId). It is read locally and passed to `wrangler dev` through a private temp file;
 * nothing is printed except non-secret results.
 *
 * What it proves: the Worker's real RSA2-signed page-pay form is accepted by the sandbox gateway, and the
 * compensation query reaches the sandbox gateway and its response signature verifies with the sandbox Alipay public key.
 * What it does NOT do: pay. Paying needs a person with the sandbox buyer account in a browser (no real money).
 */
import { readFileSync } from 'node:fs'
import { ed25519Pem } from '../helpers.ts'
import { startWorker } from '../worker/harness.ts'

const path = process.env.ALIPAY_SANDBOX_CONFIG
if (!path) {
  console.error('set ALIPAY_SANDBOX_CONFIG to the .alipay-sandbox.json path')
  process.exit(2)
}
const cfg = JSON.parse(readFileSync(path, 'utf8')) as {
  appIds: Array<{ appId: string; appPrivatePkcsKey: string; alipayPublicKey: string }>
  sandboxAccounts: { partner: { userId: string } }
}
const a = cfg.appIds[0]!
const lic = ed25519Pem()
const w = await startWorker({
  ALIPAY_APP_ID: a.appId,
  ALIPAY_SELLER_ID: cfg.sandboxAccounts.partner.userId,
  ALIPAY_APP_PRIVATE_KEY: a.appPrivatePkcsKey.replace(/-----[^-]+-----|\s+/g, ''),
  ALIPAY_PUBLIC_KEY: a.alipayPublicKey.replace(/-----[^-]+-----|\s+/g, ''),
  LICENSE_ED25519_PRIVATE_KEY: lic.pem,
  LICENSE_SIGNING_KID: 'sandbox-smoke',
})
const result: Record<string, unknown> = { when: new Date().toISOString() }
try {
  const o = (await (await fetch(w.base + '/api/orders', { method: 'POST' })).json()) as { outTradeNo: string; orderToken: string; payForm: string; amount: string; env: string }
  result.order = { outTradeNo: o.outTradeNo, amount: o.amount, env: o.env }

  // Submit the form exactly like the browser would. Decode attribute entities in one pass
  // (chained replace() of &quot; then &amp; etc. is the double-unescape pattern CodeQL flags).
  const htmlAttrEntities: Record<string, string> = {
    '&amp;': '&',
    '&quot;': '"',
    '&lt;': '<',
    '&gt;': '>',
    '&apos;': "'",
    '&#39;': "'",
  }
  const decodeHtmlAttr = (s: string) => s.replace(/&(?:amp|quot|lt|gt|apos|#39);/g, (m) => htmlAttrEntities[m] ?? m)
  const action = decodeHtmlAttr(o.payForm.match(/action="([^"]+)"/)?.[1] ?? '')
  const fields = new URLSearchParams()
  for (const m of o.payForm.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)) {
    fields.append(decodeHtmlAttr(m[1]!), decodeHtmlAttr(m[2]!))
  }
  const g = await fetch(action, { method: 'POST', body: fields, redirect: 'manual' })
  const body = await g.text()
  const loc = g.headers.get('location') ?? ''
  const errorCodes = [...new Set(body.match(/isv\.[a-z-]+|invalid-signature|ACQ\.[A-Z_]+|INVALID_PARAMETER|missing-[a-z-]+/g) ?? [])]
  result.gateway = {
    host: new URL(action).host,
    status: g.status,
    redirectHost: loc ? new URL(loc, action).host : null,
    errorCodesInPage: errorCodes,
  }
  if (loc) try {
    // follow the gateway redirect once more, like the browser, and record only the page title / host
    const c = await fetch(new URL(loc, action), { redirect: 'follow' })
    const buf = await c.arrayBuffer()
    const charset = /charset=([\w-]+)/i.exec(c.headers.get('content-type') ?? '')?.[1] ?? 'utf-8'
    const page = new TextDecoder(charset.toLowerCase() === 'gbk' ? 'gbk' : 'utf-8').decode(buf)
    ;(result.gateway as Record<string, unknown>).cashier = {
      status: c.status,
      finalHost: new URL(c.url).host,
      title: (page.match(/<title>([^<]{0,80})<\/title>/i)?.[1] ?? '').trim(),
      errorCodesInPage: [...new Set(page.match(/isv\.[a-z-]+|invalid-signature|ACQ\.[A-Z_]+/g) ?? [])],
    }
  } catch (e) {
    ;(result.gateway as Record<string, unknown>).cashier = { error: e instanceof Error ? `${e.message} ${String((e as { cause?: unknown }).cause ?? '')}`.slice(0, 160) : 'error' }
  }

  const s = await fetch(`${w.base}/api/orders/${o.outTradeNo}/sync`, { method: 'POST', headers: { authorization: `Bearer ${o.orderToken}` } })
  result.query = await s.json()
} finally {
  await w.stop()
}
console.log(JSON.stringify(result, null, 2))
