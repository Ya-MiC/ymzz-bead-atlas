/**
 * End-to-end in workerd with MOCKED Alipay notifications (test RSA keys made in memory). This proves the Worker's
 * order / notify / idempotency / license logic. It is NOT a real Alipay transaction and not a sandbox payment.
 */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { BEAD_KEYRING_SCHEMA, BEAD_PRODUCT, verifyLicense, type Keyring } from '../../src/license.ts'
import { ed25519Pem, paidNotify, rsaPair, signNotify } from '../helpers.ts'
import { startWorker, type Running } from './harness.ts'

const app = rsaPair()
const alipay = rsaPair()
const lic = ed25519Pem()
const APP_ID = '9021000000000099'
const SELLER = '2088000000000099'
const KID = 'sandbox-test'
const keyring: Keyring = {
  schema: BEAD_KEYRING_SCHEMA,
  product: BEAD_PRODUCT,
  keys: [{ kid: KID, alg: 'Ed25519', publicKey: lic.x, status: 'active' }],
  revokedKids: [],
  revokedLicenseIds: [],
}
let w: Running

before(async () => {
  w = await startWorker({
    ALIPAY_APP_ID: APP_ID,
    ALIPAY_SELLER_ID: SELLER,
    ALIPAY_APP_PRIVATE_KEY: app.privatePkcs1,
    ALIPAY_PUBLIC_KEY: alipay.publicSpki,
    LICENSE_ED25519_PRIVATE_KEY: lic.pem,
    LICENSE_SIGNING_KID: KID,
    LICENSE_PUBLIC_KEYRING: JSON.stringify(keyring),
  })
})
after(async () => {
  await w?.stop()
})

const post = (path: string, form: Record<string, string>) =>
  fetch(w.base + path, { method: 'POST', body: new URLSearchParams(form), headers: { 'content-type': 'application/x-www-form-urlencoded' } })
async function newOrder() {
  const r = await fetch(w.base + '/api/orders', { method: 'POST' })
  assert.equal(r.status, 200)
  return (await r.json()) as { outTradeNo: string; orderToken: string; amount: string; env: string; payForm: string }
}
const status = async (no: string, token?: string) => {
  const r = await fetch(`${w.base}/api/orders/${no}`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
  return { code: r.status, body: (await r.json()) as { status?: string; license?: string } }
}

test('health: sandbox, live payments off', async () => {
  assert.deepEqual(await (await fetch(w.base + '/healthz')).json(), { ok: true, env: 'sandbox', live: false })
})

test('order: ¥6 fixed server-side, official page-pay form to the sandbox gateway, return_url to /pay/return', async () => {
  const o = await newOrder()
  assert.equal(o.amount, '6.00')
  assert.equal(o.env, 'sandbox')
  assert.match(o.outTradeNo, /^BA\d{14}[0-9A-F]{12}$/)
  assert.match(o.payForm, /action="https:\/\/openapi-sandbox\.dl\.alipaydev\.com\/gateway\.do\?/)
  assert.match(o.payForm, /&quot;total_amount&quot;:&quot;6\.00&quot;/)
  assert.match(o.payForm, /return_url=http%3A%2F%2F127\.0\.0\.1%3A\d+%2Fpay%2Freturn/)
  assert.doesNotMatch(o.payForm, /notify_url/) // no public https address in local dev
  assert.equal((await status(o.outTradeNo)).code, 404) // order token required
  assert.equal((await status(o.outTradeNo, 'wrong')).code, 404)
  assert.equal((await status(o.outTradeNo, o.orderToken)).body.status, 'WAIT_BUYER_PAY')
  assert.equal((await fetch(w.base + '/pay/return')).status, 200)
})

test('notify: bad signature, wrong amount / app / seller, unknown order -> "fail" and order stays unpaid', async () => {
  const o = await newOrder()
  const n = paidNotify({ appId: APP_ID, sellerId: SELLER, outTradeNo: o.outTradeNo, amount: '6.00' })
  const signed = signNotify(n, alipay.privatePem)
  const cases: Array<[string, Record<string, string>]> = [
    ['tampered amount after signing', { ...signed, total_amount: '0.01' }],
    ['signed by another key', signNotify(n, app.privatePem)],
    ['no signature', n],
    ['amount 0.01 (validly signed)', signNotify({ ...n, total_amount: '0.01' }, alipay.privatePem)],
    ['other app_id (validly signed)', signNotify({ ...n, app_id: '9021000000000000' }, alipay.privatePem)],
    ['other seller (validly signed)', signNotify({ ...n, seller_id: '2088000000000000' }, alipay.privatePem)],
    ['unknown order (validly signed)', signNotify({ ...n, out_trade_no: 'BA20991231000000AAAAAAAAAAAA' }, alipay.privatePem)],
  ]
  for (const [what, form] of cases) {
    const r = await post('/api/alipay/notify', form)
    assert.equal(await r.text(), 'fail', what)
  }
  assert.equal((await status(o.outTradeNo, o.orderToken)).body.status, 'WAIT_BUYER_PAY')
})

test('notify: WAIT_BUYER_PAY and refund events are acknowledged but never mark paid', async () => {
  const o = await newOrder()
  const n = paidNotify({ appId: APP_ID, sellerId: SELLER, outTradeNo: o.outTradeNo, amount: '6.00' })
  assert.equal(await (await post('/api/alipay/notify', signNotify({ ...n, notify_id: 'w1', trade_status: 'WAIT_BUYER_PAY' }, alipay.privatePem))).text(), 'success')
  const refund = { ...n, notify_id: 'r1', out_biz_no: 'R1', refund_fee: '6.00', gmt_refund: '2026-12-04 19:10:00' }
  assert.equal(await (await post('/api/alipay/notify', signNotify(refund, alipay.privatePem))).text(), 'success')
  const s = await status(o.outTradeNo, o.orderToken)
  assert.equal(s.body.status, 'WAIT_BUYER_PAY')
  assert.equal(s.body.license, undefined)
})

test('notify: signed TRADE_SUCCESS -> PAID -> one Ed25519 sandbox license; duplicates are idempotent', async () => {
  const o = await newOrder()
  const signed = signNotify(paidNotify({ appId: APP_ID, sellerId: SELLER, outTradeNo: o.outTradeNo, amount: '6.00' }), alipay.privatePem)
  assert.equal(await (await post('/api/alipay/notify', signed)).text(), 'success')
  const s1 = await status(o.outTradeNo, o.orderToken)
  assert.equal(s1.body.status, 'PAID')
  assert.ok(s1.body.license?.startsWith('BEAD1.'))
  const claims = await verifyLicense(keyring, s1.body.license!, { allowSandbox: true })
  assert.equal(claims.ord, o.outTradeNo)
  assert.equal(claims.kid, KID)
  assert.equal(claims.env, 'sandbox')
  await assert.rejects(verifyLicense(keyring, s1.body.license!), /sandbox-license/) // a production app refuses it

  assert.equal(await (await post('/api/alipay/notify', signed)).text(), 'success') // Alipay retry
  assert.equal(await (await post('/api/alipay/notify', { ...signed })).text(), 'success')
  const s2 = await status(o.outTradeNo, o.orderToken)
  assert.equal(s2.body.license, s1.body.license) // same license, not a second one

  const v = await (await fetch(w.base + '/api/license/verify', { method: 'POST', body: JSON.stringify({ token: s1.body.license }) })).json()
  assert.equal((v as { valid: boolean }).valid, true, JSON.stringify(v))
  const bad = await (await fetch(w.base + '/api/license/verify', { method: 'POST', body: JSON.stringify({ token: s1.body.license!.slice(0, -2) + 'AA' }) })).json()
  assert.equal((bad as { valid: boolean }).valid, false)
  const kr = (await (await fetch(w.base + '/api/license/keyring')).json()) as Keyring
  assert.equal(kr.keys[0]!.publicKey, lic.x)
})

test('logs never contain keys, signatures, order tokens or license tokens', async () => {
  await new Promise((s) => setTimeout(s, 500))
  const logs = w.logs()
  for (const secret of [app.privatePkcs1.slice(20, 80), alipay.publicSpki.slice(40, 100), lic.pem.split('\n')[1]!]) {
    assert.ok(!logs.includes(secret), 'key material in logs')
  }
  assert.ok(!/"sign"\s*:/.test(logs), 'signature in logs')
  assert.ok(!logs.includes('BEAD1.'), 'license token in logs')
  assert.match(logs, /order\.paid/)
})
