# 資料模型（BY-004）

狀態：[BUILD] 型別與驗證已建置並有單元測試；尚未接到 UI、IndexedDB 或 DSH 插件。

| 檔案 | 內容 |
|---|---|
| `packages/domain/src/types.ts` | `BeadProject`、`PartGroup`、`PhysicalMaterialSpec`、`Palette`／`PaletteColor`、`PressProfile` |
| `packages/domain/src/validate.ts` | `validateProject`／`validatePartGroup`／`validatePalette`／`validatePressProfile`，回傳每個錯誤的路徑 |
| `packages/domain/src/serialize.ts` | `serializeProject`（不合法就拋錯，不寫出）、`parseProject`、`migrateProject` |
| `schemas/*.schema.json` | JSON Schema 2020-12，與 TS 驗證一一對應 |

## 規則
- `schemaVersion` 目前是 1。較新版本寫出的專案一律拒絕並提示更新，不猜測欄位。
- 一個專案至少一個 PartGroup；group id 不可重複。每組各自記錄品牌、系列、**實際珠徑**（mm，範圍 (0, 20]）、板型和色卡 id。所以同一作品可以有 5 mm 身體加 2.6 mm 裝飾。
- `cells` 為列優先（row-major），長度＝寬×高；`null`＝空背景不放豆。色號的品牌範圍由該組的 `paletteId` 決定。材料統計不得只用色號當 key。
- 網格 1–2048 格。Python 引擎與 golden 對照仍是 1–300；超過 300 的圖只有網頁版的 TypeScript 引擎，沒有 Python 對照（見 BEAD_SIZES.md）。
- 未知欄位視為錯誤（與 `additionalProperties: false` 一致），避免匯入時靜默丟資料。
- JSON Schema 表達不了的規則（cells 長度、group id 唯一、色號唯一）只在 TS 驗證，並以 `$comment` 標註。
- 珠徑／板型相容性（BY-013）、BOM（BY-012）、`.byproj` ZIP（BY-011）尚未建置。
