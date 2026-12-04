/**
 * Alipay calls, following the official alipay-aipay Skill (Vibe Pay · AI 网页应用收款):
 * - order: alipay.trade.page.pay via the official Node.js SDK `pageExec(method, 'POST', …)` (HTML form the browser submits),
 *   product_code FAST_INSTANT_TRADE_PAY, amount in yuan with two decimals.
 * - notify: verified with the SDK's `checkNotifySignV2(params)` (the Skill's Node.js example).
 * - query: alipay.trade.query. The SDK's `exec()` uses urllib, which cannot open sockets inside Workers
 *   ("options.ALPNProtocols is not implemented"), so the SDK builds and signs the request (`pageExec(method, 'GET', …)`),
 *   the Worker sends it with fetch(), and the SDK's own `checkResponseSign()` verifies the response.
 */
import { AlipaySdk } from 'alipay-sdk'
import type { PayConfig } from './config.ts'

export function makeSdk(cfg: PayConfig): AlipaySdk {
  return new AlipaySdk({
    appId: cfg.appId,
    privateKey: cfg.appPrivateKey,
    alipayPublicKey: cfg.alipayPublicKey,
    gateway: cfg.gateway,
    signType: 'RSA2',
    keyType: 'PKCS1',
    camelcase: false,
  })
}

export function pagePayForm(
  sdk: AlipaySdk,
  o: { outTradeNo: string; amount: string; subject: string; notifyUrl?: string; returnUrl?: string },
): string {
  const params: Record<string, unknown> = {
    bizContent: {
      out_trade_no: o.outTradeNo,
      total_amount: o.amount,
      subject: o.subject,
      product_code: 'FAST_INSTANT_TRADE_PAY',
    },
  }
  // Skill rule: omit notify_url when there is no public address; never pass undefined / empty / placeholder.
  if (o.notifyUrl) params.notifyUrl = o.notifyUrl
  if (o.returnUrl) params.returnUrl = o.returnUrl
  return sdk.pageExec('alipay.trade.page.pay', 'POST', params as never)
}

export function verifyNotify(sdk: AlipaySdk, params: Record<string, string>): boolean {
  try {
    return sdk.checkNotifySignV2(params) === true
  } catch {
    return false
  }
}

export interface TradeQueryResult {
  /** true only when the response signature was verified with the Alipay public key. */
  verified: boolean
  code?: string
  subCode?: string
  tradeStatus?: string
  totalAmount?: string
  outTradeNo?: string
  tradeNo?: string
}

export async function queryTrade(
  sdk: AlipaySdk,
  outTradeNo: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TradeQueryResult> {
  const url = sdk.pageExec('alipay.trade.query', 'GET', { bizContent: { out_trade_no: outTradeNo } } as never)
  const res = await fetchImpl(url, { method: 'GET', headers: { accept: 'application/json' } })
  const raw = await res.text()
  if (res.status !== 200) return { verified: false }
  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return { verified: false }
  }
  const key = 'alipay_trade_query_response'
  const data = (body[key] ?? body.error_response) as Record<string, string> | undefined
  const sign = typeof body.sign === 'string' ? body.sign : ''
  if (!data || !body[key] || !sign) return { verified: false, code: data?.code, subCode: data?.sub_code }
  try {
    sdk.checkResponseSign(raw, key, sign, res.headers.get('trace_id') ?? '')
  } catch {
    return { verified: false, code: data.code, subCode: data.sub_code }
  }
  return {
    verified: true,
    code: data.code,
    subCode: data.sub_code,
    tradeStatus: data.trade_status,
    totalAmount: data.total_amount,
    outTradeNo: data.out_trade_no,
    tradeNo: data.trade_no,
  }
}
