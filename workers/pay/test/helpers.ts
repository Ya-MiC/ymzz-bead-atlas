/** Test-only keys, generated in memory on every run. Nothing here is a real credential. */
import { createSign, generateKeyPairSync } from 'node:crypto'

const body = (pem: string) => pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')

export function rsaPair() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return {
    /** PKCS#1 body, the format the Node.js alipay-sdk takes (sandbox field appPrivatePkcsKey) */
    privatePkcs1: body(privateKey.export({ type: 'pkcs1', format: 'pem' }) as string),
    publicSpki: body(publicKey.export({ type: 'spki', format: 'pem' }) as string),
    privatePem: privateKey.export({ type: 'pkcs1', format: 'pem' }) as string,
  }
}

export function ed25519Pem(): { pem: string; x: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return { pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, x: publicKey.export({ format: 'jwk' }).x! }
}

/** Signs a notification the way Alipay does (RSA2): sorted k=v of every field except sign / sign_type. */
export function signNotify(params: Record<string, string>, privatePem: string): Record<string, string> {
  const content = Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'sign_type')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  const s = createSign('RSA-SHA256')
  s.update(content, 'utf8')
  return { ...params, sign_type: 'RSA2', sign: s.sign(privatePem, 'base64') }
}

/** A gateway response {"<method>_response":{…},"sign":"…"} signed over the inner JSON text. */
export function signedResponse(key: string, inner: Record<string, string>, privatePem: string): string {
  const innerText = JSON.stringify(inner)
  const s = createSign('RSA-SHA256')
  s.update(innerText, 'utf8')
  return `{"${key}":${innerText},"sign":"${s.sign(privatePem, 'base64')}"}`
}

export function paidNotify(o: { appId: string; sellerId: string; outTradeNo: string; amount: string; notifyId?: string }) {
  return {
    notify_time: '2026-12-04 19:00:00',
    notify_type: 'trade_status_sync',
    notify_id: o.notifyId ?? `n-${o.outTradeNo}`,
    charset: 'utf-8',
    version: '1.0',
    app_id: o.appId,
    seller_id: o.sellerId,
    out_trade_no: o.outTradeNo,
    trade_no: `2026120422001${o.outTradeNo.slice(-8)}`,
    trade_status: 'TRADE_SUCCESS',
    total_amount: o.amount,
    subject: 'Beads, Yours 官方便利包（買斷）',
    gmt_payment: '2026-12-04 19:00:00',
  }
}
