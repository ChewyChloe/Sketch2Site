# 圖片來源、生圖與靈感擷取：官方文件查核（2026-11-29）

在開發容器內以 curl 讀取官方頁面。讀不到的頁面照實記錄原因，沒有用搜尋摘要代替。

## 讀不到的來源

| 來源 | 原因 |
|---|---|
| https://unsplash.com/api-terms | HTTP 401，網站回傳瀏覽器驗證頁（Anubis），未嘗試繞過 |
| https://www.awwwards.com/（含 robots.txt） | 連線被對方重設（Connection reset by peer） |
| https://x.com/tomkrcha/status/2044433115985457392 | 只取得頁面標題與 og:description：「Introducing Code on Canvas in @pendev — AI design tool for Claude and Codex…」，沒有完整貼文 |
| Openverse 服務條款中的快取規定 | 條款與限流文件都沒有提到 |

## OpenAI Images

來源：developers.openai.com 的 image-generation 指南、pricing、images/edit 參考；openai.com/zh-Hant/business/images-api/；usage-policies。

- 目前模型：`gpt-image-2.6-sunburst`（細緻、編輯）、`gpt-image-2.6-flare`（快速）。仍可用：2.5 系列、`gpt-image-2`、`gpt-image-1.5`、`gpt-image-1-mini`。`gpt-image-1` 已於 2026-10-23 停用。
- 使用前可能需要完成 API Organization Verification。
- 尺寸：建議 1024×1024、1536×1024、1024×1536；2.6 可自訂（邊長為 16 的倍數、比例 1:3～3:1、最長邊 ≤3840、總像素 655,360～8,294,400）。
- 品質：low、medium、high、xhigh、max、auto（2.5、2.6）。
- 透明背景：`background: transparent`，輸出需為 png 或 webp。
- 編輯：`POST /v1/images/edits`，mask 需與原圖同格式同尺寸並有 alpha；遮罩依提示詞處理，不保證完全照形狀。
- 費用（每百萬 token）：2.6／2.5／gpt-image-2 圖片輸入 $8、輸出 $30；gpt-image-1-mini 輸入 $2.5、輸出 $8。gpt-image-2 參考單張價：low 約 $0.005～0.006、medium 約 $0.04～0.05、high 約 $0.17～0.21。
- 內容政策：不得未經同意使用他人肖像造成混淆、不得冒充、不得侵害他人智慧財產。
- 被審查擋下：`moderation_blocked`，不可自動重試。

## Unsplash

來源：unsplash.com/documentation、help.unsplash.com 的 API guidelines、hotlinking、triggering a download、attribution 頁。

- 限額：Demo 每小時 50 次、Production 每小時 1000 次（只計 api.unsplash.com）。需要「Apply for Production」審核。
- 金鑰：Access Key 與 Secret Key 都必須保密，前端需透過伺服器代理。
- 搜尋：`GET /search/photos`，參數 query、page、per_page、order_by、content_filter、color、orientation（landscape、portrait、squarish）。
- 必須 Hotlink：使用 `photo.urls` 的網址，可加 w、h、crop、fit 等參數，需保留 ixid；原圖預設不可重新託管。
- 使用者插入照片時，要呼叫 `photo.links.download_location`（需授權）。
- 署名格式：Photo by 〈攝影師連結（含 utm_source、utm_medium=referral）〉 on 〈Unsplash 連結〉。
- 限制：用於「非自動化、高品質、真實的體驗」；不可資料探勘、不可用於訓練 AI。
- 結論：只做「使用者主動搜尋、挑選、確認」的流程，不做全自動補圖。匯出網站保留 Hotlink 與署名。

## Logo.dev

來源：logo.dev/docs（logo-images、api-reference、attribution、rate-limits、fair-use、api-keys）、logo.dev/pricing。

- `pk_` publishable key：只用於 img.logo.dev，可放前端並設定網域限制。`sk_` secret key：只用於 api.logo.dev，留在伺服器。
- 找不到真正標誌時，CDN 預設回傳自動生成的字母圖（HTTP 200 或 202）。加上 `fallback=404` 才會回 404，這是判斷真偽的唯一方法。
- 免費方案每月 50 萬次 CDN 請求；商業用途需在公開網站放「Logos provided by Logo.dev」連結。
- 合理使用：不可由伺服器代抓再轉給使用者、不可代理、不可大量擷取；要在使用者瀏覽器載入。
- 商標：只能用來識別品牌，不可暗示背書。

## Openverse

來源：api.openverse.org/v1/schema、docs.openverse.org 的服務條款與 authentication 文件、實際回應標頭。

- 註冊：`POST /v1/auth_tokens/register/`（name、description、email），回傳 client_id 與 client_secret（只顯示一次）。需點擊驗證信，否則與匿名同限額。
- 取得 token：`POST /v1/auth_tokens/token/`（form-urlencoded、client_credentials），有效 10 小時。
- 匿名限額：每分鐘 100 次、每天 1000 次（回應標頭）。驗證後的限額文件未寫數字。
- 429 時讀 `x-ratelimit-*` 標頭；文件沒有承諾 Retry-After。
- 條款：遵守限額、不可擷取整個目錄、不可用多台機器規避限額、要正確署名。
- 搜尋參數：q、license、license_type（commercial、modification）、category（photograph、illustration）、aspect_ratio（square、tall、wide）、size、mature 等；回應有 attribution、creator、license_url、foreign_landing_url。

## Cloudflare Browser Run（原 Browser Rendering）

來源：developers.cloudflare.com/browser-run（index、get-started、screenshot、limits、pricing）。

- 綁定：`browser: { binding: "BROWSER" }`；`env.BROWSER.quickAction("screenshot", …)` 需 compatibility_date ≥ 2026-03-24。文件範例只寫 Workers。
- REST：`POST /accounts/<id>/browser-run/screenshot`，需要具「Browser Run - Edit」權限的 token。
- 參數：viewport、screenshotOptions（fullPage 等）、gotoOptions（waitUntil、timeout）、waitForSelector、addStyleTag。
- 限制：免費每天 10 分鐘瀏覽器時間、Quick Actions 每 10 秒 1 次、同時 3 個瀏覽器；付費每月含 10 小時，超過每小時 $0.09；逾限回 429 與 Retry-After。

## Awwwards 與 MUUUUU

- Awwwards-mcp（MIT）：主要以 HTML 正規表示式擷取 awwwards.com 篩選頁，README 註明僅供個人非商業用途。授權用途不符商業網站產生器，不採用、不複製其擷取方式。
- MUUUUU.org：robots.txt 只禁止 /wp-admin/。有完整分類（色彩、產業、網站類型、互動、照片、字體、線條、版型等），案例頁有原始網站連結。可作為案例發現來源，但需低頻、快取、尊重條款。
