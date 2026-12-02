# 變更紀錄 / Changelog

這份文件記錄 YMZZ Bead Atlas（晏銘湛箴_拼豆圖譜）每個版本做了什麼。Python Skill（`scripts/convert.py`、色卡、`brands.json`、presets）與 SkillPay ZIP 到 0.1.0 為止都沒有修改；0.1.1 修了 `convert.py` 的 coordinates.csv 空格列 `row` 欄位並補 `NOTICE.md` 無關聯聲明（PR #17），SkillPay ZIP 的 `content_sha256` 因此從 `ca028db2d6d0827095edb305e532b6b1583e569175bf276e1259835ec6df4c54` 變成 `dbe45f683181e2fb0a6e12c6e7d4bd3e6993004d8b932dc321d5b333a927978e`。ZIP 本身不在 repo 裡（`dist/` 不追蹤），要不要重新產生並上傳 SkillPay 另行決定。

## 0.2.0（未發佈，分支 feat/commercial-release）：授權變更、三種安裝方式、官網下載頁、發佈自動化

- **授權由 MIT 改為 AGPL-3.0-only，並提供商業授權（雙授權）。** 自 0.2.0 起適用（本人 2026-12-02 16:25 KST 決定）。任何人仍可免費使用，包含商業用途；AGPL 的義務是：散佈或透過網路提供修改版時要提供對應原始碼。不想承擔這些義務可購買商業授權（`COMMERCIAL-LICENSE.md`）。用本工具產生的圖紙不受 AGPL 約束。
- **先前已發佈的版本不變**：npm `@ymzz/bead-atlas@0.1.0`、0.1.x 原始碼、已售出的 SkillPay ZIP 仍依 MIT（`LICENSES/MIT.txt`）。
- 色卡資料（maxcleme/beadcolors）仍為 MIT（`NOTICE.md`、`REUSE.toml`）。新增 `CLA.md`、`CONTRIBUTING.md`、`TRADEMARKS.md`。外部 PR 需先同意 CLA。
- SkillPay ZIP 的 `content_sha256` 因 LICENSE／NOTICE 變更而改變（新值見 PR 說明；ZIP 不在 repo）。
- 安裝：`scripts/install/install.sh`、`install.ps1`（一行安裝、SHA-512 校驗、不需管理員、`--uninstall`／`-Uninstall`）；打包版 `scripts/package/`（Windows 安裝程式與可攜版由 GitHub Actions 在 windows-latest 建置）。
- 官網：網頁版新增「下載／安裝」頁（`download.html`）：打包版、一行命令、npm/pnpm＋給 AI 的提示詞、系統需求、授權與商業授權、常見問題。
- 修正：`install.ps1` 的 Python 檢查在 Windows PowerShell 5.1 不再因引號被吃掉而 SyntaxError；打包版煙測改為直接帶參數啟動 `Bead Atlas.cmd`（路徑有空格時不再寫不出 log）。
- 修正：`install.ps1` 在以系統管理員執行時改為警告並繼續裝到使用者資料夾（GitHub Windows runner 預設是提升權限，不再因此失敗）。
- 修正：DSH 安裝插件時會執行 `pnpm`（要在 `PATH` 上，DSH 不自帶）。一行命令安裝會在缺少時把 pnpm 裝到使用者資料夾（不需管理員）；npx 命令改成 `npx -y -p pnpm@11.28.5 -p @deepseek-ai/dsh@… dsh …`；打包版內建 pnpm；`pack:check` 在 Windows 可執行。
- 發佈：`release.yml` 改為 npm trusted publishing（OIDC、provenance），並把安裝腳本、Windows 安裝程式與 SHA256SUMS 附到 GitHub Release 草稿。

## 未發佈（分支 feat/product-ready）：網頁版產品化——第一次來的人能直接用

**DSH 插件與 Python 引擎沒有修改**；只改網頁版（`apps/web`，private）、README 頂部與文件。npm 版本號未變（README 改動要等下次發佈才會出現在 npm 頁面）。

- **首頁**：大標、「上传照片」「试试范例」、三步說明；拿掉「开发版」標籤和主流程上的開發者用語（向量化設定收進「高级」摺疊區與頁尾連結）。稽核表見 `docs/PRODUCT_AUDIT.md`。
- **流程**：4 步進度條；預設 MARD 52×52 格；拖放上傳；生成後有「下一步」列。
- **列印**：A4 PDF（零相依、自寫 PDF writer，每頁一張 150 dpi 圖，避開中文字型嵌入與授權問題）：封面縮圖＋底板分佈＋色號圖例與用量／建議準備量，每塊底板一頁、格內印色號、尺規與每 5 格粗線。可選底板尺寸；超過 120 頁時停用下載。
- **購物清單**：TXT 下載與一鍵複製，按色號列出用量與建議準備量（＋10%，至少＋5）。
- **語言**：全站简体中文／繁體中文／English（i18n 模組不變，新增 `i18n/app.ts`、`i18n/sizes.ts`），記在本機。
- **定製服務／關於**：三種參考價（取自 11-30 定價表）、GitHub 留言連結（正式聯絡方式待公佈）；不收款、無評價。
- **懸停**：中心豆上方多一個色號小標籤；`docs/HOVER_SPEC.md` 的數值不變。
- **分享**：標題、描述、`og:*`、`twitter:card`、1200×630 分享圖、apple-touch-icon。
- **上線**：沒有部署；本人要點的步驟見 `docs/PRODUCT_LAUNCH.md`（GitHub Pages 或 Cloudflare Pages）。
- 測試：網頁單元 134 → 146；e2e 47 通過／7 略過 → 53 通過／7 略過（新增 `e2e/product.spec.ts`：桌面 1440 與手機 390 的完整首次使用流程、上傳與錯誤、語言切換）。

## 未發佈（分支 feat/svg-model-picker）：向量化模型面板、CodeQL 誤報修正

**DSH 插件與 Python 引擎的行為沒有改**（`ImageUploader.tsx` 只多一個 `src` 把關，見下）；網頁版（`apps/web`，private）有改。npm 版本號未變。

- **向量化模型面板**（設定 →「向量化模型」，header 按鈕）：仿 t3code 語音模型清單的卡片式選擇——內建（預設）、瀏覽器內描摹（imagetracerjs 1.2.6，Unlicense，Worker 內、選用後才載入，21.4 KB）、百度 Unlimited-SVG（使用者自己啟動的本機 vLLM 服務：官方連結、逐步指令可複製、位址／模型名／溫度／逾時、檢測連線、通過才能選用）、VTracer／Potrace 命令列指南。不自動下載、不遙測、設定只存 `localStorage`；任何失敗退回原圖；非本機位址預設拒絕。zh-CN／zh-Hant／en。文件：`docs/SVG_MODELS.md`；截圖：`docs/screenshots/svg-models/`。
- 建立圖紙頁多一行「向量化：目前方法［更改］」，選了本機服務時隱私說明會明講圖片送去哪個主機。
- **CodeQL**：修掉 PR #22 的兩個（加 main 上第三個）`js/xss-through-dom` 誤報，行為不變；診斷見 `docs/SVG_MODELS.md`。
- 測試：網頁單元 74 → 134；e2e 27 通過／7 略過 → 47 通過／7 略過。

## 未發佈（分支 feat/sizes-hover-2048）：尺寸預設、SVG 輸入、新懸停、2048×2048

**DSH 插件與 Python 引擎沒有修改**；網頁版（`apps/web`，private）與 workspace 套件有改。npm 版本號未變（尚未發佈）。

- **尺寸**：新增 14 種預設板型（5 mm 14／29／58／87；2.6 mm 50／52／57／78／104；128／256；512／1024／2048）與「自定義 宽×高」（1–2048）；顯示成品厘米與 29×29 底板塊數；裁切框鎖定所選板型的寬高比，並有縮放滑桿。依據與來源見 `docs/BEAD_SIZES.md`。54×54 查不到是標準底板，只能自定義。
- **SVG 輸入**：可上傳 SVG；本機消毒後點陣化到長邊 2048 px 再裁切；上傳頁有只寫查證過事實的「百度 Unlimited-SVG」教程（`docs/SVG_INPUT.md`）。
- **懸停**：移除舊的 2 px 聚焦框；新的「中心最高、3×3 浮起、9×9 亮度 0.75、其餘 0.45」，規格與驗收見 `docs/HOVER_SPEC.md`。
- **2048×2048**：網格上限從 300 放寬到 2048（`GRID_MAX`，只影響網頁版；Python 引擎與 golden 對照仍是 300）；超過 300 走 `matchImageLarge`（測試中與 `matchImage` 逐格相同）；畫面改成視口＋縮略圖，支援縮放（按鈕、Ctrl＋滾輪、雙指）與平移（抓手、空白鍵、中鍵／右鍵）；存檔、`.byproj`、CSV 匯出可用，PNG 匯出大圖時每格縮小。
- **CI／發佈**：CI 加入 `pack:check` 與 2048 效能報告；新增 `release.yml`（只在推 `v*` 標籤或手動時執行，npm trusted publishing 的 `npm stage publish`，需你在 npmjs.com 批准）、`codeql.yml`、`dependabot.yml`、手動觸發的 `pages-preview.yml`。流程見 `docs/RELEASING.md`。
- **npm 套件資料**：keywords、`engines.node`；`scripts/check-pack.mjs` 檢查白名單與大小預算。

## 0.1.1 — 2026-11-30：Beads, Yours Web 地基與本機編輯器（BY-001～BY-011，第三輪 BY-006b／BY-016a）

依《Beads, Yours 總規格 v1.0-draft（2026-11-30）》第 21 章第一、二輪工單（BY-009 懸停場延到 0.1.6）。**DSH 插件程式碼和色卡都沒有修改**；Python 引擎只改了一行（見下方 coordinates.csv）；npm 套件名仍是 `@ymzz/bead-atlas`。新加的 `apps/`、`packages/`、`schemas/`、`tests/golden/` 都不在 npm `files` 白名單內，所以 0.1.1 的 npm tarball 與 0.1.0 相比只差 `package.json`（版本號）、`README.md`、`docs/DSH-PLUGIN.md`、`scripts/convert.py` 和 `NOTICE.md`。

- **BY-001 一致性稽核**：修正 README 和 `docs/DSH-PLUGIN.md` 中「尚未發佈到 npm／`private: true`」的錯誤描述（0.1.0 已於 2026-11-29 發佈）。新增 `AGENTS.md` 和 `docs/audit/BY-001-repo-audit.md`。另外發現 Python `coordinates.csv` 空格列的 `row` 欄位錯誤，已記錄，未修改。
- **BY-004 資料模型**：新增 `packages/domain`（Project／PartGroup／Palette／PressProfile 型別、驗證、序列化、版本遷移）和 `schemas/*.schema.json`（JSON Schema 2020-12）。一個作品可以有多個部件，每個部件可用不同珠徑；28 個測試。
- **BY-005 引擎適配層**：新增 `packages/engine-adapter`，含 `BeadEngineAdapter` 接口和 `LocalTsAdapter`（逐行移植 `convert.py` 的 sRGB→Lab、CIEDE2000、色數篩選、透明處理）。9 張自繪 golden 圖（含 200×200）與 Python 輸出逐格比對：0 格不一致，報告見 `docs/golden/BY-005-golden-diff.md`。上游 `@bead-grid/core` 不在 npm（查詢 404），本版不依賴。
- **BY-002 Web App**：新增 `apps/web`（Vite 8 + React 18，`@ymzz/bead-web`，私有）。不需要 DSH 或 Python 就能啟動和 build。首頁在瀏覽器內用 TS 引擎畫出示例圖紙和材料表，Canvas 繪製，有載入／錯誤／重試狀態。
- **BY-003 設計系統**：新增 `apps/web/src/styles/tokens.css` 和 `docs/DESIGN_SYSTEM.md`。字級沿用 ymzz-loop／文潤階梯，每頁 4 級；4px 網格；對比度實算（`text-muted` 未達 AA，不用於文字）；淺色／暗色；減少動態。附 1440／390 截圖。
- **BY-006 Web Worker 生成**：上傳圖片後在 Worker 裡解碼、縮放、配色，主執行緒不卡；取消會直接結束 Worker。縮放是 Pillow 13.0.0 LANCZOS 的逐位元組移植（`packages/engine-adapter/src/resize.ts`，MIT-CMU，見 `THIRD_PARTY.md`），新增 5 張縮放 golden（縮小、放大、先水平／先垂直、200→64），與 Python 逐位元組一致。瀏覽器解碼與 Pillow 的差異見 `docs/golden/BY-006-browser-diff.md`：14 張 fixture 圖紙全部一致。
- **BY-007 圖紙畫布**：兩層 Canvas（豆＋懸停框），整張圖紙只有兩個 DOM 節點；改動只重畫變動的格子；200×200 有測試。
- **BY-008 編輯工具**：畫筆、橡皮、吸管；一筆劃一步，可撤銷／重做（上限 200 步），快速拖動不跳格；鍵盤可操作（方向鍵、Enter、B/E/I、Ctrl+Z／Ctrl+Shift+Z／Ctrl+Y）；材料表即時更新。
- **BY-010 本機作品庫**：新增 `packages/local-vault`（`idb` 8.0.4，ISC）。存檔前驗證、讀取時遷移＋驗證、多分頁衝突提示、空間不足提示；作品庫可打開、確認後刪除；Ctrl+S 保存；有未保存改動時離開會提醒。
- **BY-011 .byproj 專案檔**：匯出／匯入（`fflate` 0.8.3，MIT）。manifest 帶 sha256；擋 zip-slip（路徑白名單）、壓縮炸彈（串流計實際位元組）、竄改、缺檔、較新版本；同 id 匯入另存副本。格式見 `docs/LOCAL_VAULT.md`。
- **端到端測試**：Playwright Chromium 1440 與 390：上傳→編輯→保存→重新整理→打開→匯出→匯入；同時監聽網路，斷言沒有跨網域請求、沒有任何非 GET 請求（首頁「不會把圖片發送到任何服務器」的守門條件）；取消、字級、4px 網格、減少動態。CI 新增 `node` 與 `e2e` 兩個 job，Python job 不變。
- **文案與授權（法律審核）**：首頁隱私句改為「你的图片只在本浏览器里处理，本网站不会把图片发送到任何服务器。作品保存在你的设备上，可随时导出或删除。」；頁尾加品牌無關聯聲明；README 的 DSH 隱私說明限定為「本插件」；README 品牌列表寫全名；新增 `apps/web/THIRD_PARTY_NOTICES.md`。`NOTICE.md` 的無關聯聲明放在 `fix-coordinates-row` 分支，和 coordinates.csv 修正一起換 SkillPay 版本。
- **第三輪：.byproj 隱私選項**：匯出專案檔時可選「不含原图」（預設）或「含原图」；預設的檔案只有 `manifest.json` 和 `project.json`，不帶 `sourceAssetId`。沒有原圖時「含原图」不可選。
- **BY-006b 裁切與參數**：上傳後先預覽，可拖出裁切框、移動、拉角調整大小，也可用方向鍵（Shift 一次 10 像素）；預設「整张图」或「正方形」。可選色卡、寬度（格）、最多色數；即時顯示格數、豆數和實際尺寸（cm，按色卡珠徑）；高度超過 300 格不讓生成。Worker 只處理裁切範圍內的像素。
- **BY-016a 單色卡匯出**：PNG 圖紙（標題、尺規每 5 格、每 10 格粗線、材料圖例；固定淺色列印主題，豆的顏色與畫面同一套繪製程式）、CSV 材料表（UTF-8 BOM、CRLF，防試算表公式注入）、JSON 圖紙數據（`beads-yours.pattern` v1：逐格色號＋材料表）。匯出的是編輯後的當前內容；e2e 逐格取樣 PNG 像素，與 JSON 色號的參考色比對，CSV／JSON 與畫面材料表逐列一致。
- **coordinates.csv 空格列修正（PR #17）**：`scripts/convert.py` 輸出的 `coordinates.csv` 中，空格那幾列的 `row` 欄位之前寫錯，已修正並加回歸測試；`NOTICE.md` 新增 §5 品牌、Bead Grid Studio、DeepSeek／DSH 無關聯聲明（中英文）。這會改變 SkillPay ZIP 的 `content_sha256`（見文件開頭）。
- 根 `package.json` 新增 scripts：`typecheck:packages`、`test:packages`、`web:dev`、`web:build`、`web:test`、`typecheck:web`；新增 dev 依賴 `ajv`（MIT，只用於測試 schema）；新增 `pnpm-workspace.yaml`。第二輪新增 `web:e2e`。

## 0.1.0 — DSH 原生 GUI 插件（PR #2）

把原本需要敲命令的 Skill，加上一個可以安裝在 DeepSeek Harness（DSH）裡的圖形化插件，npm 套件名 `@ymzz/bead-atlas`。


### 介面節奏（參考 Awwwards 得獎作品常見原則與 NN/g 動效時長研究）
- 更省空間：環境狀態移到標題右側、上傳預覽縮小、互動圖紙欄加寬（480→544 px）、統計卡更緊湊、材料表最高 360 px 並固定表頭；生成後整頁高度約少 326 px。
- 引導注意力但不搶畫面：生成完成後不自動捲動，改在「生成拼豆圖紙」旁出現「已完成 · 查看結果 ↓」，點了才平滑捲到結果（減少動態時直接跳）；結果以 240 ms 淡入加 6 px 落定出現。
- 改色回饋：數量有變的材料列以淡天青底色 400 ms 退去；「重新生成」區塊以 240 ms 淡入出現。
- 動效統一：全部改用文潤 `--ease-ink`（cubic-bezier(.16,1,.3,1)）與 motion.js 的 120 / 240 / 400 ms；分頁、色卡按鈕、歷史列加 120 ms 狀態過渡；提示框 120 ms 淡入。`prefers-reduced-motion: reduce` 時以上動畫全部關閉。

### 新增
1. **DSH 插件包**：同一個套件兼任 DSH bundle（`dsh-plugin/cordis.patch.yml`）與插件（Host + Client）。左側導航「拼豆圖譜」與主面板共用 panel id `bead-atlas`。支援 DSH 0.2.2-rc.5 以上、0.3 以下。
2. **Host（本機服務）**：偵測 Python ≥ 3.10、Pillow ≥ 12.1 與引擎檔案；驗證圖片（格式魔數、15 MB、單邊 12000 px、4000 萬像素）；每個任務獨立資料夾；用 DSH 的 subprocess 服務以明確 argv 執行 `convert.py`（不經 shell、逾時 120 秒、輸出上限、可取消）；任務紀錄與設定存在 `$DSH_HOME/bead-atlas/`；所有端點只給本機擁有者使用。
3. **Client（介面）**：選圖／拖入 → 設定 → 生成 → 預覽（效果圖、逐格圖紙、SVG、原圖）→ 下載 7 種檔案；任務紀錄可查看、重新生成、確認後刪除；繁中／英文；淺色與深色（文潤 雲箋／暮靄）；窄視窗可用。
4. **互動圖紙**：Canvas 2D 分層繪製，數萬格仍流暢；懸停的格子原位浮起（無粒子、無發光、支援減少動態效果）；同色號聯動高亮並顯示色號、HEX、總顆數；透明處以棋盤格標示「空背景（不放豆）」且不計入用豆；從 Python 引擎讀出的品牌色卡挑色，單格或同色號替換，材料表即時更新，可復原；「以改色重新生成圖紙」把改色網格交回原引擎產生全部 7 個檔案（新任務，原任務不變）。
5. **文件**：README 第 8 節完整使用教程與常見問題；`docs/DSH-PLUGIN.md` 技術說明；本 CHANGELOG。
6. **測試**：Host 測試走真實 Python；Client 測試在 jsdom；新增 SkillPay ZIP 不含插件檔案的 Python 測試。

### 修正（PR #2 自動審查的 7 條）
1. 並發建立任務時可能同時啟動兩個 Python：改為在第一個 `await` 前佔住唯一名額。
2. Pillow 低於 12.1 時要到生成才失敗：改為環境檢查就判為未就緒並顯示升級命令。
3. 讀圖失敗會卡在「提交中」：改為重置狀態並顯示錯誤。
4. 取消請求失敗後取消鈕永久停用：改為恢復可按並提示錯誤。
5. 查詢狀態偶發失敗就停止追蹤：改為保留進行中狀態並有限次重試，超過上限提供「繼續追蹤」。
6. 自訂色群名稱限制比 Python 嚴格：改為與 `convert.py` 相同規則（允許 `+`、超過 40 字元）。
7. 換圖解碼期間可能送出舊圖：改為立即切換並標記解碼中，解碼完成前不能生成。

### 與 DSH 上游規範的相容處理
- DSH 0.2.2-rc.5 的 `connection.rpc.handle` 在插件內呼叫會失敗（上游 master 已修），插件改掛同格式的 webServer 路由，並保留登入與擁有者檢查。詳見 `docs/DSH-PLUGIN.md` 第 5 節。

### 尚未驗證
- DSH 桌面版、macOS、Windows；DSH 0.2.3 系列；從 npm 安裝（發佈後才能驗證）。
