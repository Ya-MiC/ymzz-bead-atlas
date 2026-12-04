import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeSdk, pagePayForm, queryTrade, verifyNotify } from '../../src/alipay.ts'
import { payConfig } from '../../src/config.ts'
import type { Env } from '../../src/env.ts'
import { paidNotify, rsaPair, signedResponse, signNotify } from '../helpers.ts'

const app = rsaPair() // stands in for the merchant app key
const alipay = rsaPair() // stands in for Alipay's key (the Worker only has its public half)
const cfg = payConfig({
  ALIPAY_APP_ID: '9021000000000001',
  ALIPAY_SELLER_ID: '2088000000000001',
  ALIPAY_APP_PRIVATE_KEY: app.privatePkcs1,
  ALIPAY_PUBLIC_KEY: alipay.publicSpki,
} as Env)
const sdk = makeSdk(cfg)

test('page pay form: official SDK form, sandbox gateway, FAST_INSTANT_TRADE_PAY, server price', () => {
  const html = pagePayForm(sdk, { outTradeNo: 'BA1', amount: cfg.price, subject: 's', returnUrl: 'https://x.example/pay/return' })
  assert.match(html, /<form[^>]+action="https:\/\/openapi-sandbox\.dl\.alipaydev\.com\/gateway\.do\?/)
  assert.match(html, /method=alipay\.trade\.page\.pay/)
  assert.match(html, /FAST_INSTANT_TRADE_PAY/)
  assert.match(html, /&quot;total_amount&quot;:&quot;6\.00&quot;/)
  assert.match(html, /sign_type=RSA2/)
  assert.doesNotMatch(html, /notify_url/) // omitted when there is no public URL
  const withNotify = pagePayForm(sdk, { outTradeNo: 'BA2', amount: '6.00', subject: 's', notifyUrl: 'https://x.example/api/alipay/notify' })
  assert.match(withNotify, /notify_url=https%3A%2F%2Fx\.example%2Fapi%2Falipay%2Fnotify/)
})

test('notify signature: accepts Alipay-signed params, rejects tampering and other keys', () => {
  const n = paidNotify({ appId: cfg.appId, sellerId: cfg.sellerId, outTradeNo: 'BA1', amount: '6.00' })
  const signed = signNotify(n, alipay.privatePem)
  assert.equal(verifyNotify(sdk, { ...signed }), true)
  assert.equal(verifyNotify(sdk, { ...signed, total_amount: '0.01' }), false)
  assert.equal(verifyNotify(sdk, signNotify(n, app.privatePem)), false)
  assert.equal(verifyNotify(sdk, { ...n }), false)
})

test('trade query: SDK-signed GET to the gateway, response signature verified by the SDK', async () => {
  let called = ''
  const okBody = signedResponse(
    'alipay_trade_query_response',
    { code: '10000', msg: 'Success', out_trade_no: 'BA1', trade_no: '2026', trade_status: 'TRADE_SUCCESS', total_amount: '6.00' },
    alipay.privatePem,
  )
  const fake = (async (url: string) => {
    called = url
    return new Response(okBody, { status: 200 })
  }) as unknown as typeof fetch
  const q = await queryTrade(sdk, 'BA1', fake)
  assert.match(called, /^https:\/\/openapi-sandbox\.dl\.alipaydev\.com\/gateway\.do\?/)
  assert.match(called, /method=alipay\.trade\.query/)
  assert.match(called, /sign=/)
  assert.deepEqual([q.verified, q.tradeStatus, q.totalAmount], [true, 'TRADE_SUCCESS', '6.00'])

  const forged = okBody.replace('"total_amount":"6.00"', '"total_amount":"0.01"')
  const q2 = await queryTrade(sdk, 'BA1', (async () => new Response(forged)) as unknown as typeof fetch)
  assert.equal(q2.verified, false)
  const q3 = await queryTrade(sdk, 'BA1', (async () => new Response('{"error_response":{"code":"40002"}}')) as unknown as typeof fetch)
  assert.equal(q3.verified, false)
  const q4 = await queryTrade(sdk, 'BA1', (async () => new Response('oops', { status: 502 })) as unknown as typeof fetch)
  assert.equal(q4.verified, false)
})
