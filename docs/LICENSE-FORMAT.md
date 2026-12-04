# 授權碼格式（Ed25519）— 與 ymz-atlas PR-A 對齊

狀態：PR-D 新增。對齊對象：Ya-MiC/ymz-atlas 分支 `fix/ed25519-license-rotation`（PR-A，另一位同事正在做；本文依該分支 2026-12-04 的草稿 `src-tauri/atlas-license/src/lib.rs` 與 `src/license-keyring.json`）。若 PR-A 合併前改了格式，兩邊要一起改。

## 共同信封（兩個產品完全相同的規則）

```
<PREFIX><payload_b64url>.<signature_b64url>
signature = Ed25519( ASCII("<PREFIX><payload_b64url>") )      # 前綴一起簽，作領域分隔
payload   = UTF-8 JSON
```

- base64url 無填充（RFC 4648 §5）。
- 驗證順序與 PR-A 相同：前綴 → 兩段 → 簽名長度 64 → JSON → `v == 1` → 公鑰環非空 → `kid` 未撤銷 → 找到 `kid` → 狀態非 revoked → **驗簽（verify_strict）** → 驗簽後才檢查 `prod` 與 `lid` 撤銷。

| 欄位 | 型別 | 說明 |
|---|---|---|
| `v` | 1 | 格式版本 |
| `kid` | string | 簽名鑰匙 ID；應用按它在公鑰環選公鑰 |
| `prod` | string | 產品標識（防跨產品重用） |
| `lid` | string | 授權 ID（撤銷單張用） |
| `ord` | string | 訂單號（`out_trade_no`） |
| `iat` | number | 簽發時間，Unix 秒 |
| `env` | `"sandbox"`（可選） | **只出現在沙箱簽發的授權碼**。PR-A 的 Rust `Claims` 沒有 `deny_unknown_fields`，會忽略此欄位，所以仍相容 |

## 各產品參數

| | ymz-atlas（PR-A） | ymzz-bead-atlas（PR-D） |
|---|---|---|
| 前綴 | `ATLAS2.` | `BEAD1.` |
| `prod` | `ymz-atlas` | `ymzz-bead-atlas` |
| 公鑰環 schema | `ymz.atlas.license-keyring/1` | `ymzz.bead-atlas.license-keyring/1` |
| 舊碼 | `ATLAS-XXXX-…` 全部作廢 | 無舊碼 |

兩個產品**不共用簽名鑰匙**；就算誤用，`prod` 與前綴也會讓授權碼在另一個產品驗不過（單元測試 `envelope is byte-compatible with ymz-atlas PR-A` 覆蓋）。

## 公鑰環（只含公鑰，可以進 Git／隨應用發佈）

```json
{
  "schema": "ymzz.bead-atlas.license-keyring/1",
  "product": "ymzz-bead-atlas",
  "keys": [
    { "kid": "bead-2026-12-a", "alg": "Ed25519", "publicKey": "<32 bytes raw, base64url>", "status": "active", "addedAt": "2026-12-04" }
  ],
  "revokedKids": [],
  "revokedLicenseIds": []
}
```

Worker 在 `GET /api/license/keyring` 提供同一份資料（`LICENSE_PUBLIC_KEYRING` 變數 + KV `revocations` 鍵合併後的撤銷清單）。

## 沙箱與正式嚴格分開

- 沙箱簽名鑰匙的 `kid` 一律以 `sandbox-` 開頭；Worker 拒絕用 `sandbox-` kid 簽正式訂單，也拒絕用正式 kid 簽沙箱訂單（workerd 測試 `sandbox order + production kid` 覆蓋）。
- 沙箱授權碼帶 `"env":"sandbox"`。應用端驗證預設拒絕 `env=sandbox` 或 `kid` 以 `sandbox-` 開頭的授權碼；**沙箱公鑰永遠不要放進隨應用發佈的公鑰環**。
- 原因：沙箱買家帳號人人可得（官方甚至提供匿名沙箱），若沙箱授權碼在正式版有效，等於免費授權。

## 私鑰與輪換

- 私鑰格式：PKCS#8 PEM（`-----BEGIN PRIVATE KEY-----`）。用 `workers/pay/scripts/gen-ed25519.mjs <kid>` **在本人電腦**產生；腳本只把私鑰寫成 0600 檔案、只印出公鑰環條目。
- 私鑰只放 Cloudflare Worker secret `LICENSE_ED25519_PRIVATE_KEY`（`wrangler secret put LICENSE_ED25519_PRIVATE_KEY < <kid>.private.pem`），不進 Git、不貼到聊天／Issue／PR／日誌。
- 輪換（與 PR-A 相同的五步）：① 新版應用先「加入」新公鑰；② Worker 換新私鑰與 `LICENSE_SIGNING_KID`；③ 再發一版把舊 `kid` 標成 `retired`（舊授權碼仍有效）；④ 洩漏時把該 `kid` 放進 `revokedKids`（KV `revocations` 立即生效於線上驗證；離線應用隨下一版生效）；⑤ 核對付款紀錄後為受影響訂單重簽。
