# 智慧補全／自由創作 測試矩陣（2026-11-28）

標記：**Mock** = 測試伺服器的固定假答案，走真實本機 API 路徑（擁有者 session、CSRF、Zod、同一套 applyFill），**不能證明 AI 寫作品質**；**免費** = 純程式邏輯或瀏覽器操作，不需要 AI；**真實** = 付費 AI 呼叫。本輪付費呼叫 0，所以沒有任何「真實」項目。

| # | 情境 | 狀態 | 類型 | 證據 |
|---|---|---|---|---|
| 1 | 全空白草稿（只有範本標題、文字、按鈕、圖片框） | PASS | Mock | tests/smart-fill.spec.ts 第 1 案、server/smartFill.test.ts「server fills blanks」 |
| 2 | 部分填寫（作者寫了標題） | PASS | 免費 | src/smartFill.test.ts「template placeholders…」「starter button word…」 |
| 3 | 全部填好的草稿 | PASS | 免費 | server/smartFill.test.ts 範例草稿：咖啡、社團、課程沒有空白文字 |
| 4 | 鎖定元素 | PASS | 免費 | src/smartFill.test.ts（鎖定不算空白）；提議只新增、不動既有元素（src/proposals.test.ts） |
| 5 | 只有文字、沒有圖片 | PASS | 免費 | src/smartFill.test.ts（圖片需求只對空相框） |
| 6 | 作品集多圖 | NOT TESTED | — | 沒有作品集範例草稿；空相框邏輯同 #1 |
| 7 | 咖啡店 | PASS（請求大小、空白判定） | 免費 | server/smartFill.test.ts（三種模式皆 < 16 KB） |
| 8 | 社團 | PASS（同上，並修正「立即報名」誤判） | 免費 | 同上 |
| 9 | 素材來源 | PASS（Mock）／BLOCKED（真實） | Mock | smart-fill.spec.ts：自動放入、重新推薦、復原、真實圖框不放；server/openverse.test.ts 篩選與下載安全。真實 Openverse 查詢被匿名限流，待重跑 |
| 10 | 網站封鎖擷取 | PASS | Mock | tests/web-inspiration.spec.ts「網站不允許 AI 擷取」 |
| 11 | 桌機／平板／手機 | PARTIAL | 免費 | 桌機 1440 E2E；平板、手機的計畫步驟與提議面板未截圖驗證 |
| 12 | React 匯出 | PASS | 免費 | tests/export.spec.ts（含 smartFillSchema.ts 打包、獨立建置） |
| 13 | 儲存／重新載入／復原 | PARTIAL | Mock | 復原、重做 E2E PASS；aiContent 重新載入後保留未驗證 |
| 14 | 未授權／超出額度 | PASS（沿用） | 免費 | 補全不新增路由，沿用 /api/generation 的 OWNER_REQUIRED、CSRF、D1 額度測試（server/api.test.ts、sitesWorker.test.ts） |
| 15 | 真實 AI 補全品質 | NOT TESTED | 真實 | 本輪未授權付費呼叫 |

## 已知問題（本輪之前就存在）
- 已解決：咖啡、社團範例超過 16 KB 的問題，改以精簡規則、schema 與 outline 解決，上限未放寬（server/smartFill.test.ts 檢查三範例 × 三模式）。
- graphics-motion-modes「scroll-counter」：本輪之前的 3064ecb 就已失敗，未修改該測試。
