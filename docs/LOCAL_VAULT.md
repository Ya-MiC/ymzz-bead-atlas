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
