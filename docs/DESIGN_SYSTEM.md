# Beads, Yours 設計系統（BY-003）

狀態：[BUILD] 已用於 `apps/web` 0.1.1 開發版首頁。唯一真源是 `apps/web/src/styles/tokens.css`；元件樣式只能引用 token。

## 來源與授權
| 來源 | 用了什麼 | 授權 |
|---|---|---|
| 自有 `ymzz-loop` | 紙色暖中性色盤（Sky、Lotus、Paper……Ink），規格 §12.1 | 自有 |
| 自有 `ymzz-wenrun-design-skill` loop-editorial | 流體字級階梯 12→13／16→17／20→21／24→28／28→40／36→64 | 自有，MIT |
| Ludi-Herry 設計規範（desktop-agent-ui、b-end、mobile） | 只取原則：字級數上限、12px 下限、相鄰字級差、等寬數字、4px 網格、巢狀圓角、行內圖示 1/8 下沉 | 未複製任何檔案 |
| 字體 | 只寫字體堆疊（Inter／Noto Sans／系統字），**不打包字體檔** | 不涉及字體授權 |

## 規則
1. **字級**：App 介面每頁最多 4 級：`--t-xs` 說明／表頭／色號，`--t-base` 正文，`--t-lg` 區塊標題與數據，`--t-2xl` 頁面主標。長展示頁（官網，BY-017）最多 6 級，可再加 `--t-xl`、`--t-3xl`。12px 是下限；相鄰級差 ≥ 4px。
2. **字體**：全部無襯線（使用者 2026-11-29 指定）。規格 §12.1 的 Fraunces 展示字暫不採用；如需使用，只能另開 PR，並核對字體授權。
3. **數字**：全頁 `tabular-nums lining-nums`；表格數量靠右；色號、HEX 用等寬字。
4. **間距**：只用 `--space-*`（4px 倍數）。實測 0.1.1 首頁 1440／390 沒有任何不在網格上的內外距。
5. **圓角**：8／12／16／24／pill，都是 4 的倍數。規格 §12.3 原提案為 6／10，因不在 4px 網格上而改用 8／12。巢狀時內層圓角 ≈ 外層 − 內距（panel 24 → 畫布 16；手機 16 → 12）。
6. **顏色與對比**（WCAG 2.x，實算）：

   | 前景 / 背景 | 比值 | 用途 |
   |---|---:|---|
   | text `#3D3833` / surface `#F8F6EF` | 10.72 | 正文 |
   | text-secondary `#6E675E` / surface | 5.16 | 次要文字（含 12–13px 說明） |
   | text-secondary / bg `#ECE7DC` | 4.52 | 頁面底上的次要文字 |
   | text-muted `#81786E` / surface | 4.01 | **未達 AA，只用於圖示、邊框，不用於文字** |
   | ink-3 `#9C948A` / surface | 2.77 | 不用於文字 |
   | 暗色 text `#E6E1D5` / surface `#352E25` | 10.26 | 正文 |
   | 暗色 text-secondary `#B3AC9F` / surface | 5.94 | 次要文字 |

7. **陰影**：一般面板平面，只用細邊框；`--shadow-overlay` 只給真正的浮層（BY-009 懸浮豆、彈窗）。
8. **動效**：`--ease-standard` = 文潤 ink 曲線，120／240／400 ms；`prefers-reduced-motion: reduce` 時全部歸零。
9. **主題**：跟隨系統 `prefers-color-scheme`。`<html data-theme="light|dark">` 可以強制指定。
10. **觸控**：可點元件最小高度 44px（`--tap-min`）；頁面左右內距含 safe-area。
11. **豆色是資料不是 UI 色**：畫布上的豆色來自色卡；棋盤格、高光用 token，暗色主題自動跟隨。

## 驗收紀錄（0.1.1，Chromium，box）
| 視口 | 主題 | 字級 px | 不在網格上的間距 | 橫向溢出 | console 錯誤 |
|---|---|---|---:|---|---:|
| 1440 | 淺／暗 | 13, 17, 21, 40 | 0 | 無 | 0 |
| 390 | 淺／暗 | 12, 16, 20, 28 | 0 | 無 | 0 |

截圖：`docs/screenshots/0.1.1/web-{1440,390}-{light,dark}.png`。Safari、Firefox、實體手機尚未驗證。
