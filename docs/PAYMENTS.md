# 付款與授權（支付寶 Vibe Pay · AI 網頁應用收款，¥6 買斷）

狀態：**沙箱實作完成，未部署，正式收款關閉。** 本文件不含任何密鑰值。

## 依據

- 官方 Skill：`npx -y @alipay/alipay-aipay@latest install`（2026-12-04 安裝的是 2.0.3）。本 Worker 依 Skill 的「AI 网页应用收款」本地契約實作：下單 `alipay.trade.page.pay`（`FAST_INSTANT_TRADE_PAY`，金額以元、兩位小數）、異步通知、交易查詢補單、同步回跳頁。沒有自己猜接口。
- 官方 Node.js SDK `alipay-sdk@4.14.0`：下單用 `pageExec(method, 'POST', …)`；通知驗簽用 `checkNotifySignV2(params)`（Skill 的 Node.js 範例）；查詢用 SDK 簽出請求網址（`pageExec(method, 'GET', …)`），由 Worker `fetch` 送出，再用 SDK 的 `checkResponseSign()` 驗回應簽名。原因：SDK 的 `exec()` 依賴 urllib，在 Workers 裡開不了 socket（實測錯誤 `options.ALPNProtocols is not implemented`）。
- 沙箱網關 `https://openapi-sandbox.dl.alipaydev.com/gateway.do`；正式網關 `https://openapi.alipay.com/gateway.do`。

## 架構（零 VPS）

```
瀏覽器 /pay ──POST /api/orders──▶ Worker ──(SDK 表單)──▶ 支付寶收銀台（沙箱）
                                   │  D1: orders / notify_events / licenses
支付寶 ──POST /api/alipay/notify──▶│  驗簽 → 核對 app_id / out_trade_no / 金額 / seller_id → 冪等標記已付 → Ed25519 簽發授權
瀏覽器 /pay/return ──GET /api/orders/:no（訂單 token）──▶ 顯示授權碼；沒收到通知時 POST /api/orders/:no/sync 主動查單
```

- Workers + D1（訂單）+ KV（撤銷清單）。R2 預設不開（只放官方便利包，絕不放使用者素材）。都在免費額度內。
- 價格只在伺服端（`PRICE_CNY`，預設 `6.00`），客戶端不能改。
- 訂單 token：建立訂單時發給瀏覽器（只存在 sessionStorage），D1 只存它的 SHA-256；查單與取授權碼都要帶。
- 冪等：`markPaid` 只會把 `WAIT_BUYER_PAY` 改成 `PAID` 一次；每張訂單最多一張授權（`licenses.out_trade_no UNIQUE`）；`notify_events.notify_id` 去重。
- 只有 `TRADE_SUCCESS`／`TRADE_FINISHED` 且不帶 `out_biz_no`／`refund_fee`／`gmt_refund` 才算付款成功；退款、關單通知只回 `success`，不改成已付。
- 日誌是結構化、去敏的：沒有密鑰、簽名、訂單 token、授權碼、買家帳號。
- `notify_url` 只有在 Worker 是公開 https 網址時才帶（Skill 規則：沒有公開位址就省略，不傳空值或佔位）；`return_url` 一律帶 `/pay/return`，但回跳只當「付款結束提示」，結果以驗簽通知或查單為準。

## 沙箱與正式的開關

| 變數 | 預設 | 說明 |
|---|---|---|
| `ALIPAY_ENV` | `sandbox` | `production` 時改用正式網關 |
| `LIVE_PAYMENTS_ENABLED` | `false` | 必須**恰好**是 `true` 才會在正式環境建單；否則回 503，通知也一律 `fail` |
| `LICENSE_SIGNING_KID` | `sandbox-2026-12-a` | 沙箱 kid 必須 `sandbox-` 開頭；kid 與訂單環境不符時拒絕簽發 |

正式收款（改 `ALIPAY_ENV`、`LIVE_PAYMENTS_ENABLED`、換正式 kid）**必須本人另外明確批准**，本 PR 不做。

## Secrets（只放 Cloudflare Worker secrets；本機測試放 `.dev.vars`，已 gitignore）

| 名稱 | 內容 |
|---|---|
| `ALIPAY_APP_ID` | 應用 APPID（沙箱或正式） |
| `ALIPAY_SELLER_ID` | 商家 PID（2088 開頭），用來核對通知的 `seller_id` |
| `ALIPAY_APP_PRIVATE_KEY` | 應用私鑰，PKCS#1 base64（Node.js SDK 格式；沙箱 JSON 的 `appPrivatePkcsKey`） |
| `ALIPAY_PUBLIC_KEY` | **支付寶公鑰**（不是應用公鑰） |
| `LICENSE_ED25519_PRIVATE_KEY` | Ed25519 簽名私鑰，PKCS#8 PEM（`scripts/gen-ed25519.mjs` 產生） |

範本：`workers/pay/.dev.vars.example`（只有佔位字）。

## 測試

| 指令 | 內容 | 是否連支付寶 |
|---|---|---|
| `npm test` | 單元：授權簽發／驗證（含與 PR-A 位元組相容）、金額、狀態判斷、業務欄位、SDK 表單、通知驗簽、查詢回應驗簽 | 否 |
| `npm run test:worker` | 在 workerd（`wrangler dev --local`，本機 D1/KV）跑完整流程：建單 → 7 種壞通知一律 `fail` → 等待／退款通知不改狀態 → 正確簽名的 `TRADE_SUCCESS` → 已付 → 一張 Ed25519 授權 → 重送冪等；正式環境關閉；kid 與環境不符拒簽；日誌無密鑰 | 否（**模擬簽名通知，測試用 RSA 鑰匙，不是真實交易**） |
| `npm run build` | `wrangler deploy --dry-run`，只打包不上傳 | 否 |
| `ALIPAY_SANDBOX_CONFIG=… node test/sandbox/smoke.ts` | **真實沙箱**：Worker 用沙箱應用私鑰簽的下單表單送到沙箱網關，確認被接受並導到沙箱收銀台；主動查單到沙箱網關並用沙箱支付寶公鑰驗回應簽名 | 是（沙箱，無真實資金，不付款） |

沙箱「付款」那一步要人用沙箱買家帳號在瀏覽器完成（官方：收銀台帳號登入，或僅限 Android 的沙箱支付寶掃碼）。完成前狀態記為「沙箱付款待本人體驗」，不寫「沙箱測試通過」。沙箱成交不算銷售。

## 部署（本人操作；我們不代登 Cloudflare）

```sh
cd workers/pay
npx wrangler login                                   # 本人
npx wrangler d1 create bead-atlas-pay                # 把印出的 database_id 填進 wrangler.toml
npx wrangler kv namespace create LICENSE_KV          # 把印出的 id 填進 wrangler.toml
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put ALIPAY_APP_ID
npx wrangler secret put ALIPAY_SELLER_ID
npx wrangler secret put ALIPAY_APP_PRIVATE_KEY
npx wrangler secret put ALIPAY_PUBLIC_KEY
npx wrangler secret put LICENSE_ED25519_PRIVATE_KEY < sandbox-2026-12-a.private.pem
npx wrangler deploy                                  # 沙箱；得到 https://bead-atlas-pay.<子網域>.workers.dev
```

部署後把 Worker 網址填進 `PUBLIC_BASE_URL`（讓 `notify_url` 生效），再用沙箱買家帳號打開 `<Worker>/pay` 付一次。

## 正式上線前（之後，需另外批准）

支付寶開放平台建立正式網頁應用並簽約「AI 网页应用收款」（或 Skill 引導的 Vibe Pay 基礎收款開通），完成企業／個人認證（KYC）、設定應用公鑰並取得支付寶公鑰、必要時申請套件白名單；網站是否需要 ICP 備案仍待核實。然後產生**正式** Ed25519 鑰匙（kid 不以 `sandbox-` 開頭）、把公鑰加進應用公鑰環、換 secrets、改 `ALIPAY_ENV=production` 與 `LIVE_PAYMENTS_ENABLED=true`。最小真實驗證若要做，標成「本人測試單」，不算銷售。
