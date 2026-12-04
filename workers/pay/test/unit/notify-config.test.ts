import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeAmount, payConfig, PRODUCTION_GATEWAY, SANDBOX_GATEWAY } from '../../src/config.ts'
import type { Env } from '../../src/env.ts'
import { businessFieldsMatch, isPaidTradeNotification, redactNotify } from '../../src/notify.ts'

const secrets = { ALIPAY_APP_ID: '9021000000000000', ALIPAY_SELLER_ID: '2088000000000000', ALIPAY_APP_PRIVATE_KEY: 'x', ALIPAY_PUBLIC_KEY: 'y' }
const env = (o: Partial<Env>) => ({ ...secrets, ...o }) as Env

test('amount normalisation (no floats)', () => {
  assert.equal(normalizeAmount('6'), '6.00')
  assert.equal(normalizeAmount('6.0'), '6.00')
  assert.equal(normalizeAmount(' 006.00 '), '6.00')
  assert.equal(normalizeAmount('6.001'), null)
  assert.equal(normalizeAmount('-6'), null)
  assert.equal(normalizeAmount('6e0'), null)
})

test('sandbox by default; price is server-side 6.00', () => {
  const c = payConfig(env({}))
  assert.equal(c.env, 'sandbox')
  assert.equal(c.gateway, SANDBOX_GATEWAY)
  assert.equal(c.price, '6.00')
})

test('production is closed unless LIVE_PAYMENTS_ENABLED is exactly "true"', () => {
  assert.throws(() => payConfig(env({ ALIPAY_ENV: 'production' })), /live payments are disabled/)
  assert.throws(() => payConfig(env({ ALIPAY_ENV: 'production', LIVE_PAYMENTS_ENABLED: 'TRUE' })), /disabled/)
  assert.equal(payConfig(env({ ALIPAY_ENV: 'production', LIVE_PAYMENTS_ENABLED: 'true' })).gateway, PRODUCTION_GATEWAY)
  assert.throws(() => payConfig(env({ ALIPAY_ENV: 'prod' })), /must be/)
})

test('missing secrets are reported by name only', () => {
  assert.throws(() => payConfig({} as Env), /missing secrets: ALIPAY_APP_ID, ALIPAY_SELLER_ID, ALIPAY_APP_PRIVATE_KEY, ALIPAY_PUBLIC_KEY/)
})

test('paid status only for TRADE_SUCCESS / TRADE_FINISHED that are not refund events', () => {
  assert.equal(isPaidTradeNotification({ trade_status: 'TRADE_SUCCESS' }), true)
  assert.equal(isPaidTradeNotification({ trade_status: 'TRADE_FINISHED' }), true)
  assert.equal(isPaidTradeNotification({ trade_status: 'WAIT_BUYER_PAY' }), false)
  assert.equal(isPaidTradeNotification({ trade_status: 'TRADE_CLOSED' }), false)
  assert.equal(isPaidTradeNotification({ trade_status: 'TRADE_SUCCESS', out_biz_no: 'r1', refund_fee: '6.00', gmt_refund: 'x' }), false)
})

test('business checks: app_id, out_trade_no, amount, seller from config', () => {
  const order = { out_trade_no: 'BA1', amount: '6.00' }
  const cfg = { appId: secrets.ALIPAY_APP_ID, sellerId: secrets.ALIPAY_SELLER_ID }
  const p = { app_id: cfg.appId, out_trade_no: 'BA1', total_amount: '6.00', seller_id: cfg.sellerId }
  assert.deepEqual(businessFieldsMatch(order, p, cfg), { ok: true })
  assert.deepEqual(businessFieldsMatch(order, { ...p, total_amount: '0.01' }, cfg), { ok: false, why: 'total_amount' })
  assert.deepEqual(businessFieldsMatch(order, { ...p, app_id: '1' }, cfg), { ok: false, why: 'app_id' })
  assert.deepEqual(businessFieldsMatch(order, { ...p, seller_id: '2088999' }, cfg), { ok: false, why: 'seller_id' })
  assert.deepEqual(businessFieldsMatch(order, { ...p, out_trade_no: 'BA2' }, cfg), { ok: false, why: 'out_trade_no' })
})

test('log redaction drops the signature and buyer fields', () => {
  const r = redactNotify({ sign: 'S', buyer_logon_id: 'b***@x', buyer_id: '2088', out_trade_no: 'BA1', trade_status: 'TRADE_SUCCESS' })
  assert.deepEqual(r, { out_trade_no: 'BA1', trade_status: 'TRADE_SUCCESS' })
})
