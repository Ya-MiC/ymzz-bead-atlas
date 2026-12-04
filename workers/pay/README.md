# workers/pay — 支付寶 Vibe Pay 沙箱收款＋Ed25519 授權（Cloudflare Worker）

- 說明：[docs/PAYMENTS.md](../../docs/PAYMENTS.md)；授權碼格式（與 ymz-atlas PR-A 對齊）：[docs/LICENSE-FORMAT.md](../../docs/LICENSE-FORMAT.md)
- 預設沙箱，正式收款關閉（`LIVE_PAYMENTS_ENABLED=false`）。密鑰只放 Worker secrets／本機 `.dev.vars`（gitignore），範本見 `.dev.vars.example`。
- `npm ci && npm run typecheck && npm test && npm run test:worker && npm run build`
