# A、B、C 示範專案檔

第二輪真實 AI 驗收的三個網站，從驗收用的瀏覽器資料匯出（頁面 → 下載專案檔）。每個檔案包含草稿、網站、版本紀錄（含每一版的草稿）和用到的圖片。

| 檔案 | 網站 | 版本 | 圖片 | 模式 |
| --- | --- | --- | --- | --- |
| `A.sketch2site.json` | 山腰咖啡（3 頁） | 20 | 3 | 智慧補全、保留構圖 |
| `B.sketch2site.json` | 林小晴作品集（2 頁） | 5 | 0（作品圖是內建素材） | 完全保留構圖、參考圖 |
| `C.sketch2site.json` | 攝影社招生（2 頁） | 6 | 3 | 自由創作、重新排版、問答展開 |

## 怎麼開

1. 開 Sketch2Site（Preview 網址），進到網站工作區。
2. 右上「頁面」→「開啟專案檔」→ 選檔案。
3. 會新增一個專案並切換過去；原本的專案不會被取代。

## 已確認

在沒有任何資料的新瀏覽器開啟三個檔案：

- 名稱正確；
- 版本數正確（20／5／6）；
- 圖片全部顯示，沒有破圖。

截圖：`*-site.png` 是原本的瀏覽器，`*-opened.png` 是新瀏覽器開啟後。

## 限制

- A 的菜單與關於頁仍是範例照片（自動補圖沒有找到夠好的照片，這一項標為未完成）。
- 版本紀錄中 12-01 之前存的版本沒有草稿；還原那些版本時只還原網站，草稿不變，畫面會說明。
- 在 Preview 上，「生成網站」只接受事先核准的固定草稿（雜湊比對）。A、B、C 本身不能重新生成網站；AI 修改、設計檢查、局部生成、找圖片都可以用。

## 在 Preview 上已確認（2026-12-01）

- 網址：https://claude-gallant-cerf-2vjpdm.sketch2site.pages.dev （commit 50a8605）
- Production 仍是 1d309ac（https://sketch2site.pages.dev ，index-O1VYF17y.js），沒有被更新。
- 工作流程從 Cloudflare 讀到：「Production branch is 'main'; 'claude/gallant-cerf-2vjpdm' deploys as a preview」。
- 在 Preview 的新瀏覽器開啟 A、B、C：版本 20／5／6、破圖 0。截圖 `preview-*-opened.png`。
- 未登入時 AI 路由回 OWNER_REQUIRED。Preview 還沒有 D1 與變數，所以登入後 AI 功能會顯示未設定。
