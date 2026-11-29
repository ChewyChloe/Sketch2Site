# 圖片來源與網頁靈感：需要的金鑰與設定（2026-11-29）

不設定任何新金鑰也能用的部分：
- Openverse 匿名搜尋。
- MUUUUU 案例發現。
- 本機 Chromium 截圖。
- 不用 AI 的畫面量測。
- 上傳圖片。

下表是讓 Preview／Production 也能使用其餘功能需要的設定。**請不要把任何金鑰貼到聊天裡。**

## 設定位置

- **Cloudflare（Preview 與 Production 各自設定）：**
  1. 打開 Cloudflare 後台 → Workers & Pages → sketch2site → Settings → Variables and Secrets。
  2. 秘密選「Secret（加密）」，一般設定選「Text」。
  3. Preview 與 Production 是分開的兩組，要各填一次。
- **本機：** 填在專案根目錄的 `.env`。這個檔已被 git 忽略，只有 `npm run dev:api` 會讀。

## 必要（要用該功能才需要）

| 用途 | 變數名稱 | 種類 | 申請網址 | 免費額度 | 安全要求 |
|---|---|---|---|---|---|
| Unsplash 照片（使用者按「搜尋」時才呼叫） | `UNSPLASH_ACCESS_KEY` | Secret | https://unsplash.com/oauth/applications → New Application | Demo 每小時 50 次；送審 Production 後每小時 1000 次 | Access Key 也要保密，只放伺服器。Secret Key 本功能用不到，不要設定。 |
| Logo.dev 品牌標誌（顯示） | `LOGO_DEV_PUBLISHABLE_KEY`（`pk_` 開頭） | Text | https://www.logo.dev/ 註冊後在 Dashboard → API Keys | 每月 50 萬次圖片請求 | 依官方設計放在圖片網址裡。請在 Logo.dev 後台限制只允許你的網域（sketch2site.pages.dev 與 Preview 網域）。商業用途需要網站上的「Logos provided by Logo.dev」連結（已自動加上）。 |
| 正式環境網頁截圖（Browser Run，REST 方式） | `CF_ACCOUNT_ID`、`CF_BROWSER_TOKEN` | Text、Secret | https://dash.cloudflare.com/profile/api-tokens → Create Token → Custom → 權限選 Account／Browser Run／Edit | 免費方案每天 10 分鐘瀏覽器時間、每 10 秒 1 次 | 另建一把只有 Browser Run 權限的 token，不要沿用部署用的 `CLOUDFLARE_API_TOKEN`。 |

Browser Run 也可以用 binding（不需要 token）：在 Workers 用 wrangler 設 `browser = { binding = "BROWSER" }`。程式兩種都支援，有 binding 時優先用。Pages 專案的設定頁是否提供 Browser Run binding，我沒能從這裡確認，所以列 REST token 為主要方式。

## 選用

| 用途 | 變數名稱 | 種類 | 申請網址 | 免費額度 | 說明 |
|---|---|---|---|---|---|
| Openverse 已驗證存取（限額較高） | `OPENVERSE_CLIENT_ID`、`OPENVERSE_CLIENT_SECRET` | Secret | https://docs.openverse.org/api/guides/register.html | 免費；匿名每分鐘 100、每天 1000 次 | 註冊步驟見下方。client_secret 只顯示一次。要點驗證信才會提高限額。沒設定時自動用匿名。 |
| Logo.dev 品牌名稱搜尋 | `LOGO_DEV_SECRET_KEY`（`sk_` 開頭） | Secret | 同 Logo.dev Dashboard | 同上 | 沒設定時只能輸入網域（例如 example.com）。 |
| OpenAI 生成圖片 | `SKETCH_AI_IMAGES_ENABLED=true`、`SKETCH_IMAGE_PRICING_REVIEWED=true`、`SKETCH_IMAGE_MODEL=gpt-image-2` | Text | 沿用現有的 OpenAI key；可能需要先完成 https://platform.openai.com/settings/organization/general 的 Organization Verification | 無免費額度 | 付費。每張都要你在畫面上確認費用，走 D1 額度帳本，不重試。**請在核准付費驗收後再開啟。** |

### Openverse 註冊（在你自己的電腦執行）

1. 執行註冊指令（把 email 換成你的）：

```bash
curl -X POST https://api.openverse.org/v1/auth_tokens/register/ -H "Content-Type: application/json" -d '{"name":"sketch2site","description":"Licensed picture search for a website builder","email":"you@example.com"}'
```

2. 回應裡的 `client_id` 與 `client_secret` 只顯示一次。請直接填進上面的 Cloudflare Secret 與 `.env`。
3. 點信箱裡的驗證連結。

## 不需要的

- 不需要 Awwwards 金鑰。Awwwards 沒有公開 API；本程式只讀公開列表，而且要 robots.txt 允許。從開發環境連線會被對方重設，所以只要它連不上，就會標成「連不上」，不會繞過。
- 不需要 MUUUUU 金鑰。它的 robots.txt 只擋 /wp-admin/。
