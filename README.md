# Sketch2Site

先在畫布上畫出網站草稿，再請 AI 做成網站。

- 在畫布上拖曳標題、照片、表單排出版面，用一句填空說明給誰看、想要的感覺
- 一張草稿產生三種方向：整頁 3D 空間、互動式平面網站、平面動畫網站
- 100 種動畫素材可篩選、試看後套用
- 生成後可直接改字、調間距、拖曳元件，或在元件上寫註解交給 AI 局部修改
- 上線前檢查、版本紀錄、手機版預覽，最後匯出完整的 React 專案

## Microsoft × NCU AI Innovation 交件資料

| 檔案 | 內容 |
| --- | --- |
| `docs/demo-day/v2/Sketch2Site-DemoDay-v2-靜態版.pptx`／`.pdf` | 提案簡報（無轉場） |
| `docs/demo-day/v2/Sketch2Site-DemoDay-v2.pptx` | 同一份簡報，含轉場與嵌入短片 |
| `docs/demo-day/v2/逐字稿-v2.md` | 3 分鐘發表講稿 |
| `docs/demo-day/Sketch2Site-demo-v3.mp4` | 操作影片（含配樂） |

全隊｜呂沛珍｜資訊管理學系三年級

## 開始
需要 Node.js 24 LTS、npm 11 及 Chromium（端對端測試）。
```sh
npm ci --cache /workspace/.npm-cache
npm run dev
```
啟動後直接拖入元件或點擊新增；選取後切換「編輯元素」。儲存草稿寫入此瀏覽器 IndexedDB，重新整理可恢復最後儲存版本，未儲存修改不會自動寫入。清除瀏覽器資料會刪除草稿。

## 驗證
```sh
npm run typecheck
npm test
npm run test:e2e
VITE_TEST_SECRET=SKETCH2SITE_TEST_SECRET_83f21c npm run build
npm run check:secrets
npm audit --cache /workspace/.npm-cache
```
Playwright 使用 /usr/bin/chromium；其他路徑設定 CHROMIUM_PATH。截圖位於 test-results/，不提交 Git。測試有自己的 Vite 服務，先停止占用 5173 的開發服務再跑測試。

設計與工程規範見 DESIGN_SYSTEM.md、ARCHITECTURE.md；開發流程與驗證紀錄（AGENTS.md、STATUS.md、TASKS.md）在開發分支 claude/gallant-cerf-2vjpdm。正式部署安全標頭另見 SECURITY.md，本輪沒有部署。


## 頁面預覽
按「預覽」開啟固定範例，可切換桌面／手機尺寸、重播動畫，或透過「載入頁面」讀取本機 PageSpec v2 JSON（200 KB 上限）。範例定義在 src/pageFixtures.ts，完整合約見 src/pageSpec.ts 與 ARCHITECTURE.md。
固定範例不是草稿生成結果，不會回寫 CanvasSpec；已套用的修改自動儲存到本機，重新整理／正常關閉再開啟可恢復最後成功提交的版本；Undo/Redo 不跨重新開啟保留。圖片僅支援內建示意資產，連結／效果／樣式皆受白名單限制。


## 頁面保存
「已儲存」狀態出現後才代表 IndexedDB 交易完成；保存失敗仍保留本頁修改，可重試。兩個分頁從同一版本修改時會拒絕過期寫入，請重新載入，不會自動合併。
損毀資料會停用預覽並保留原紀錄；確認「以範例重新開始」後才原子備份原始值並替換。備份在 sketch2site/pageBackups，可用瀏覽器開發者工具診斷，不能當可信頁面直接執行。
IndexedDB 可由本機使用者檢視／修改，未宣稱加密。清除網站資料會刪除草稿、頁面及備份；不提供雲端備份。


## 生成服務（Phase 5）
兩個終端分別執行：
```sh
npm run dev
npm run dev:api
```
預設僅 loopback，前端 5173 代理到後端 8787。金鑰／核對費率／啟用旗標未設定時會顯示「AI 尚未設定」，不產生付費請求；原草稿與預覽照常使用。
從 .env.example 建立不提交的 .env，只在後端安全填入金鑰；先核對官方當日模型、Responses／strict Schema、推理預設與價格，再設定三種費率及 SKETCH_AI_MODEL_REVIEWED／SKETCH_AI_PRICING_REVIEWED；取得明確付費授權後才設 SKETCH_AI_ENABLED。模型僅後端設定。官方價格文件目前在此環境 CONNECT 403；沒有寫入未核實的當日價格。不要將金鑰貼到聊天或 VITE_*。
按鈕先設定合法連結，圖片目前只用內建示意素材。生成結果為候選，按「使用此版本」後才保存；返回草稿不會覆蓋已有頁面。輸入上限、用量及安全限制見 ARCHITECTURE.md／SECURITY.md。
npm run test:e2e 會另外啟動 8788 的隔離 Mock API；不需真實金鑰、不會呼叫真實模型，畫面明示非 AI。真實 API 驗收必須另有明確付費測試授權，不包含在一般測試指令。


Phase 5.1 預設 gpt-6-luna 是尚未完成官方核實的候選，並非已驗證可用的模型；不再啟用舊預設。保持 .env.example 的停用狀態，先閱讀 [生成驗收計畫](docs/GENERATION_EVALUATION.md)。使用者需自行確認 API Project 支出限制。授權一次時設定 SKETCH_AI_MAX_CALLS=1、SKETCH_AI_BUDGET_USD 不超過核准金額；上限 5 次／$0.25，不可重啟繞過。本機可用 `cp .env.example .env` 後自行以編輯器填入秘密，切勿把檔案內容列印或貼回聊天；環境設定只是配置，不代表付費授權。`npm run generation:preflight` 是不讀 .env、不連網的五份草稿指紋檢查。

### 動態設計參考與致謝
Sketch2Site 的部分動畫設計概念參考了 [Hannah’s Motion Library](https://kittenjam-motion-library.vercel.app/) 所整理的網頁動態效果。
感謝 Hannah 與相關創作者分享動態設計作品，讓我們能研究不同的互動方式與視覺表現。
Sketch2Site 會依照自身的元件架構、操作需求與設計語言，獨立開發動畫功能。第三方內容如有直接使用，將另行標註來源及適用授權。

參考盤點與來源紀錄見 [docs/motion-reference](docs/motion-reference/INVENTORY.md)。
