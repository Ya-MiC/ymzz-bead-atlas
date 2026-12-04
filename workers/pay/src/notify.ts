import { normalizeAmount, type PayConfig } from './config.ts'

/** Notify params are a form post; keep every field exactly as received (needed for signature verification). */
export function formToParams(form: FormData | URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of form.entries()) if (typeof v === 'string') out[k] = v
  return out
}

/** Only TRADE_SUCCESS / TRADE_FINISHED that are not refund / close / split events count as paid. */
export function isPaidTradeNotification(p: Record<string, string>): boolean {
  const paid = p.trade_status === 'TRADE_SUCCESS' || p.trade_status === 'TRADE_FINISHED'
  return paid && !p.out_biz_no && !p.gmt_refund && !p.refund_fee
}

/** app_id / seller come from runtime config, never from the order or the notification itself. */
export function businessFieldsMatch(
  order: { out_trade_no: string; amount: string },
  p: Record<string, string>,
  cfg: Pick<PayConfig, 'appId' | 'sellerId'>,
): { ok: true } | { ok: false; why: string } {
  if (p.app_id !== cfg.appId) return { ok: false, why: 'app_id' }
  if (p.out_trade_no !== order.out_trade_no) return { ok: false, why: 'out_trade_no' }
  const a = normalizeAmount(p.total_amount)
  if (!a || a !== normalizeAmount(order.amount)) return { ok: false, why: 'total_amount' }
  if (!p.seller_id || p.seller_id !== cfg.sellerId) return { ok: false, why: 'seller_id' }
  return { ok: true }
}

/** Safe log line: never the signature, never buyer identifiers. */
export function redactNotify(p: Record<string, string>): Record<string, string> {
  const keep = ['notify_type', 'notify_id', 'app_id', 'out_trade_no', 'trade_no', 'trade_status', 'total_amount']
  const out: Record<string, string> = {}
  for (const k of keep) if (p[k] !== undefined) out[k] = p[k]!
  return out
}
