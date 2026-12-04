# 版權邊界、UGC 聲明與下架流程
# Copyright boundary, UGC notice, and takedown process

狀態 / Status: 草稿 draft v0.1（政策與流程說明，**待執中審閱條款文字** / policy outline, pending legal review）
適用產品 / Applies to: YMZZ Bead Atlas／Beads, Yours（`@ymzz/bead-atlas` 與本倉庫網站）

本文說明本產品賣什麼、不賣什麼，使用者預覽如何處理，以及權利人如何投訴與要求下架。商業授權與定價見 [COMMERCIAL-LICENSE.md](../COMMERCIAL-LICENSE.md)。

This document states what the product sells and does not sell, how user previews are handled, and how rights-holders may submit a complaint and request a takedown. Pricing and commercial terms are in [COMMERCIAL-LICENSE.md](../COMMERCIAL-LICENSE.md).

---

## 1. 平台邊界 / Platform boundary

本品牌、本產品只提供並（在收費時）只出售：

This brand and product only offer, and when charging only sell:

- **工具能力** / **tool capability**（把圖片轉成拼豆圖紙、本機編輯與匯出等）
- **官方便利包** / **official convenience packs**（例如官方安裝包、更新通道、官方素材包）
- **原創圖紙／像素模板** / **original patterns and pixel templates**（由本專案或經授權的創作者提供）
- **創作者分潤** / **creator revenue share**（未來若開設；未開設前不構成本文件對分潤比例或結算方式的承諾）

明確排除：

We do **not**:

- **不預裝、不販售**無授權的懷舊遊戲 ROM（含任何遊戲機、電腦或掌機的遊戲映像、ISO、磁碟映像或同等檔案）。
  **preinstall or sell** unlicensed retro-game ROMs (including game images, ISOs, disk images, or equivalents for any console, computer or handheld);
- **不預裝、不販售**第三方角色、商標角色或其他未獲授權的角色素材包。
  **preinstall or sell** third-party characters, trademarked characters, or other character asset packs we are not licensed to offer.

若網頁、下載頁、安裝包、文件或商店文案出現與此相反的入口或暗示，以本文件與正式發行說明為準，並應予更正。

If a page, installer, document or store listing appears to offer the contrary, this document and the official release notes prevail, and the listing should be corrected.

## 2. 使用者預覽與本機儲存 / User previews and local storage

若未來允許使用者自行測試或預覽遊戲、素材、圖片或其他檔案：

If users are later allowed to test or preview games, assets, images or other files themselves:

- 預覽與載入**只在使用者自己的瀏覽器（或本機應用程式）裡進行**，由使用者在自己的裝置上選擇本機檔案。
  Preview and loading happen **only in the user's own browser (or local app)**, from a file the user selects on their own device.
- 這些檔案**不經我方伺服器存儲**，我們不會把它們上傳到 Worker、R2、物件儲存或其他後端，作為提供預覽的條件。
  Those files are **never stored on our servers**. We will not upload them to a Worker, R2, object storage or other backend as a condition of preview.
- 現有作品庫（IndexedDB／`local-vault`）同樣只存在使用者的瀏覽器裡，清除網站資料即會刪除未匯出的作品。說明見 [LOCAL_VAULT.md](LOCAL_VAULT.md)。
  The existing project library (IndexedDB / `local-vault`) likewise lives only in the user's browser; clearing site data deletes unsaved work. See [LOCAL_VAULT.md](LOCAL_VAULT.md).

這是一條產品約束，避免日後誤把使用者檔案接到伺服器。若產品形態變更為由我們託管使用者內容，必須先更新本文件、補充同意與下架機制，並經本人批准後才能上線。

This is a product constraint, so user files are not later wired up to a server by mistake. If the product later hosts user content on our side, this document must be updated, consent and takedown terms added, and the change approved by the owner before it goes live.

因為我們預設**不託管**這類預覽檔，我們也**無法遠端刪除**只存在於使用者裝置或瀏覽器裡的檔案。下架機制適用於我們能控制的官方內容與通道（見第 3 節）。

Because we do not host those previews by default, we also **cannot remotely delete** files that exist only on a user's device or in their browser. The takedown process applies to official content and channels we control (see section 3).

使用者仍須對自己載入或分享的檔案負責，不得利用本工具散佈侵權內容。

Users remain responsible for files they load or share, and must not use this tool to distribute infringing material.

## 3. 侵權投訴與下架流程 / Complaint and takedown process

本節是一套實務流程，便於權利人通知我們並要求處理官方管道中的侵權內容。它**不是**已完成的法定代理人登記聲明，也不取代適用法律規定的通知要件。正式法律送達地址尚未公佈。

This section is a practical process for rights-holders to notify us and request action on infringing material in channels we control. It is **not** a filed statutory agent designation, and it does not replace any notice requirements under applicable law. A formal legal service address has not been published yet.

### 3.1 如何提出 / How to submit

聯絡 Contact：**[侵權投訴／下架聯絡信箱待定 / takedown contact address to be announced]**

在正式信箱公佈前，請在本倉庫開一個 GitHub issue，標題建議寫「侵權投訴 / Takedown」，或使用：
Until that address is published, please open a GitHub issue in this repository titled "侵权投诉 / Takedown", or use:
https://github.com/Ya-MiC/ymzz-bead-atlas/issues/new?title=Takedown

**這是臨時的非正式聯絡途徑，不是正式法律送達地址。** 請不要在公開 issue 裡張貼身分證件、完整住址、電話以外不必公開的個人資料，或與本案無關的付款資料；需要私下補充時，我們會改用非公開方式聯繫（信箱公佈後改寄信箱）。

**This is a temporary, unofficial contact path, not a formal legal service address.** Do not post identity documents, a full home address, or payment details that need not be public in a public issue. If more is needed privately, we will follow up off-issue (or by email once an address is published).

建議在通知中盡量包含下列資訊（有助於核實；不是對你課加法外義務）：

Please include as much of the following as you can (this helps us review the report; it is not an extra-legal duty on you):

1. 投訴人姓名或名稱、以及可回覆的聯絡方式。Name or organization of the complainant, and a reply contact.
2. 被主張受侵害的作品名稱與說明。Identification and description of the copyrighted (or otherwise protected) work.
3. 被指侵權內容的位置（網址、頁面、安裝包或素材包名稱、截圖說明等）。Where the material appears (URL, page, installer or asset-pack name, screenshots).
4. 善意確信該使用未經授權的聲明。A statement of good-faith belief that the use is not authorized.
5. 通知內容真實的聲明。A statement that the notice is accurate.
6. 簽名（手寫或電子均可）。A physical or electronic signature.
7. 若依法還有其他必要項目，請一併附上。Any other items required by applicable law.

### 3.2 處理步驟 / Steps we will follow

1. **受理 / Intake.** 我們會登記來件，並在可行範圍內確認已收到（公開 issue 可直接回覆；信箱公佈後以郵件為準）。We will log the report and, where practicable, acknowledge receipt (by a reply on a public issue; or by email once an address is published).
2. **核實 / Review.** 我們核對被指內容是否由我們提供或出現在我們能控制的通道（網站、下載頁、官方安裝包、官方素材包、商店文案、倉庫檔案等），以及通知是否足以定位與判斷。We will check whether the material is offered by us or appears in a channel we control (the website, download page, official installer, official asset pack, store listing, repository files, and the like), and whether the notice is sufficient to locate and assess it.
3. **下架 / Takedown.** 若核實後認為應處理，我們會在能控制的範圍內移除、下架或切斷該官方內容或入口（例如從網站、發行說明、素材包或商店頁面撤下）。If we conclude that action is warranted, we will remove, unlist or disable that official material or entry in the channels we control (for example the site, release notes, an asset pack, or a store page).
4. **通知 / Notice.** 若涉及可識別的提供者（例如未來的創作者上架內容），我們會在可行範圍內通知對方已處理，以及（若適用）如何提出反通知。If an identifiable provider is involved (for example a creator listing, should that exist), we will notify them of the action where practicable, and how to submit a counter-notice if applicable.

對**只存在於某位使用者裝置或瀏覽器、從未存到我們伺服器的檔案**，我們無法代為刪除；我們仍會檢查是否有官方入口、文案或檔案需要下架或更正，並回覆投訴人該結果。

We cannot delete files that exist only on a user's device or in their browser and were never stored on our servers. We will still check whether any official entry, wording or file should be removed or corrected, and we will tell the complainant the outcome.

### 3.3 反通知 / Counter-notice

若你的內容因投訴被我們從官方通道撤下，且你認為撤下有誤，可用與第 3.1 節相同的途徑提出反通知，並說明理由與聯絡方式。我們將再行核實，並依適用法律與當時的產品形態決定是否恢復。惡意不實通知或反通知，我們可能拒絕繼續處理並保留法律權利。

If your material was removed from an official channel because of a complaint and you believe that was a mistake, you may submit a counter-notice by the same path as section 3.1, with your reasons and contact details. We will review it again and decide whether to restore the material under applicable law and the product as it then stands. We may decline further handling of knowingly false notices or counter-notices, and we reserve our legal rights.

### 3.4 範圍 / Scope

本流程針對我們能控制的官方內容與通道。它不使我們成為使用者本機檔案的託管方，也不授權任何人把無授權 ROM 或第三方角色素材交給我們代為託管或販售。

This process covers official content and channels we control. It does not make us a host of users' local files, and it does not authorize anyone to give us unlicensed ROMs or third-party character assets to host or sell.

## 4. 相關文件 / Related documents

- [COMMERCIAL-LICENSE.md](../COMMERCIAL-LICENSE.md) — ¥6 買斷與閉源整合授權 / the ¥6 buyout and the closed-source integration license
- [NOTICE.md](../NOTICE.md) — 專案授權與第三方來源 / project license and third-party notices
- [TRADEMARKS.md](../TRADEMARKS.md) — 名稱與標誌 / names and logos
- [LOCAL_VAULT.md](LOCAL_VAULT.md) — 本機作品庫 / on-device project library
