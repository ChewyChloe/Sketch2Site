# Preview 與 Production 隔離方案（2026-12-01）

## 現況（已查證）

- GitHub repo 沒有 `main` 分支。只有 `claude/gallant-cerf-2vjpdm`（預設分支）和舊的 `work`。
- Cloudflare 上 11-27～11-28 的「production／main」部署，是 GitHub Actions 用 `--branch=main` 直接上傳的；`main` 只是 Cloudflare 上的分支名稱。最後一版是 8a117b6。
- 11-29 16:18～16:45 之間，Pages 專案連上了 GitHub（Git 整合）。Cloudflare 把 production branch 設成 repo 預設分支 `claude/gallant-cerf-2vjpdm`。
- 之後每次推送開發分支：
  - Cloudflare 自己的 Git 建置：每次都失敗（沒有 build command），不影響線上。
  - GitHub Actions 的直接上傳：分支名稱等於 production branch，所以被記成 **Production**。
  - 已上線到 sketch2site.pages.dev 的 commit：105a349、53fee77、36f9b07、1d309ac。
- Preview 環境沒有任何變數，也沒有 D1。
- Production 的 AI 路由回 `OWNER_REQUIRED`；AI 測試期限 2026-11-28 已過，不會產生 AI 費用。

## 建議方案

目標：開發分支的推送只產生 Preview；Production 只能手動、輸入確認字串後部署。

### 你要做的（依序）

1. **決定 Production 要停在哪一版。** 目前線上是 1d309ac（第二輪驗收的版本）。
   - 若要退回 11-28 的 8a117b6：Cloudflare → Workers & Pages → sketch2site → Deployments → 找到 `ff85e67c` → ⋯ → Rollback to this deployment。
   - 若維持 1d309ac：不用動。
2. **在 GitHub 建立 `main` 分支**（Cloudflare 連了 Git，production branch 只能選 repo 裡存在的分支）。
   - repo 首頁 → 分支下拉選單 → 輸入 `main` → Create branch: main from `claude/gallant-cerf-2vjpdm`。
   - 這不會部署任何東西：工作流程只在開發分支推送時執行。
3. **Cloudflare 改 production branch。**
   - Workers & Pages → sketch2site → Settings → Build → Branch control。
   - Production branch 改成 `main`。
   - 取消勾選「Enable automatic production branch deployments」。
   - Preview branch 選「None」。（Git 整合的建置本來就每次失敗；部署由 GitHub Actions 負責。）
4. **確認線上沒有變。** 開 https://sketch2site.pages.dev ，Deployments 頁的 Production 仍是第 1 步決定的那一版。
5. 告訴我已完成。我會推送，並確認新的部署是 Preview。

### 我已經做的（本機 commit，尚未推送）

- 工作流程加了一道檢查：部署前先讀 Cloudflare 專案的 production branch。
  - 如果這次是 Preview 部署，而分支名稱等於 production branch，就停止並說明原因，不上傳。
  - 所以即使第 3 步還沒做，推送也不會再更新 Production。
- 這道檢查用既有的 `CLOUDFLARE_API_TOKEN`（Pages Edit 可以讀專案設定），不需要新的權限。

### 完成後的行為

| 動作 | 結果 |
| --- | --- |
| 推送 `claude/gallant-cerf-2vjpdm` | 測試、build、秘密掃描，然後 Preview：`https://claude-gallant-cerf-2vjpdm.sketch2site.pages.dev` |
| Actions → Run workflow → production，輸入 `deploy production` | 上傳到 `main`，更新 sketch2site.pages.dev |
| 推送 `main` | 不部署（工作流程不監聽 main；Cloudflare 自動部署已關） |

## Preview 真實 AI 驗收需要的設定

Preview 的 AI 路由和 Production 用同一套保護：擁有者登入、D1 額度帳本、一小時審批窗口。我無法代替你登入 Google，所以這一段需要你操作瀏覽器；我會提供每一步要按什麼、要看到什麼。

### 預算（從本輪剩餘額度切出，不重疊）

| | 文字與視覺 | 圖片 | 費用 |
| --- | --- | --- | --- |
| 已用（本機，至 2026-12-01） | 55 次 | 2 張 | US$0.0884 |
| Preview（保留） | 5 次 | 1 張 | US$0.10 |

清單實際需要 4 次文字與 1 張圖。

Preview 的上限寫在 Preview 的環境變數和它自己的 D1，重新部署不會重置。

### 設定步驟（都在 Cloudflare 的 **Preview** 環境）

1. **D1**：Storage & databases → D1 → Create database，名稱 `sketch2site-preview`。
   - 在它的 Console 依序貼上執行 repo 裡 `drizzle/0000_many_supernaut.sql`、`drizzle/0001_sour_boom_boom.sql` 的內容。
   - 不要綁 Production 的資料庫：兩邊的額度帳本要分開。
2. **綁定**：sketch2site → Settings → Bindings → Add → D1 database → 環境選 Preview → Variable name `DB` → 選 `sketch2site-preview`。
3. **Google 登入**：Google Cloud Console → 你的 OAuth Client → Authorized JavaScript origins 加上 `https://claude-gallant-cerf-2vjpdm.sketch2site.pages.dev`。
4. **變數**（Settings → Variables and Secrets → Preview）：

| 名稱 | 種類 | 值 |
| --- | --- | --- |
| `SKETCH_SITE_ORIGIN` | Text | `https://claude-gallant-cerf-2vjpdm.sketch2site.pages.dev` |
| `GOOGLE_CLIENT_ID` | Text | 和 Production 相同 |
| `SESSION_SECRET` | Secret | 新產生一組（`openssl rand -hex 32`），不要沿用 Production 的 |
| `SKETCH_AI_OWNER_EMAIL` | Text | 你的登入信箱 |
| `OPENAI_API_KEY` | Secret | 和 Production 相同的 Project key |
| `SKETCH_AI_ENABLED`、`SKETCH_AI_BILLING_CONFIRMED`、`SKETCH_AI_TEST_APPROVED`、`SKETCH_AI_MODEL_REVIEWED`、`SKETCH_AI_PRICING_REVIEWED` | Text | `true` |
| `SKETCH_AI_MAX_CALLS` | Text | `5` |
| `SKETCH_AI_BUDGET_USD` | Text | `0.10` |
| `SKETCH_AI_INPUT_USD_PER_MILLION`／`OUTPUT`／`CACHED_INPUT`／`CACHE_WRITE` | Text | `0.1`／`0.5`／`0.01`／`0.125` |
| `SKETCH_AI_TEST_CANVAS_SHA256` | Text | 和 Production 相同 |
| `SKETCH_AI_TEST_EXPIRES_AT` | Text | 開始驗收前才填：一小時內的 ISO 時間，例如 `2026-12-01T15:00:00+08:00` |
| `LOGO_DEV_PUBLISHABLE_KEY`、`LOGO_DEV_SECRET_KEY` | Text、Secret | 和 Production 相同 |
| `SKETCH_AI_IMAGES_ENABLED`、`SKETCH_IMAGE_PRICING_REVIEWED` | Text | `true`（只在要驗收生圖時） |
| `SKETCH_IMAGE_MODEL` | Text | `gpt-image-2` |
| `CF_ACCOUNT_ID`、`CF_BROWSER_TOKEN` | Text、Secret | 選用，見 API_KEYS_SETUP 的 Browser Run 步驟 |

5. 變數改完後要重新部署才會生效：Deployments → 最新的 Preview → ⋯ → Retry deployment。
6. 審批窗口最長一小時。過期後 AI 路由自動關閉，要再驗收就改 `SKETCH_AI_TEST_EXPIRES_AT`。

### 驗收清單（你在 Preview 上操作，共 5 次以內）

| # | 操作 | 應看到 | 次數 |
| --- | --- | --- | --- |
| 1 | 未登入開 `/api/generation/status` | `OWNER_REQUIRED` | 0 |
| 2 | 登入後開 `/api/generation/status` | `configured: true`、`remainingCalls: 5` | 0 |
| 3a | 首頁 → 範例草稿「個人作品集」→ 不做任何修改 → 生成網站 | 三個方向；選一個 → 使用此版本 | 1 |
| 3b | 回草稿 → 描述網站 → 參考圖片加一張 → 等分析完成 | 顯示學到的風格（色調、明暗、氣氛） | 1 |
| 4 | 網站上點標題 → 註解「標題更溫暖，字放大一些」→ 送出 → 套用 | 字變大、文字改寫；前後比較 | 1 |
| 5 | 頁面 → 上線前檢查 → 請 AI 看一眼畫面 | 分數與建議 | 1 |
| 6 | 草稿選圖片框 → 找圖片 → 品牌標誌 → 輸入 `github.com` | 真實標誌放入；網站底部有 Logo.dev 標示 | 0 |
| 7 | 找圖片 → 免費圖庫 → `pour over coffee` → 選一張 | 圖片放入，狀態列顯示授權 | 0 |
| 8 | 找圖片 → AI 生成 → 輸入描述 → 生成一張 → 確認費用 | 先顯示預估費用；確認後才放入 | 1 張 |
| 9 | 再開 `/api/generation/status` | `remainingCalls` 減少的數字和上面相符 | 0 |

注意：Pages 只接受事先核准的固定草稿（比對 `SKETCH_AI_TEST_CANVAS_SHA256`），草稿有任何改動都會回 `DRAFT_HASH_MISMATCH`。所以 3a 一定要在修改草稿之前做。這是既有的安全機制，沒有放寬。細節見 docs/PRODUCTION_RUN_20261128.md 第 4 節。

完成後把每一步的結果告訴我（或截圖），我會寫進驗收報告。任何一步失敗就先停，不要重試同一步超過一次。
