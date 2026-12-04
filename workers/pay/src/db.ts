import type { D1Database } from './env.ts'

export interface OrderRow {
  out_trade_no: string
  env: 'sandbox' | 'production'
  amount: string
  subject: string
  status: 'WAIT_BUYER_PAY' | 'PAID' | 'CLOSED'
  token_hash: string
  trade_no: string | null
  paid_via: string | null
  created_at: number
  paid_at: number | null
}
export interface LicenseRow {
  license_id: string
  out_trade_no: string
  kid: string
  env: string
  token: string
  issued_at: number
  revoked_at: number | null
}

export async function insertOrder(db: D1Database, o: Omit<OrderRow, 'trade_no' | 'paid_via' | 'paid_at' | 'status'>) {
  await db
    .prepare(
      'INSERT INTO orders (out_trade_no, env, amount, subject, status, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(o.out_trade_no, o.env, o.amount, o.subject, 'WAIT_BUYER_PAY', o.token_hash, o.created_at)
    .run()
}

export function getOrder(db: D1Database, outTradeNo: string) {
  return db.prepare('SELECT * FROM orders WHERE out_trade_no = ?').bind(outTradeNo).first<OrderRow>()
}

/** Returns true when this call changed the order to PAID (idempotent: later calls return false). */
export async function markPaid(db: D1Database, outTradeNo: string, tradeNo: string, via: 'notify' | 'query', now: number) {
  const r = await db
    .prepare("UPDATE orders SET status = 'PAID', trade_no = ?, paid_via = ?, paid_at = ? WHERE out_trade_no = ? AND status = 'WAIT_BUYER_PAY'")
    .bind(tradeNo, via, now, outTradeNo)
    .run()
  return (r.meta.changes ?? 0) > 0
}

/** Records a notification once. Returns false when notify_id was already seen. */
export async function insertNotifyOnce(
  db: D1Database,
  e: { notify_id: string; out_trade_no: string; trade_no: string; trade_status: string; paid_event: boolean; now: number },
) {
  const r = await db
    .prepare(
      'INSERT OR IGNORE INTO notify_events (notify_id, out_trade_no, trade_no, trade_status, paid_event, received_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(e.notify_id, e.out_trade_no, e.trade_no, e.trade_status, e.paid_event ? 1 : 0, e.now)
    .run()
  return (r.meta.changes ?? 0) > 0
}

export function getLicenseByOrder(db: D1Database, outTradeNo: string) {
  return db.prepare('SELECT * FROM licenses WHERE out_trade_no = ?').bind(outTradeNo).first<LicenseRow>()
}

/** One license per order (UNIQUE out_trade_no); a concurrent second insert is ignored. */
export async function insertLicense(db: D1Database, l: Omit<LicenseRow, 'revoked_at'>) {
  await db
    .prepare('INSERT OR IGNORE INTO licenses (license_id, out_trade_no, kid, env, token, issued_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(l.license_id, l.out_trade_no, l.kid, l.env, l.token, l.issued_at)
    .run()
}
