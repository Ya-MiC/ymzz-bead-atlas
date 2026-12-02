# Beads, Yours 網站：第三方元件與授權

網站建置產物（`apps/web/dist`）會打包下列第三方程式碼與資料。網站上線（BY-018）前，這份清單要放進「开源授权」頁或隨站附上。npm 套件 `@ymzz/bead-atlas`（DSH 插件）不含 `apps/` 與 `packages/`，不受影響。

| 元件 | 版本 | 授權 | 用途 | 來源 |
|---|---|---|---|---|
| react | 18.3.1 | MIT | 介面 | https://github.com/facebook/react |
| react-dom | 18.3.1 | MIT | 介面 | 同上 |
| scheduler | 0.23.2 | MIT | 介面 | 同上 |
| Vite modulepreload polyfill | 8.4.0 | MIT | 載入模組 | https://github.com/vitejs/vite |
| idb | 8.0.4 | ISC | 本機作品庫（IndexedDB） | https://github.com/jakearchibald/idb |
| fflate | 0.8.3 | MIT | .byproj 專案檔壓縮／解壓 | https://github.com/101arrowz/fflate |
| imagetracerjs | 1.2.6 | Unlicense（公共領域） | 選用的「瀏覽器內描摹」（只在 Web Worker 的獨立檔案裡，選用後才載入） | https://github.com/jankovicsandras/imagetracerjs |
| maxcleme/beadcolors 色卡 | 固定提交 `f97ff42` | MIT | 15 個品牌的色號與參考色 | https://github.com/maxcleme/beadcolors |
| Pillow 縮放演算法（移植） | 13.0.0 | MIT-CMU（HPND） | `packages/engine-adapter/src/resize.ts` 由 Pillow `Resample.c` 移植為 TypeScript | https://github.com/python-pillow/Pillow ，見 `packages/engine-adapter/THIRD_PARTY.md` |

只在開發與測試時使用、不進建置產物的元件（例如 Vitest、Playwright、fake-indexeddb、jsdom、TypeScript）不列在這裡。

## 商標與無關聯聲明

MARD、Hama、Perler、Artkal、Nabbi、Yant、Diamond Dotz 等為各自權利人的商標。本網站只以這些名稱標示色號相容性，與上述品牌沒有任何關聯，也未獲其授權或認可。色值為社群取樣的螢幕參考值，不代表廠商官方顏色。本專案與 Bead Grid Studio（豆格工坊）、DeepSeek、DeepSeek Harness 沒有關聯。

各元件授權全文見其原始倉庫；MIT 與 ISC 授權要求保留版權聲明，上線時一併附上。
