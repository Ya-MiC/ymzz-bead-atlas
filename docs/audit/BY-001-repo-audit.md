# BY-001 倉庫／npm／文件一致性稽核

日期：2026-11-30（首爾時間 UTC+9）。基準：`main` 16aee36。證據等級：A＝從 registry／倉庫／命令輸出讀回；B＝由程式碼推論；C＝未驗證。

## 讀回的事實
| 項目 | 值 | 證據 |
|---|---|---|
| npm `@ymzz/bead-atlas` | `latest` = 0.1.0，MIT | `npm view` [A] |
| `package.json` `private` | 沒有此欄位；`publishConfig.access` = public | 檔案 [A] |
| `packageManager` | `pnpm@11.28.5`（與規格 §10.3 一致） | 檔案＋`npx pnpm@11.28.5 --version` [A] |
| DSH npm | `latest` = `next` = 0.2.2-rc.5；`alpha` = 0.2.3-alpha.3 | `npm view @deepseek-ai/dsh dist-tags` [A] |
| 色卡 | `brands.json` 15 個品牌／系列；15 份 CSV 共 2,093 列 | 實數 [A] |
| CI | `.github/workflows/ci.yml` 只跑 Python 測試與 SkillPay ZIP；不跑 Node typecheck／vitest | 檔案 [A] |

## 本 PR 已修正的矛盾
1. `docs/DSH-PLUGIN.md` §1 寫「未發佈到 npm……`private: true`」。實際沒有 `private` 欄位，0.1.0 已發佈。已修正。
2. `README.md` §8 寫「要等作者發佈後才能用方法 A」「（發佈後可用）」。已改為 0.1.0 已發佈。
3. `docs/DSH-PLUGIN.md` 寫 rc.5 是「npm latest」但沒有日期。已補核對日期與 alpha 標籤。

## 未在此修正（需另開並經批准的 PR）
1. **Python `coordinates.csv` 錯誤 [B]**：空格（透明）列的 `row` 寫成 `(index % width) + 1`，與 `column` 相同；應為 `index // width + 1`。有豆的格正確。修正要改 `scripts/convert.py`，會改變 SkillPay ZIP 的 `content_sha256`，須本人批准。
2. **CI 缺口**：CI 不跑 Node typecheck／vitest。建議另開 PR 新增 `node` job。
3. README 品牌列表「Hama Midi、Mini、Maxi、Perler、Mini、Caps」有兩個「Mini」，語意不清。屬文字問題，之後再改。

## 新增
- `AGENTS.md`（取自規格 §20，另加已核實的倉庫事實一節）。
