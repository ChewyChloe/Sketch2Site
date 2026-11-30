# Preview 與 Production 隔離方案（2026-12-01，第二版）

依據 Cloudflare 文件：
[Branch deployment controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)、
[Functions bindings](https://developers.cloudflare.com/pages/functions/bindings/)。

## 0. 目前狀態（2026-12-01 更新）

| 步驟 | 狀態 | 怎麼確認的 |
| --- | --- | --- |
| A. GitHub main 指向 1d309ac | 完成（你） | `git fetch origin main` → 1d309ac |
| B. Cloudflare production branch＝main、Production 與 Preview 自動部署關閉 | 完成（你） | 推送時工作流程會讀實際設定並記在 log（我沒有 Cloudflare token，無法直接讀） |
| C. GitHub 環境 production 必要審核人 | 未確認 | 建議設定；沒有它，Production 仍需手動執行、分支 main、輸入確認字串 |
| D. 確認 | 進行中 | 線上仍是 1d309ac（index-O1VYF17y.js），AI 路由 OWNER_REQUIRED；推送後確認新部署是 Preview |
| Preview 的 D1、變數、登入來源 | 未設定 | 第 4 節，Preview 才能用真實 AI |

## 1. 隔離前的狀況（已查證）

| 項目 | 狀態 | 怎麼查的 |
| --- | --- | --- |
| 線上 Production | **1d309ac**（`index-O1VYF17y.js`） | 2026-12-01 再開 sketch2site.pages.dev，bundle 名稱相同 |
| Cloudflare production branch | `claude/gallant-cerf-2vjpdm`（11-29 連上 GitHub 時自動設成 repo 預設分支） | 部署紀錄；Actions 記錄 |
| 結果 | Actions 用 `--branch=claude/gallant-cerf-2vjpdm` 上傳 → 被當成 Production。105a349、53fee77、36f9b07、1d309ac 都這樣上線 | 部署紀錄 |
| Cloudflare 自己的 Git 建置 | 每次推送都會跑，每次都失敗（沒有 build command），沒有上線過 | 部署紀錄 |
| GitHub `main` 分支 | **不存在**。Cloudflare 上的「main」只是 11-27～11-28 Actions 直接上傳時用的名稱，最後一版 8a117b6 | `git branch -r` |
| Preview 環境 | 沒有變數、沒有 D1 | Settings |
| 1d309ac 之後的本機 commit | c36173d、f3816f0、2640ca3、5b28f6e、71139f2、28bd971、e0d662f、9eeadf3 與之後的本輪 commit，**都沒有推送** | `git log origin/...` |

結論：現在只要推送開發分支，Actions 就會更新 Production。所以在第 3 節的設定完成並確認之前，我不推送。

## 2. 目標

| 動作 | 結果 |
| --- | --- |
| 推送 `claude/gallant-cerf-2vjpdm` | 測試、build、秘密掃描 → **只有 Preview**：`https://claude-gallant-cerf-2vjpdm.sketch2site.pages.dev` |
| 推送 `main` | 什麼都不部署 |
| 更新 Production | 只有一條路：Actions → Run workflow，分支選 `main`、target `production`、輸入 `deploy production`，再由你在 GitHub 按「Approve」 |
| Cloudflare 的 Git 建置 | 完全不跑（避免和 Actions 重複部署） |

Production 起點是**目前線上的 1d309ac**，不是最新的開發 commit。

## 3. 設定步驟

標示：🧑 你操作　🤖 我在你核准後操作　✅ 已完成（本機，未推送）

### 步驟 A：建立 `main`，指向 1d309ac

- 🤖 我可以做：`git push origin 1d309ac:refs/heads/main`。**需要你核准**（這是推送到新分支）。
  - 不會部署：工作流程只監聽開發分支；Cloudflare 現在的 production branch 不是 main，Git 建置如果有跑，也會和以前一樣失敗、不上線。
- 🧑 或你自己做：GitHub → repo → Branches → New branch → 名稱 `main` → Source 選 commit `1d309ac`（不要選開發分支，那會用最新的 commit）。
- 如果你想讓 Production 退回 11-28 的 8a117b6，告訴我，`main` 就改指 8a117b6，步驟 D 再做 rollback。

### 步驟 B：Cloudflare 分支控制（Production 設定變更，需要你核准並親自操作）

🧑 Workers & Pages → `sketch2site` → Settings → Build → **Branch control**：

1. Production branch：改成 `main`。
2. **取消勾選** Enable automatic production branch deployments。
3. Preview branch：選 **None**。
4. 儲存。

這三項讓 Cloudflare 的 Git 整合不再建置任何分支。部署只剩 Actions 的直接上傳：分支名稱不是 `main` 的上傳，Cloudflare 一律記成 Preview。

改完後 Production 部署不會變：它仍是 1d309ac，直到有人上傳 `main`。

### 步驟 C：GitHub 環境核准（需要你操作）

🧑 GitHub → repo → Settings → Environments → New environment，名稱 `production`：

1. Required reviewers：勾選並加上你自己。
2. Deployment branches and tags：選 Selected branches → 加 `main`。
3. 儲存。

工作流程的 production job 已經用這個環境。設好之後，即使有人按了 Run workflow，也要你按 Approve 才會上傳。

### 步驟 D：確認（我做，不需要任何權限）

🤖 你回覆「B、C 完成」後：

1. 我再開 sketch2site.pages.dev，確認 bundle 仍是 `index-O1VYF17y.js`。
2. 我推送開發分支。工作流程會先讀 Cloudflare 的 production branch：
   - 如果還是 `claude/gallant-cerf-2vjpdm`，它**停止、不上傳**，並在 log 說明（f3816f0 加的檢查）。
   - 是 `main` 才會上傳成 Preview。
3. 我確認：新部署在 Deployments 頁是 Preview；Production 沒變；Preview 網址的 `/api/generation/status` 回 `OWNER_REQUIRED`。

### ✅ 已在本機改好的工作流程（`.github/workflows/deploy-pages.yml`）

- Preview 上傳前：分支名稱等於 Cloudflare production branch 就停止。
- Production 只接受：手動執行、分支 `main`、輸入 `deploy production`、GitHub 環境 `production` 核准。
- Production 上傳前：再確認 Cloudflare 的 production branch 就是 `main`。不是就停止。
- 推送 `main` 不會觸發工作流程。

## 4. Preview 的獨立設定

Cloudflare Pages 的變數和綁定是按環境（Production／Preview）分開的。Preview 有自己的資料庫和上限，所以：

- Preview 的呼叫只記在 Preview 的 D1。
- Preview 用不到 Production 的額度。
- Production 的額度也不會被 Preview 用掉。
- 重新部署不會重置額度：額度在 D1 裡，不在程式裡。

### 4.1 D1（🧑，或 🤖 如果你給我一個只限 D1 的 token；建議你操作）

1. Storage & databases → D1 → Create，名稱 `sketch2site-preview`。
2. Console 依序執行 repo 的 `drizzle/0000_many_supernaut.sql`、`drizzle/0001_sour_boom_boom.sql`。
3. sketch2site → Settings → Bindings → Add → D1 database → **環境：Preview** → Variable name `DB` → `sketch2site-preview`。

不要把 Production 的資料庫綁到 Preview。

### 4.2 登入

- 🧑 Google Cloud Console → OAuth Client → Authorized JavaScript origins 加 `https://claude-gallant-cerf-2vjpdm.sketch2site.pages.dev`。
- 驗收時請用這個固定網址，不要用每次部署的 `xxxx.sketch2site.pages.dev`：`SKETCH_SITE_ORIGIN` 只接受一個網址，其他網址的 AI 請求會被拒絕。

### 4.3 變數（🧑 Settings → Variables and Secrets → **Preview**）

秘密只在 Cloudflare 填，不要貼到聊天或 GitHub。

| 名稱 | 種類 | 值 |
| --- | --- | --- |
| `SKETCH_SITE_ORIGIN` | Text | `https://claude-gallant-cerf-2vjpdm.sketch2site.pages.dev` |
| `GOOGLE_CLIENT_ID` | Text | 和 Production 相同 |
| `SESSION_SECRET` | Secret | **新產生**一組（`openssl rand -hex 32`），不沿用 Production |
| `SKETCH_AI_OWNER_EMAIL` | Text | 你的登入信箱 |
| `OPENAI_API_KEY` | Secret | 和 Production 相同的 Project key |
| `SKETCH_AI_ENABLED`、`SKETCH_AI_BILLING_CONFIRMED`、`SKETCH_AI_TEST_APPROVED`、`SKETCH_AI_MODEL_REVIEWED`、`SKETCH_AI_PRICING_REVIEWED` | Text | `true` |
| `SKETCH_AI_MAX_CALLS` | Text | `5`（文字與圖片合計） |
| `SKETCH_AI_BUDGET_USD` | Text | `0.10` |
| `SKETCH_AI_INPUT_USD_PER_MILLION`／`OUTPUT`／`CACHED_INPUT`／`CACHE_WRITE` | Text | `0.1`／`0.5`／`0.01`／`0.125` |
| `SKETCH_AI_TEST_CANVAS_SHA256` | Text | 和 Production 相同（固定草稿雜湊） |
| `SKETCH_AI_TEST_EXPIRES_AT` | Text | 驗收前才填：一小時內的時間，例如 `2026-12-01T15:00:00+08:00` |
| `LOGO_DEV_PUBLISHABLE_KEY`、`LOGO_DEV_SECRET_KEY` | Text、Secret | 和 Production 相同 |
| `SKETCH_AI_IMAGES_ENABLED`、`SKETCH_IMAGE_PRICING_REVIEWED` | Text | `true`（只在要驗收生圖時） |
| `SKETCH_IMAGE_MODEL` | Text | `gpt-image-2` |

不設 `SKETCH_AI_DRAFT_POLICY`：Pages 拒絕它，固定草稿雜湊照常檢查。

變數改完要重新部署才生效：Deployments → 最新的 Preview → ⋯ → Retry deployment（這是 Preview，不影響 Production）。

### 4.4 保留的保護

| 保護 | Preview |
| --- | --- |
| 擁有者登入（`OWNER_REQUIRED`） | 保留 |
| 只有 `SKETCH_AI_OWNER_EMAIL` 可用 | 保留 |
| 固定草稿雜湊（生成網站） | 保留 |
| 一小時審批窗口 | 保留 |
| D1 次數與金額上限、最壞情況預扣 | 保留，獨立帳本 |
| 固定費率檢查 | 保留 |

## 5. 付費額度

| | 文字與視覺 | 圖片 | 記帳金額 |
| --- | --- | --- | --- |
| 本機上限 | 60 | 4 | US$0.50 |
| 已用（本機帳本，57 次全部成功） | 55 | 2 | US$0.088421 |
| 剩餘 | 5 | 2 | US$0.411579 |
| **分給 Preview** | 5 次（文字＋圖片合計） | 其中最多 1 張 | US$0.10 |

Preview 的 5 次是從剩餘額度切出來的，不是新的額度。本機不再呼叫付費 AI。重啟伺服器或重新部署都不會重置任何帳本。

## 6. 回復方式

- 想撤銷：Cloudflare Branch control 改回原值；刪除 GitHub `main` 分支。Production 部署不受影響。
- Production 出問題：Deployments → 1d309ac 那一筆 → ⋯ → Rollback。
