# 網路靈感搜尋紀錄（2026-11-28，真實呼叫）

這份紀錄只用已保存的結果整理，沒有新的付費呼叫。

原始檔放在開發容器的 `outputs/inspiration-live/`，不提交到版本庫：

- `search.json`、`captures.json`、`analysis.json`
- 4 張截圖 `case-1.jpg`、`case-3.jpg`、`case-4.jpg`、`case-5.jpg`

截圖是第三方網站的畫面，只供這次分析與驗收，不放進專案、不放進生成的網站。

## 1. 使用者需求（搜尋輸入）

| 欄位 | 內容 |
|---|---|
| 用途 | 社區咖啡店網站 |
| 對象 | 學生與附近居民 |
| 感覺 | 溫暖、安靜、有手作感 |
| 補充 | 手沖咖啡、自家烘豆、適合讀書的座位 |
| 避開 | 連鎖品牌、外送平台 |

## 2. 搜尋（付費呼叫 1，OpenAI web_search）

AI 產生的關鍵字：

- independent neighborhood cafe website design
- specialty coffee roaster web design case study
- warm editorial coffee shop website

搜尋工具實際執行 2 次搜尋，引用 70 個來源。AI 提出 6 個網站，6 個都在引用來源中，0 個被剔除。

用量：輸入 19,523、輸出 460（推理 134）tokens。token 費用約 US$0.0027；搜尋費依公開價目每千次 US$10 估算，約 US$0.02，未對帳單。

| # | 原始網址 | 名稱 | AI 說明 | 截圖 |
|---|---|---|---|---|
| 1 | https://existdigital.co.uk/our-work/black-and-bloom-coffee/ | Black and Bloom Coffee | 獨立精品咖啡店，影像呈現溫暖店內氛圍 | 成功 case-1 |
| 2 | https://www.thehighstreetdigital.com/portfolio/the-daily-grind | The Daily Grind Coffee House | 暖調編輯風格，菜單與店舖故事清晰易找 | 25 秒內沒載完，略過 |
| 3 | https://www.olivianelson.design/prufrock-case-study | Prufrock Coffee Company | 以在地學生與居民為對象，適合社區咖啡店 | 成功 case-3 |
| 4 | https://www.joonwoopark.me/work/provecho | Provecho | 呈現咖啡烘焙品牌故事與咖啡館服務 | 成功 case-4 |
| 5 | https://kitsuneweb.studio/portfolio/komorebi/ | KOMOREBI | 自家烘豆與咖啡館體驗，留白安靜有質感 | 成功 case-5 |
| 6 | https://www.nishchalkc.com.np/projects/aurora-roast-cafe/ | Aurora Roast Café | 小批次烘焙主題，編輯感設計呼應手作 | 25 秒內沒載完，略過 |

截圖前都先讀過 robots.txt，沒有網站禁止。截圖方式：先捲過整頁，再拍前兩個畫面、各等 2 秒、接起來，寬 768。

注意：4 個成功的頁面都是設計工作室的「案例介紹頁」，不是咖啡店本身的網站。所以學到的原則一部分是案例頁的排法，例如分欄資訊、成果數字。

## 3. 截圖分析（付費呼叫 2）

AI 只能回答固定選項，外加一句設計手法；不轉寫文字、商標或人物。

用量：輸入 1,516、輸出 711（推理 396）tokens，約 US$0.0005。

分析時 4 張圖依序編號，n1 = case-1、n2 = case-3、n3 = case-4、n4 = case-5。

| n | 網站 | 相關度 | 首屏構圖 | 第一眼 | 字體 | 字級 | 留白 | 配色 | 明暗 | 圖片 | AI 看到的手法 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | existdigital（Black and Bloom） | 2/3 | 雜誌窄欄 | 標題 | 黑體 | 大 | 緊湊 | 雙色 | 深 | 無主圖 | 深色案例頁以分欄資訊呈現成果 |
| 2 | olivianelson（Prufrock） | 3/3 | 左文右圖 | 照片 | 襯線 | 克制 | 適中 | 單色 | 淺 | 橫幅 | 以咖啡情境照搭配簡潔介紹 |
| 3 | joonwoopark（Provecho） | 2/3 | 雜誌窄欄 | 標題 | 襯線 | 克制 | 適中 | 雙色 | 淺 | 橫幅 | 以編輯式敘事串連案例與成果 |
| 4 | kitsuneweb（KOMOREBI） | 3/3 | 滿版首屏 | 照片 | 黑體 | 超大 | 適中 | 雙色 | 深 | 寬幅 | 大幅咖啡場景照營造沉靜氛圍 |

4 張都看不到互動提示。

我對照截圖檢查過：深淺、字體、主圖位置都和畫面相符。KOMOREBI 有等寬字標籤，AI 歸為黑體，算是簡化。

## 4. 靈感板與交給生成的原則

靈感板依相關度排序：Prufrock、KOMOREBI、Black and Bloom、Provecho。這次沒有按喜歡或排除。

各面向依相關度加權投票，得到：

- 構圖：雜誌窄欄
- 第一眼：照片
- 字體：襯線，字級克制
- 留白：適中
- 配色：雙色、淺色
- 圖片：橫幅

另外帶上 4 句手法，以及 4 個網站名稱。

## 5. 哪些原則影響了三個候選（付費呼叫 3）

| 候選 | AI 選的方向 | 跟著靈感板的部分 | 沒跟的部分 |
|---|---|---|---|
| 林間咖啡 | 襯線雜誌標題、照片留邊框、細線分隔，主圖在右 | 襯線、照片先抓眼、淺色、適中留白、橫幅照片（最接近 Prufrock 的左文右圖） | — |
| 靜讀專欄 | 窄欄接寬圖、大量留白、錯位圖說、單色 | 雜誌窄欄構圖、編輯式敘事（接近 Provecho） | 用黑體不用襯線；單色不是雙色 |
| 手沖海報 | 超大黑體、照片滿版、超大編號、藍色色塊 | 只有「照片先抓眼」和大幅照片（接近 KOMOREBI 的大字） | 沒用襯線、窄欄與淺色；AI 看畫面時也打了「忠於參考 2/5」 |

生成規則要求至少一個方向緊跟靈感板，另外兩個可以不同。三個方向因此刻意分散，不是三個都照抄參考。
