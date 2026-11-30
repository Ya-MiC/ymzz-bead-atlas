# 匯出格式（BY-016a，單色卡）

匯出的都是編輯器**當前**的內容（含未保存的改動），全部在瀏覽器裡產生，不經過任何伺服器。程式在 `apps/web/src/features/export/formats.ts`。

| 格式 | 檔名 | 內容 |
|---|---|---|
| 图纸 PNG（預設） | `作品名.png` | 標題、色卡·格數·豆數·色數、行列尺規（每 5 格標號）、每 10 格粗線、材料圖例。每格 20 px。固定淺色列印主題，豆的顏色和畫面用同一套繪製程式（`drawAll`）；沒有透明像素。 |
| 材料表 CSV | `作品名.csv` | UTF-8 BOM、CRLF。欄位：`brand,code,name,reference_hex,count`，按數量由多到少。以 `= + - @`、Tab 或 CR 開頭的值前面加 `'`，防止試算表公式注入。 |
| 图纸数据 JSON | `作品名.json` | 見下方。 |
| 专案档 .byproj | `作品名.byproj` | 見 `docs/LOCAL_VAULT.md`；預設不含原圖。 |

`reference_hex`／`referenceHex` 是色卡的參考色，螢幕和印刷都會有色差，買豆以色號為準。

## JSON（`beads-yours.pattern` 第 1 版）

```json
{
  "format": "beads-yours.pattern",
  "formatVersion": 1,
  "title": "作品名",
  "brand": { "id": "mard", "name": "MARD", "beadDiameterMm": 5 },
  "paletteId": "…",
  "grid": { "width": 32, "height": 23 },
  "cells": ["A1", null, "…"],
  "materials": [{ "code": "A1", "name": "…", "referenceHex": "#FFFFFF", "count": 12 }],
  "totalBeads": 702
}
```

`cells` 按列優先（第 0 列從左到右，再第 1 列…），長度 = `width × height`；`null` 是空格。
