-- Orders, notification events (idempotency) and issued licenses. D1 free tier.
CREATE TABLE IF NOT EXISTS orders (
  out_trade_no TEXT PRIMARY KEY,
  env TEXT NOT NULL CHECK (env IN ('sandbox', 'production')),
  amount TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('WAIT_BUYER_PAY', 'PAID', 'CLOSED')),
  token_hash TEXT NOT NULL,
  trade_no TEXT,
  paid_via TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE TABLE IF NOT EXISTS notify_events (
  notify_id TEXT PRIMARY KEY,
  out_trade_no TEXT NOT NULL,
  trade_no TEXT,
  trade_status TEXT,
  paid_event INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS licenses (
  license_id TEXT PRIMARY KEY,
  out_trade_no TEXT NOT NULL UNIQUE,
  kid TEXT NOT NULL,
  env TEXT NOT NULL,
  token TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, created_at);
