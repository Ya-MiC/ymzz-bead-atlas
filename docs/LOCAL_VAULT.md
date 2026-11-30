# 本機作品庫（BY-010）與 .byproj 專案檔（BY-011）

## 作品庫：IndexedDB `beads-yours` v1

套件：`packages/local-vault`（依賴 `idb` 8.0.4，ISC）。

| object store | key | index | 內容 |
|---|---|---|---|
| `projects` | `id` | `updatedAt` | 摘要欄位（標題、尺寸、豆數、品牌）＋ `json`（`serializeProject` 的輸出） |
| `assets` | `id` | `projectId` | 原圖等 Blob，屬於某件作品 |

規則：

- **寫入前驗證**：`saveProject` 先跑 `serializeProject`（含 `validateProject`），不合格丟 `VaultError('invalid')`，不寫入。
- **讀取必經遷移＋驗證**：`getProject` 一律走 `parseProject`。壞資料丟 `corrupt`；較新版本寫的檔丟「請更新」，不猜。
- **單一 transaction**：刪除作品時連同素材一起刪；寫入失敗不留半套。
- **樂觀鎖**：存檔帶 `expectedUpdatedAt`。另一個分頁先存過時丟 `conflict`，請使用者重新打開或另存。
- **配額**：`QuotaExceededError` 轉成 `quota`，提示匯出備份或刪除舊作品。
- **升級**：其他分頁要升級資料庫時（`blocking`），本分頁主動關閉連線。
- 介面文案（法律審核版）：「作品保存在这个浏览器里。清除浏览器的网站数据时，没导出的作品会一起删除，请定期导出备份。」

0.1.1 編輯器只編輯第一個部件（body）。`fromProject` 遇到色卡裡沒有的色號會拒絕開啟，不會靜默換色。

測試：`packages/local-vault/test/vault.test.ts`（fake-indexeddb，Apache-2.0，只在測試中使用）、`apps/web/src/test/vaultFlow.test.tsx`。

## .byproj 專案檔（BY-011）

套件：`packages/local-vault/src/byproj.ts`（依賴 `fflate` 0.8.3，MIT）。ZIP 內容：

| 路徑 | 必要 | 說明 |
|---|---|---|
| `manifest.json` | 是 | `format: "beads-yours.byproj"`、`formatVersion: 1`、`createdBy`、`projectId`、每個檔案的 `path`／`sha256`／`bytes` |
| `project.json` | 是 | `serializeProject` 輸出 |
| `assets/<id>.<png\|jpg\|webp\|gif>` | 否 | 原圖。**預設不帶**（隱私）；匯出面板選「含原图」才會帶上，`project.json` 的 `sourceAssetId` 也只在帶上時保留 |

匯出時固定 mtime 為作品的 `updatedAt`，同內容匯出的位元組相同。

匯入防護（每項都有測試，見 `packages/local-vault/test/byproj.test.ts`）：

- **zip-slip**：只接受白名單路徑（`manifest.json`、`project.json`、`assets/[A-Za-z0-9_-]{1,80}.(png|jpg|webp|gif)`）。絕對路徑、`..`、反斜線、磁碟代號、子目錄、控制字元、重複檔名一律拒絕。檔案只在記憶體中處理，不寫入檔案系統。
- **壓縮炸彈**：串流解壓、邊解邊數**實際**位元組（不相信 ZIP 宣告的大小）。上限：壓縮檔 50 MB、解壓總量 64 MB、單檔 40 MB（`project.json` 8 MB）、最多 64 個檔案、整體壓縮比 200 倍；超過立即停止。
- **完整性**：每個檔案都必須列在 manifest 裡，且 sha256 與大小相符；manifest 列了但缺檔也拒絕。
- **版本遷移**：`formatVersion` 或 `schemaVersion` 比目前新時拒絕並提示更新；舊版本走 `migrateProject`。未知欄位一律拒絕（`validateProject` 嚴格模式）。
- **不覆蓋**：作品 id 已存在時另存為「（导入副本）」；素材換新 id，`sourceAssetId` 跟著改。
