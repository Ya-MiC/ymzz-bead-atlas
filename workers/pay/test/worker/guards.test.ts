/** Guards in workerd: production stays closed; a sandbox order is never signed with a non-sandbox kid. Mocked, no Alipay. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ed25519Pem, paidNotify, rsaPair, signNotify } from '../helpers.ts'
import { startWorker } from './harness.ts'

const app = rsaPair()
const alipay = rsaPair()
const base = { ALIPAY_APP_ID: '9021000000000098', ALIPAY_SELLER_ID: '2088000000000098', ALIPAY_APP_PRIVATE_KEY: app.privatePkcs1, ALIPAY_PUBLIC_KEY: alipay.publicSpki }

test('production without LIVE_PAYMENTS_ENABLED="true" creates no order and accepts no notify', async () => {
  const w = await startWorker({ ...base, ALIPAY_ENV: 'production', LIVE_PAYMENTS_ENABLED: 'false' })
  try {
    assert.deepEqual(await (await fetch(w.base + '/healthz')).json(), { ok: true, env: 'production', live: false })
    const r = await fetch(w.base + '/api/orders', { method: 'POST' })
    assert.equal(r.status, 503)
    assert.match(((await r.json()) as { error: string }).error, /live payments are disabled/)
    const n = signNotify(paidNotify({ appId: base.ALIPAY_APP_ID, sellerId: base.ALIPAY_SELLER_ID, outTradeNo: 'BA20261204000000AAAAAAAAAAAA', amount: '6.00' }), alipay.privatePem)
    const nr = await fetch(w.base + '/api/alipay/notify', { method: 'POST', body: new URLSearchParams(n) })
    assert.equal(await nr.text(), 'fail')
  } finally {
    await w.stop()
  }
})

test('sandbox order + production kid: payment recorded, license refused', async () => {
  const lic = ed25519Pem()
  const w = await startWorker({ ...base, LICENSE_ED25519_PRIVATE_KEY: lic.pem, LICENSE_SIGNING_KID: 'bead-2026-12-a' })
  try {
    const o = (await (await fetch(w.base + '/api/orders', { method: 'POST' })).json()) as { outTradeNo: string; orderToken: string }
    const n = signNotify(paidNotify({ appId: base.ALIPAY_APP_ID, sellerId: base.ALIPAY_SELLER_ID, outTradeNo: o.outTradeNo, amount: '6.00' }), alipay.privatePem)
    assert.equal(await (await fetch(w.base + '/api/alipay/notify', { method: 'POST', body: new URLSearchParams(n) })).text(), 'success')
    const s = (await (await fetch(`${w.base}/api/orders/${o.outTradeNo}`, { headers: { authorization: `Bearer ${o.orderToken}` } })).json()) as { status: string; license?: string }
    assert.equal(s.status, 'PAID')
    assert.equal(s.license, undefined)
    await new Promise((r) => setTimeout(r, 300))
    assert.match(w.logs(), /kid does not match the order environment/)
  } finally {
    await w.stop()
  }
})
