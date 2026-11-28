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
| 7 | 咖啡店 | PASS（請求大小、空白判定） | 免費 | server/smartFill.test.ts（補全／自由創作請求 < 24 KB） |
| 8 | 社團 | PASS（同上，並修正「立即報名」誤判） | 免費 | 同上 |
| 9 | 素材來源未設定 | PASS | Mock | smart-fill.spec.ts 檢查「授權圖庫搜尋（尚未設定）」；不產生假圖 |
| 10 | 網站封鎖擷取 | PASS | Mock | tests/web-inspiration.spec.ts「網站不允許 AI 擷取」 |
| 11 | 桌機／平板／手機 | PARTIAL | 免費 | 桌機 1440 E2E；平板、手機的計畫步驟與提議面板未截圖驗證 |
| 12 | React 匯出 | PASS | 免費 | tests/export.spec.ts（含 smartFillSchema.ts 打包、獨立建置） |
| 13 | 儲存／重新載入／復原 | PARTIAL | Mock | 復原、重做 E2E PASS；aiContent 重新載入後保留未驗證 |
| 14 | 未授權／超出額度 | PASS（沿用） | 免費 | 補全不新增路由，沿用 /api/generation 的 OWNER_REQUIRED、CSRF、D1 額度測試（server/api.test.ts、sitesWorker.test.ts） |
| 15 | 真實 AI 補全品質 | NOT TESTED | 真實 | 本輪未授權付費呼叫 |

## 已知問題（本輪之前就存在）
- 忠實還原模式下，「巷口咖啡小店」範例的生成請求超過 16 KB 上限（社團範例加上描述也超過），本機請求會回「LIMIT」。已用上一個 commit 2bb36a2 的 worktree 確認位元組數相同，不是本輪造成的。要放寬需調整請求上限（費用政策），等擁有者決定；本輪未修改。
- graphics-motion-modes「scroll-counter」：本輪之前的 3064ecb 就已失敗，未修改該測試。
