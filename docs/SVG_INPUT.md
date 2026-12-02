# SVG 輸入與「百度 Unlimited-SVG」查證

查證日期：2026-12-02。

## 使用者說的「百度 unlimited svg 0.5b 模型」是否存在？

**存在，但「0.5B」是每個詞元的激活參數，不是模型大小。**

| 項目 | 查到的內容 | 來源 |
|---|---|---|
| 名稱／發佈 | Unlimited-SVG，百度，2026-12-01 開源 | GitHub README Release；IT之家 |
| 做什麼 | 把任意圖片重畫成結構化、可編輯的 SVG | README |
| 參數 | 總參數約 3.34B（BF16），MoE，每詞元激活約 0.5B | DEV Community 解析（讀 config.json）；博客園 |
| 輸入 | 2048×2048 圖壓成 1024 個視覺 token；輸出可超過 10,000 token（上限 30,000） | README |
| 權重 | 單一 safetensors 約 6.7 GB | DEV Community |
| 授權 | MIT（權重與程式） | GitHub API `license: MIT`；DEV Community |
| 運行環境 | x86-64 Linux、NVIDIA 驅動、**可用 BF16 的 GPU**；README 範例直接 `.cuda()`，**沒有 CPU 路徑**；12 GB 顯存的社群實測可跑，16 GB 較穩 | README；DEV Community；博客園 |
| 預設 | 溫度 0（確定性）；圖表／CAD 用 0–0.3，照片用 0.5–0.8，避免重複迴圈 | README |
| 線上體驗 | Hugging Face Space 與官方 demo 存在；有第三方文章回報官方 demo 一度 403 | README；博客園 |
| 技術報告／benchmark | README 與模型卡沒有公開數據（「coming soon」） | 博客園 |

來源：
- https://github.com/baidu/Unlimited-SVG
- https://huggingface.co/baidu/Unlimited-SVG
- https://dev.to/alanwest/how-to-run-baidu-unlimited-svg-locally-image-to-editable-svg-on-a-12-gb-gpu-15k3
- https://www.cnblogs.com/badhope/p/23841089/baidu-unlimited-svg-3b-total-0-5b-active
- https://www.ithome.com/1/034/838.htm

**沒有查證的事**：畫質、複雜圖的成功率、SVG 合法率、30K 詞元的實際耗時——我們沒有 GPU，沒有實測，不寫進產品文案。

## 產品怎麼處理

> 2026-12-02 更新：網頁版新增「向量化模型」選擇面板（內建／瀏覽器內描摹／本機 Unlimited-SVG 服務／命令列指南），見 `docs/SVG_MODELS.md`。下面「本程式不執行任何模型」仍是**預設**行為；只有使用者自己選了本機服務，圖片才會送到他自己填的位址。

- 本程式**不執行任何模型**，也不下載模型。使用者自己在有 NVIDIA 顯卡的電腦上跑，再把得到的 `.svg` 上傳。
- 上傳畫面有一個可摺疊教程（`SvgGuide.tsx`），只寫上表中查證過的事實，並明講「線上演示會把圖片上傳到第三方」。
- 替代方案：VTracer（MIT，visioncortex/vtracer，GitHub API 查到 `MIT`）。Potrace 的 npm 版是 GPL-2.0，**不放進預設流程**。StarVector 的授權在 GitHub API 沒查到，**沒有查證，不推薦**。

## SVG 上傳的安全處理（`apps/web/src/engine/svg.ts`）

1. 只接受根元素是 `<svg>` 的 XML；拒絕 `<!ENTITY` 宣告；大小上限 5 MB。
2. 移除 `script`、`foreignObject`、`iframe`、`object`、`embed`、`audio`、`video`、`canvas`、`link`、`meta` 元素與含 `@import`／外部 `url()` 的 `<style>`。
3. 移除全部 `on*` 事件屬性；`href`／`xlink:href`／`src` 只保留 `#片段` 與 `data:image/`。
4. 用 `<img>` 載入（瀏覽器對 `<img>` 裡的 SVG 不執行腳本、不載入外部資源），畫到 canvas，長邊 2048 像素，轉成 PNG，之後和一般圖片同一條流程。
5. 測試：`src/test/svg.test.ts`（消毒規則）與 `e2e/sizes.spec.ts`（帶腳本與外部圖片的 SVG：沒有彈窗、沒有任何跨網域請求）。
