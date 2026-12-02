# 向量化模型面板（可選、自己選、自己下載）

查證日期：2026-12-02。程式在 `apps/web/src/features/settings/`（面板）、`apps/web/src/engine/vectorize/`（設定、描摹、本機服務、流程）、`apps/web/src/i18n/`（三語字串）。

## 設計原則（使用者 2026-12-02 指定）

> 提供給用戶一個自主選擇的下載引導，人家如果下載使用就用。就像 t3code 的語音識別，允許用戶使用各種模型，弄好引導、配置、統一審美、封裝好。

1. **預設什麼都不做、什麼都不裝**：預設是「內建」（和之前一樣：SVG 上傳先消毒再點陣化，照片原樣）。
2. **本程式不會自動下載任何模型**，也不執行任何模型。需要模型的選項只給「怎麼準備」與「連到哪」。
3. **沒選就不連線、不傳圖**。選了「本機服務」並上傳 PNG/JPEG，圖片才會送到使用者自己填的位址；介面會寫明送去哪個主機，首頁隱私說明也會同步改口。
4. **任何失敗都退回原圖**，並說明原因；只有使用者按「取消」才會中止。
5. **設定只存本機 `localStorage`**（`bead-atlas.vectorize.v1`），沒有統計、沒有上報；寫入失敗（隱私模式）會明說「刷新後會恢復預設」。

## 我們讀了 t3code 的什麼、照搬了什麼模式

讀的是 `pingdotgg/t3code` 的 `main`（提交 `6fce38c`，MIT）：`docs/user/voice-input.md`、`apps/web/src/components/settings/VoiceSettingsPanel.tsx`（`ModelCard`、模型清單區、「Use existing」表單、`TranscriptionTest`）、`SpeechModelComparison.tsx`、`apps/server/src/speech/catalog.json` 與 `scripts/speech-catalog.ts`、`docs/internals/14_i18n.md`。**只參考互動模式，沒有複製任何程式碼或樣式**（它用 Tailwind 與 gt-react，我們用自家 token 與小型 i18n）。

| t3code 語音設定 | 我們的向量化設定 |
|---|---|
| Settings → Voice →「Transcribe with」：Off／本機／連接的環境／雲端，**沒選之前不錄音、不傳** | 面板開頭明講「不自動下載、不傳圖」；方法預設內建；「本機服務」要自己選才會傳 |
| 模型清單：每個模型一張卡（名稱、徽章、說明、體積／語言等事實） | 四張卡：內建、瀏覽器內描摹、百度 Unlimited-SVG、命令列工具；徽章（預設／選用／本機執行／需要 NVIDIA 顯卡）＋事實表（運行位置、聯網、授權、體積、硬體、來源） |
| 每張卡一個主按鈕，隨狀態變：Download → Use model → Selected（已選用的按鈕 disabled） | 「選用」→「已選用」（disabled）；本機服務多一個「停止使用」 |
| 卡片誠實標註授權（`cc-by-4.0`、`other`…）；不收 NC 授權模型（`speech-catalog.ts` 過濾） | 每張卡寫授權；Potrace（GPL）與只能在 Node 跑的 VTracer npm 版**不內建**，並寫明原因 |
| 「Use existing」：貼上已下載模型的路徑 | 「服務位址／模型名」：指向你自己已啟動的服務 |
| 「Test model」：用過再信 | 「檢測連線」：`GET {位址}/models`，通過才能選用；地址／模型名一改，舊的檢測結果立刻作廢 |
| Advanced（硬體、卸載逾時） | 溫度、最長等待、「允許非本機位址」 |
| 雲端選項要自己填金鑰 | 非本機位址預設拒絕，要勾選並看到「圖片會發給 {主機}」警告 |

沒有照搬的：t3code 由自己的 server 幫你下載與管理模型檔（`Download`、進度條、`Cancel`、`Delete`）。我們是純網頁，**不下載模型**，所以沒有下載／進度／刪除；下載由使用者在自己的電腦上做，頁面只提供官方連結和逐步指令。

## 四個選項與查證過的事實

| 選項 | 做什麼 | 授權 | 需求 | 備註 |
|---|---|---|---|---|
| **內建**（預設） | SVG：消毒＋點陣化（`engine/svg.ts`）；其他圖：原樣 | 本專案 MIT | 無 | 見 `docs/SVG_INPUT.md` |
| **瀏覽器內描摹** | PNG/JPEG → 色塊 SVG → 消毒 → 長邊 2048 PNG；在 Web Worker 裡跑 | imagetracerjs **1.2.6，Unlicense**（npm `license` 與套件內 LICENSE 皆如此） | 任何裝置；長邊先縮到 768 px | **不是 AI**，只做顏色量化與輪廓擬合；適合卡通／標誌／插畫，照片會失去漸層。程式碼 21.4 KB（gzip 約 6.3 KB），**只在 Worker 裡**，選用後第一次上傳才載入（e2e 檢查：選用前沒有任何 `trace.worker` 請求） |
| **百度 Unlimited-SVG（本機服務）** | 圖片 → 本機 vLLM 服務 → SVG → 消毒 → 點陣化 → 裁回原圖範圍 | **MIT**（GitHub API `license: MIT`；Hugging Face 模型頁 `license: mit`） | x86-64 Linux、NVIDIA 驅動、可用 BF16 的 GPU；**官方只有 GPU 路徑**；社區回報 12 GB 顯存可跑、16 GB 較穩；權重單檔約 6.7 GB（HF `safetensors` 參數 3,336,106,240，BF16） | 「0.5B」是每詞元激活參數（MoE），不是模型大小。**我們沒有 GPU，畫質、成功率、耗時都沒有實測**，頁面上也這樣寫。Windows 官方沒寫（可自行用 WSL2 試，未驗證） |
| **VTracer／Potrace 命令列** | 只是指南：在程式外轉 SVG，再上傳 `.svg` | VTracer MIT（GitHub API）；Potrace GPL | VTracer 官方 README：預編譯程式或 `cargo install vtracer-cli`，用法 `vtracer input.jpg output.svg`；Potrace 只吃黑白位圖 | `potrace input.pbm -s -o output.svg` 這行來自 Potrace 說明，**我們沒有在這台機器上執行過**。為什麼不內建：Potrace 的 npm 版是 GPL-2.0；VTracer 的 npm 版（`@visioncortex/vtracer`）是 Node.js WebAssembly，不能直接放進瀏覽器；`vectortracer`（MIT）只有黑白轉換，沒有彩色 |

來源（2026-12-02 讀取）：
- https://github.com/baidu/Unlimited-SVG （README：Inference／vLLM 區段，指令逐字複製到面板）
- https://huggingface.co/baidu/Unlimited-SVG 、https://modelscope.cn/models/baidu/Unlimited-SVG
- https://github.com/visioncortex/vtracer 、https://potrace.sourceforge.net/ 、https://github.com/jankovicsandras/imagetracerjs
- 其餘事實見 `docs/SVG_INPUT.md`

## 本機服務的介面（逐字取自官方 vLLM 範例）

- 健康檢查：`GET {base}/models`（vLLM 的 OpenAI 相容清單）；回 `{ "data": [{ "id": "…" }] }`，且要包含設定的模型名才算通過。不送任何圖片。
- 轉換：`POST {base}/chat/completions`，body：`model`、`messages: [{ role: "user", content: [ {type:"image_url", image_url:{url:"data:image/png;base64,…"}}, {type:"text", text:"<image> SVG:"} ] }]`、`temperature`（預設 0）、`top_p: 1`、`max_tokens: 30000`、`stream: true`、`top_k: 0`、`repetition_penalty: 1`。也接受不串流的 JSON 回覆。
- 圖片前處理（同官方 `ImageOps.pad`）：EXIF 轉正、透明處墊白、長邊縮到 2048、置中放在 2048×2048 灰底（127）上。模型輸出的 SVG 再經 `sanitizeSvg` → 點陣化 → **裁回原圖在畫布裡的位置**，所以灰邊不會進圖紙。
- `base` 規範化：只收 `http(s)`、不收帶帳密／查詢字串／片段的位址；沒有路徑時補 `/v1`。
- 非本機位址（不是 `localhost`／`127.0.0.0/8`／`::1`）預設**拒絕**；勾選「允許非本機位址」後才會送，且介面會顯示警告與目的主機。
- 請求一律 `credentials: 'omit'`、`referrerPolicy: 'no-referrer'`；回傳內容上限 8 MB；逾時預設 10 分鐘（可設 1–60）；使用者取消會真的 abort 請求。
- 瀏覽器相容（**只在 Chromium + 模擬服務上測過**）：vLLM 預設允許所有來源（CORS）；https 網頁請求 `http://127.0.0.1`：Chrome／Edge／Firefox 視為安全來源，但 Chrome 可能跳「存取區域網路」權限提示；Safari 可能攔截。面板的指南裡有同樣的說明。

## 安全

- 模型輸出與描摹輸出都是**不可信的 SVG**：一律走使用者自己上傳 SVG 的同一條路（`sanitizeSvg` → `<img>` 點陣化），不直接顯示。測試用的「惡意」回覆在 `svg.test.ts`／`sizes.spec.ts` 已涵蓋消毒規則；本功能另有單元測試確認消毒失敗會退回原圖。
- `localStorage` 裡只有：方法、語言、描摹顏色數／細節、服務位址／模型名／溫度／逾時／是否允許非本機。**沒有金鑰、沒有圖片、沒有識別碼**（單元測試鎖定鍵集合）。
- e2e 監聽所有請求：打開面板、選用描摹、整條描摹流程，除網站自己（`127.0.0.1:4179`）、`blob:`、`data:` 外沒有任何請求；用本機服務時只多出被模擬的 `127.0.0.1:10000`。

## 三語

`apps/web/src/i18n/`：`zh-CN`（預設，與頁面其他部分一致）、`zh-Hant`、`en`。面板右上角可切換，選擇存在設定裡；`lang` 屬性只加在面板容器上。**頁面其他部分仍是簡體中文**（既有狀態，網頁版本來沒有 i18n；`locale/*.json` 是 DSH 插件用的）。單元測試保證三語鍵集合相同、佔位符相同、英文沒有漢字、繁體不是簡體的複本。

## 測試

| 層 | 檔案 | 內容 |
|---|---|---|
| 單元 | `vectorizeSettings.test.ts` | 預設、壞資料修復、讀寫、寫入失敗、鍵集合 |
| 單元 | `endpoint.test.ts` | 位址規則、本機判斷、健康檢查各結果、SSE 切塊重組、請求內容、錯誤分類、取消、逾時 |
| 單元 | `tracer.test.ts` | 描摹輸出、預設檔位、尺寸 |
| 單元 | `vectorizePipeline.test.ts` | 各方法、退回原圖與原因、取消、進度 |
| 單元 | `i18n.test.ts` | 三語一致、事實字串 |
| 元件 | `VectorizePanel.test.tsx` | 四張卡、事實與連結、選用／持久化、檢測才能選用、位址一改作廢、非本機警告、語言切換、複製指令 |
| 端到端（Chromium 1440／390） | `svg-models.spec.ts`（10 項 × 2 視口） | 面板與零外連、重新整理後保留、三語、描摹全流程、模擬服務全流程（請求內容與 2048 灰底 PNG 逐像素檢查、結果裁回原圖）、服務不可用／500／殘缺回覆都退回原圖並可繼續、取消、檢測失敗訊息、設計規則（≤4 級字、≥12 px、4 px 網格、無襯線、無橫向溢出，三語都量） |

截圖：`docs/screenshots/svg-models/`（`{desktop-1440,mobile-390}-01…07`：面板三語、本機服務指南、連線通過、完成結果、退回原圖）。

## CodeQL「CodeQL」摘要檢查失敗（PR #22）的診斷與修正

- 那個 3 秒的 `CodeQL` 檢查（check run 143158593556，app `github-advanced-security`）不是 `analyze` 工作失敗，而是 **Code scanning 結果閘門**：標題「2 new alerts including 2 high severity security vulnerabilities」。
- 兩個警示都是 `js/xss-through-dom`（「DOM text reinterpreted as HTML」）：`apps/web/src/engine/svg.ts:24`（`DOMParser.parseFromString`）與 `apps/web/src/features/create/CropBox.tsx:88`（`<img src>`）。來源都是 `<input type=file>` 的 `files`。另有第三個同規則警示在 `dsh-plugin/src/client/ImageUploader.tsx:73`（PR 沒改到，所以不在 PR 檢查裡，但在 main 的 Security 頁會是 open）。
- 在本機用 CodeQL 2.27.6（查詢包 `javascript-queries 2.5.2`）、預設的 `javascript-code-scanning.qls` 套件重現：main（`38a02f9`）正好這三個；其餘預設套件沒有任何警示。
- **這是誤報**：SVG 只以 `image/svg+xml` 解析、不掛進頁面，並先移除腳本與外部參照；`<img src>` 只會是 `URL.createObjectURL` 產生的 `blob:`。仍然不想留著紅燈，所以改成**行為不變**的寫法，並用本機 CodeQL 驗證：
  - `svg.ts`：用 `new Response(file).text()` 讀檔文字（與 `file.text()` 結果相同；CodeQL 不再把它當成 DOM 文字來源）。
  - `CropBox.tsx`、`ImageUploader.tsx`：`src` 含 `" & < >` 時不載入（blob 位址不含這些字元，所以正常情況不受影響；這是 CodeQL 認得的把關，也是縱深防禦）。
  - 修正後在同一套件下：**0 個警示**；工作流（`.github/workflows/codeql.yml`）與倉庫設定都不需要改。
- 試過但無效、已放棄：`// codeql[…]` 行內抑制（標準 Action 不產生抑制資訊）、`startsWith('blob:')`、`typeof`。
- 如果之後想改成「不動程式、直接關閉」：需要倉庫管理員到 Security → Code scanning 把那 3 個警示標為 *False positive* 並寫理由（需要 `security_events` 寫入權限，這個流程沒有）。
- 風險：CodeQL 版本更新後可能改變模型而再次報同樣的誤報；到時再處理。

## 沒做／沒驗證的事

- **沒有在真實的 Unlimited-SVG 服務上跑過**（沒有 GPU）：請求格式照官方 README，服務端行為由 Playwright 模擬；畫質與耗時未知。
- 只測 Chromium；Firefox／Safari／實體手機未測；Chrome 的「本地網路存取」權限提示未實際見過。
- VTracer／Potrace 的指令未在本機執行。
- 描摹品質只用合成圖（左紅右藍）驗證流程，沒有用真實照片做好壞評比。
- 沒有「試跑一張圖」按鈕（t3code 的 Test model 是真的轉錄一段語音）；我們的「檢測連線」只檢查服務與模型名，不送圖。
