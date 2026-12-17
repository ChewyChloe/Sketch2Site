# Sketch2Site

先在畫布上畫出網站草稿，再請 AI 做成網站。

正式網站：https://sketch2site.pages.dev

<!-- readme-screenshots:start -->
## 畫面預覽

實際工作台畫面；草稿使用內建咖啡店範本。

**首頁**

<a href="docs/screenshots/sketch-home.png"><img src="docs/screenshots/sketch-home.png" alt="首頁" width="900"></a>

**草稿工作台**

<a href="docs/screenshots/sketch-workspace.png"><img src="docs/screenshots/sketch-workspace.png" alt="草稿工作台" width="900"></a>

<!-- readme-screenshots:end -->

## 可以做什麼

- 在畫布上拖曳標題、照片、表單排出版面，用一句填空說明給誰看、想要的感覺。
- 從風格清單選一種調性，AI 照這個感覺設計整個網站。
- 一張草稿產生三種方向：整頁 3D 空間、互動式平面網站、平面動畫網站。
- 100 種動畫素材可篩選、試看後套用。
- 生成後可直接改字、調間距、拖曳元件，或在元件上寫註解交給 AI 局部修改。
- 上線前檢查、版本紀錄、手機版預覽，最後匯出完整的 React 專案。

## Microsoft × NCU AI Innovation 交件資料

| 檔案 | 內容 |
| --- | --- |
| [提案簡報（靜態版 .pptx）](docs/demo-day/v2/Sketch2Site-DemoDay-v2-靜態版.pptx)／[.pdf](docs/demo-day/v2/Sketch2Site-DemoDay-v2-靜態版.pdf) | 無轉場 |
| [提案簡報（.pptx）](docs/demo-day/v2/Sketch2Site-DemoDay-v2.pptx) | 含轉場與嵌入短片 |
| [逐字稿](docs/demo-day/v2/逐字稿-v2.md) | 3 分鐘發表講稿 |
| [操作影片](docs/demo-day/Sketch2Site-demo-v3.mp4) | 含配樂 |

全隊｜呂沛珍｜資訊管理學系三年級

## 在自己的電腦執行

需要 Node.js 24。

```sh
npm ci
npm run dev
```

沒有設定 AI 金鑰時不會呼叫 AI，畫布、預覽與匯出照常可用。

## 參考與致謝

- 動畫：部分設計概念參考 [Hannah’s Motion Library](https://kittenjam-motion-library.vercel.app/) 整理的網頁動態效果，動畫功能為獨立實作。盤點紀錄見 [docs/motion-reference](docs/motion-reference)。
- 風格清單：風格名稱參考 Tenten「[60 種視覺風格關鍵字指南](https://tenten.co/learning/60-ai-visual-stylebook/)」，未使用其內文與圖片。
- 找靈感的來源網站：MUUUUU、Awwwards、Locomotive、S5-Style、I/O 3000、Responsive Web Design JP、SiteInspire、Land-book 等，只學習設計手法，不複製內容。
- 使用的開源套件與授權見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 架構、設計與安全說明：[ARCHITECTURE.md](ARCHITECTURE.md)、[DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)、[SECURITY.md](SECURITY.md)。
