# 高品質設計參考：第一批候選（2026-11-28，待你確認審美）

本輪沒有付費 AI 呼叫。案例由開發者從你指定的來源人工篩選，用本機瀏覽器擷取完整頁面（桌面 1440、手機 390）。

下面的「設計手法」是**開發者的初步觀察**，不是產品裡的 AI 分析。正式分析要在你確認這批參考之後，用付費 AI 呼叫產生。

截圖是第三方網站的畫面，只用來審閱和分析，不提交到專案、不放進生成的網站。截圖已另外傳給你，位置在 `outputs/design-research/<slug>/`：

- `full-d.jpg`、`full-m.jpg`：完整頁面
- `sheet.jpg`：桌面與手機並排

## 來源與存取規則

| 來源 | 用途 | 存取 | 依據 |
|---|---|---|---|
| MUUUUU | 藝術方向、構圖、字體、圖片 | 可擷取 | robots.txt 只擋後台；條目**直接連到實際作品網址** |
| Hend Design 文章 | 找參考網站的方法 | 可擷取 | 文章推薦 Awwwards、S5-Style、I/O 3000、Responsive JP、One Page Love，這些也成為來源 |
| I/O 3000、S5-Style、Responsive JP | 構圖、手機版 | 可擷取 | robots.txt 允許 |
| Locomotive | 工作室自身網站 | 可擷取 | robots.txt 只擋 /admin、/glyphs |
| SiteInspire、Land-book | 構圖 | 可擷取，但一般請求被擋（429／403） | robots.txt 明確允許 Claude-User |
| Godly、CodePen、Codrops | 互動、藝術方向 | **只用你貼上的連結** | robots.txt 明確擋 ClaudeBot、anthropic-ai、Claude-Web |
| Pinterest、Behance、Dribbble | 平面與圖片 | **只用你貼上的連結** | 服務條款禁止自動擷取 |
| Awwwards | 藝術方向、互動 | 本環境連不上 | 先用你貼上的連結 |

擷取方式參考 stitched-full-page-capture：

1. 先讀 robots.txt。
2. 捲過整頁一次，讓延遲載入的圖片和捲動動畫出現。
3. 逐段截圖，從第二段起隱藏固定的導覽列。
4. 依捲動位置拼接。

字型與圖片 CDN 也加入網路允許清單，讓截圖看到真正的字體和照片。

## 篩選結果

17 個候選：入選 13、待你判斷 2、排除 2。

| 結果 | 案例 | 理由 |
|---|---|---|
| 排除 | peace put（peaceput.com） | robots.txt 明確擋 Anthropic 代理，已刪除截圖 |
| 排除 | KIRINK（media.kirinholdings.com） | 首屏被 Cookie 同意視窗蓋住；版面是制式企業媒體格狀，缺乏藝術方向 |
| 待判斷 | 黑鳥社（blkswn.tokyo） | 幾乎整頁是文字年表，是字體與索引的極簡設計，但視覺證據少 |
| 待判斷 | OSPLY（osply.co） | 網站自己接管捲動，只擷取到首屏；證據不完整 |

## 入選案例

### 1. Brew｜咖啡／茶品牌　https://brew.place/

- 來源：MUUUUU 食品類（`https://muuuuu.org/category/industry/food`），實際作品網站
- 我觀察到的手法：
  - 首屏是暗色山景滿版，文字極少：直書三行「あの時、その時、今の味。」放在畫面中下方
  - 後段改用白底，左圖右文小區塊，大量留白，節奏從沉靜轉向清楚的資訊
  - 手機版保留直書與暗色首屏，不只是桌面縮小
- 適用：品牌故事強、想營造安靜與時間感的咖啡、茶、酒品牌
- 不適用：需要立刻看到價格與菜單的店
- 對應參數：`photo: natural`、`mobile: image-first`、`space: generous`、`scale: quiet`
- 缺少的能力：**直書標題**（目前渲染器不支援標題直排）

### 2. 那須 扇屋｜和菓子　https://www.nasu-ougiya.com/

- 來源：MUUUUU 日本風格標籤，實際作品網站
- 我觀察到的手法：
  - 商品極近距離特寫，照片當成材質與紋理使用
  - 商品名以直書小字放在照片旁
  - 每個商品一張滿版，形成很規律的節奏
- 適用：商品本身有質感（甜點、手作、咖啡豆）且照片品質高
- 不適用：照片普通或數量很少
- 對應參數：`crop: square／portrait`、`photo: natural`、`rhythm: quiet`
- 缺少的能力：直書標籤
- 擷取注意：頁首在第二段重複出現，是擷取造成的，不是網站本身

### 3. 味覺編集｜食品編輯　https://mikakuhenshu.com/

- 來源：MUUUUU 直書標籤，實際作品網站
- 我觀察到的手法：
  - 紅色細襯線大字壓在滿版照片上，像雜誌封面
  - 括號與小字標註組成編輯式的商品索引
  - 字級跳躍很大，形成層級
- 適用：想要雜誌感、編輯感的品牌
- 不適用：照片中心很雜亂，大字壓上去會看不清
- 對應參數：`scale: editorial`、`typeSystem: editorial-serif`、`mobile: overlay`
- 缺少的能力：大字壓圖時的混色和描邊

### 4. neie｜建築　https://neie.jp/

- 來源：MUUUUU 建築類，實際作品網站
- 我觀察到的手法：
  - 室內照片滿版，光線和材質是主角
  - 內文直書分欄，配大量灰白留白
  - 跨產業可借用：用空間照片表現安靜
- 適用：有店內空間照片的咖啡館、民宿
- 不適用：沒有空間照片
- 對應參數：`photo: natural`、`space: generous`、`mobile: image-first`
- 缺少的能力：直書內文

### 5. Re Loop｜建築再生　https://re-loop.jp/

- 來源：MUUUUU 建築類，實際作品網站
- 我觀察到的手法：
  - 左側細窄的直書選單，主圖放在右側並留邊框
  - 主圖偏離中央，左邊大面積留白
  - 窄文字欄配寬照片
- 適用：想要留白和不對稱構圖的品牌
- 不適用：首屏需要大量資訊
- 對應參數：`hero: split-left`（或 `focus`）、`imagery: framed`、`space: generous`
- 缺少的能力：直書側邊導覽

### 6. Lenval Properties｜精品地產　https://lenvalproperties.com/

- 來源：MUUUUU 雜誌標籤，實際作品網站
- 我觀察到的手法：
  - 暗色精品調：細襯線大字、柔光照片滿版
  - 內文區用左右不等寬的兩欄
- 跨產業：精品品牌的藝術方向，用在高價位的單品咖啡
- 適用：高價位、想要精品感
- 不適用：親民、學生客群
- 對應參數：`typeSystem: editorial-serif`、`scale: editorial`、深色主題
- 擷取注意：手機版有 Cookie 橫幅

### 7. PICNIC MOTEL House Project｜生活風格建案　https://picnic-motel-house.dolive.media/

- 來源：MUUUUU 材質標籤，實際作品網站
- 我觀察到的手法：
  - 拱形裁切的照片放在大面積綠色色面上
  - 復古展示字體
  - 色面和照片形成清楚的品牌識別
- 適用：想要復古、溫暖、有手感的品牌
- 不適用：極簡或科技感
- 對應參數：色面背景（`rhythm: band`）、`ornament: none`
- 缺少的能力：**拱形相框**（目前相框沒有拱形）
- 擷取注意：手機版固定頁首重複

### 8. 心拍 Shinpaku｜品牌　https://shinpaku.co/

- 來源：MUUUUU 直書標籤，實際作品網站
- 我觀察到的手法：
  - 空拍稻田滿版，四個漢字大間距橫排在畫面上
  - 文字極少，以照片敘事
- 適用：產地、農業、自家烘豆這類有產地故事的品牌
- 不適用：沒有強力照片
- 對應參數：`mobile: overlay`、`photo: natural`、`scale: poster`（大字距）
- 缺少的能力：超大字距的展示字排法

### 9. 岡山芸術交流 2025｜藝術活動　https://www.okayamaartsummit.jp/2025/

- 來源：MUUUUU 藝術類，實際作品網站
- 我觀察到的手法：
  - 不對稱格線：左圖、右側大字標題，加直書日文
  - 單一藍色強調色
  - 作品縮圖以等寬條狀並排，加直書標題
- 跨產業：文化活動的圖形識別，可用於社團和活動網站
- 適用：活動、展覽、社團
- 不適用：一般店家
- 對應參數：`hero: split-left`、`accent: one-accent`、`gallery: strip`
- 缺少的能力：直書標題

### 10. ium｜藝術／設計　https://ium.jp/

- 來源：MUUUUU 藝術類，實際作品網站
- 我觀察到的手法：
  - 首屏就是作品索引：小字清單加編號，以極度克制的排版表現品牌
- 適用：作品數量多的作品集
- 不適用：內容少的店家
- 對應參數：`ornament: index`、`scale: quiet`、`gallery: grid`
- 缺少的能力：「索引清單」區塊樣式

### 11. AFURI BREWING｜精釀啤酒　https://afuribrewing.com/

- 來源：MUUUUU 食品類，實際作品網站
- 我觀察到的手法：
  - 產品照放在藍天與山景前
  - 產品卡片清楚，跨區有大幅自然照片調節節奏
- 適用：有實體商品、想同時講品牌與賣商品
- 不適用：沒有產品照
- 對應參數：`hero: focus`、`photo: natural`、`rhythm: alternate`
- 擷取注意：手機版中段有一段空白，是捲動動畫在擷取時沒有觸發

### 12. パレード伏見洋菓子店｜洋菓子　https://parade.kyoto/

- 來源：MUUUUU 餐飲類，實際作品網站
- 我觀察到的手法：
  - 品牌紅色加奶油色的雙色系統
  - 斜體襯線字壓在甜點特寫上
  - 商品卡片統一在奶油色底
- 適用：有強烈品牌色的甜點、咖啡店
- 不適用：想要極簡
- 對應參數：`typeSystem: editorial-serif`、`rhythm: band`、`photo: natural`

### 13. Locomotive｜設計工作室　https://locomotive.ca/en

- 來源：你指定的來源，工作室自身網站
- 我觀察到的手法：
  - 紅色單色處理的人像滿版，配細襯線大字
  - 作品清單用大字索引
- 對照：這裡的單色濾鏡用在藝術化的人像上，效果好；用在咖啡、甜點照片就會壓掉食欲感（手沖海報就是這種情況）
- 適用：作品集、工作室
- 不適用：餐飲商品照
- 對應參數：`photo: duotone`（只限人像或抽象圖）、`ornament: index`

## 從這批案例整理出的原則

1. **照片何時保留原色**
   - 食物、商品、空間照片保留原色（Brew、扇屋、neie、AFURI）。
   - 單色或雙色調只用在人像或抽象畫面（Locomotive）。
   - 已加入 Visual Critic 的判斷規則。
2. **主視覺偏離中央**
   - 主圖放右側並留大面積白（Re Loop），或滿版照片配極少文字（Brew、心拍）。
   - 標題字少，用位置和留白平衡畫面。
3. **文字欄窄於圖片**
   - 內文窄欄（約 20–28 字）配寬照片（Re Loop、neie、岡山）。
4. **節奏靠大小與密度變化**
   - 暗色滿版、白底小區塊、商品特寫交替（Brew、扇屋、AFURI）。
   - 不靠每一區都換底色。
5. **手機版重新安排主次**
   - 保留首屏照片和直書（Brew、neie）。
   - 商品特寫改成整寬（扇屋）。
6. **品牌辨識**
   - 一個主色加一種字體個性（パレード紅色斜體襯線、岡山藍色、PICNIC MOTEL 綠色與復古字）。

## 渲染器目前缺少的能力

這批案例中常見、但目前無法表達的手法：

- **直書標題與內文**：Brew、扇屋、neie、心拍、岡山、Re Loop 都用到。對日系設計影響最大。
- **拱形相框**：PICNIC MOTEL。
- **超大字距的展示字排法**：心拍。
- **索引清單區塊**：ium、Locomotive。

這些都還沒有實作，要你確認後再排入：每一項都要經過 Schema、Renderer、React 匯出與測試。

## 下一步（要你確認）

1. 這批參考是否符合你的審美。哪些喜歡、哪些排除、哪些只參考特定面向。
2. 確認後，用付費 AI 對入選案例做正式分析（每次最多 5 張截圖，約 US$0.003–0.01），再把原則寫進生成流程。
