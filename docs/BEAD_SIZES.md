# 拼豆尺寸（格數）與底板

查證日期：2026-12-02。程式裡的預設在 `apps/web/src/engine/sizes.ts`，改這份文件時要同步改那裡的 `SIZE_PRESETS` 與 `src/test/sizes.test.ts`。

## 結論

1. **圖紙尺寸是格數，不是厘米。** 成品邊長 ≈ 格數 × 豆徑（mm）÷ 10；熨燙後會縮小約 2–5%。
2. **底板要同時看豆徑和可用釘數。** 5 mm 標準豆和 2.6 mm 迷你豆釘距差一倍，底板不能混用。
3. **5 mm 主力板是 29×29**（841 釘，約 14.5 cm）；小板 14×14。
4. **2.6 mm 迷你板沒有單一標準**：Artkal 50×50、MARD 52×52（國內最常見）、Hama／Perler 約 57×57；另有 78×78、104×104 的國內大板。50／52／57 的釘距不同，不能互拼。
5. **54×54 不是主流底板**（查不到把它當標準規格的來源）。程式把它留在「自定義 宽×高」，不放進預設。買板前要確認實際可用釘數與釘距。
6. **256×256 以上沒有對應的單塊底板**，是多塊拼接的大型作品或只在螢幕上看的數位圖；**2048×2048＝4,194,304 顆**，5 mm 豆約 10.24 m 見方，實際上不可能拼，只能在螢幕上檢視。

## 預設清單

| 預設 | 格數 | 豆徑 | 成品（理論） | 說明 | 對應實體底板 |
|---|---|---|---|---|---|
| 小方板 | 14×14 | 5 mm | 7 cm | 掛件、字母 | 是 |
| 大方板 | 29×29 | 5 mm | 14.5 cm | Perler／Hama／MARD 5 mm | 是 |
| 2×2 拼 | 58×58 | 5 mm | 29 cm | 4 塊 29×29 | 拼 |
| 3×3 拼 | 87×87 | 5 mm | 43.5 cm | 9 塊 29×29 | 拼 |
| 迷你 Artkal | 50×50 | 2.6 mm | 13 cm | 與 52 釘距不同 | 是 |
| 迷你 MARD | 52×52 | 2.6 mm | 13.5 cm | 國內最常見 | 是 |
| 迷你 Hama／Perler | 57×57 | 2.5／2.6 mm | 14.5–15 cm | 品牌釘距略有差異 | 是 |
| 迷你中板 | 78×78 | 2.6 mm | 20 cm | 國內 | 是 |
| 迷你大板 | 104×104 | 2.6 mm | 27 cm | 國內 | 是 |
| 大幅 | 128、256 | 2.6／5 mm | 33 cm–1.3 m | 多塊拼接 | 拼 |
| 數位大圖 | 512、1024、2048 | — | — | 只在螢幕上看 | 否 |
| 自定義 | 1–2048 × 1–2048 | — | — | 例如 54×54 | — |

「5 mm 需要幾塊 29×29」＝ ⌈寬 / 29⌉ × ⌈高 / 29⌉（`boardCount()`）。

## 效能含義（實測見 `docs/HOVER_SPEC.md`）

| 格數 | 豆數 | 說明 |
|---|---|---|
| ≤ 300×300 | ≤ 9 萬 | 與 Python 引擎逐格對照過（golden） |
| 301–2048 | 到 419 萬 | 網頁版的 TypeScript 引擎直接處理，沒有 Python 對照；`matchImageLarge` 與 `matchImage` 在測試裡逐格相同 |
| 2048×2048 | 4,194,304 | 縮略圖＋視口內才逐顆畫豆；生成約數秒，JSON 約 43 MB |

## 來源

- BeadPattern：Perler 大方板 29×29（841 釘，約 14.5 cm）、小方板 14×14、Super Pegboard 69×49 — https://beadpattern.art/blog/choosing-pegboards
- Miss Pearls：Perler／Hama 大方板 29×29；Hama 迷你大板 57×57；Hama 迷你 2.5 mm、Artkal／Perler 迷你 2.6 mm — https://www.miss-pearls.com/en/guides/perler-bead-and-pegboard-sizes/
- Kippadoo：Hama 大方板（#234）29×29＝841 釘；Perler 5.7 英寸；迷你板各品牌不通用 — https://kippadoo.com/guides/hama-perler-artkal-difference
- Perler 官網：Mini 大板 5.875″×5.875″，不適用標準豆 — https://perler.com/products/mini-beads-large-pegboards-2-ct
- mypindou（拼豆底板怎麼選）：5 mm 14×14／29×29；2.6 mm 50／52／57／78／104；40×40 是圖紙檔位不是底板；不能按外形尺寸買 — https://mypindou.com/guides/baseboard/ 與 https://mypindou.com/tools/baseboard-size/
- BeadSheet（2.6 mm 與 5 mm 怎麼選）：格數與厘米對照表 — https://beadsheet.com/zh/bead-size-2-6mm-vs-5mm/
- 豆門：29／52／104 是格數，不一定等於實體板有效釘數，不能假定所有大板是 52×52 — https://doumen.work/blog/board-sizes/

以上都是商家或社群指南，不是品牌官方規格表（Perler 官網只給英寸尺寸）。實際購買前以商品頁寫的「可用釘數」為準。
