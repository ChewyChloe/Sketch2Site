// Where pictures for the site can come from (素材來源). Kept apart from inspiration: reference
// screenshots are never site pictures. Only the local provider works today; the others are listed
// with what they would need, and are never shown as if they returned results.

export type AssetProvider = {
  id: "local" | "licensed-search" | "ai-image";
  name: string;
  ready: boolean;
  /** What it does for the author. */
  purpose: string;
  /** Service, cost, permissions and the alternative, for the owner's approval (none is set up). */
  service?: string;
  cost?: string;
  permissions?: string;
  alternative?: string;
  /** What has to be kept with each picture it gives. */
  keeps: string;
};

export const assetProviders: AssetProvider[] = [
  {
    id: "local", name: "你的照片與內建圖庫", ready: true,
    purpose: "上傳自己拍的照片，或從內建圖庫挑一張示意圖",
    keeps: "照片只存在這台電腦的瀏覽器裡；匯出時一起打包",
  },
  {
    id: "licensed-search", name: "授權圖庫搜尋", ready: false,
    purpose: "依圖片需求搜尋可商用的免費圖庫照片",
    service: "Unsplash API 或 Pexels API（評估中，尚未申請）",
    cost: "兩者皆免費，有每小時呼叫上限（Unsplash 正式版需申請審核）",
    permissions: "需要一組 API Key，由伺服器保管；顯示時必須標出攝影師與來源",
    alternative: "自己到 Unsplash 或 Pexels 下載後上傳，並在說明裡寫上攝影師",
    keeps: "來源網址、攝影師、授權條款",
  },
  {
    id: "ai-image", name: "AI 生成圖片", ready: false,
    purpose: "只用在裝飾、質感、插畫或示意，不能冒充真的商品、店面或人",
    service: "OpenAI 圖片生成（尚未核准，不會自動呼叫）",
    cost: "每張約 US$0.01–0.2，依尺寸與品質（需以官方價目再確認）；需另外核准預算",
    permissions: "使用現有伺服器的 API Key 與 D1 額度控制，每張都要你按確認",
    alternative: "用內建的示意圖或純色、紋理背景",
    keeps: "標示「AI 生成」、產生時的需求說明",
  },
];

/** The built-in sample pictures with what they show, so a picture brief can be matched to them. */
export const builtInLibrary: { src: string; label: string; tags: string[] }[] = [
  { src: "/assets/samples/cafe.jpg", label: "咖啡店吧台", tags: ["咖啡", "店", "吧台", "空間", "cafe", "coffee", "space"] },
  { src: "/assets/samples/coffee-pourover.jpg", label: "手沖咖啡", tags: ["咖啡", "手沖", "飲品", "coffee", "drink"] },
  { src: "/assets/samples/coffee-flatwhite.jpg", label: "拿鐵", tags: ["咖啡", "拿鐵", "飲品", "coffee", "drink"] },
  { src: "/assets/samples/coffee-tonic.jpg", label: "咖啡通寧", tags: ["咖啡", "飲品", "夏天", "coffee", "drink"] },
  { src: "/assets/samples/coffee-coldbrew.jpg", label: "冷萃咖啡", tags: ["咖啡", "冷萃", "飲品", "coffee", "drink"] },
  { src: "/assets/samples/camera.jpg", label: "相機", tags: ["相機", "攝影", "拍照", "camera", "photo"] },
  { src: "/assets/samples/club-camera.jpg", label: "社團拍攝", tags: ["社團", "攝影", "相機", "活動", "club", "camera"] },
  { src: "/assets/samples/club-shadow.jpg", label: "光影練習", tags: ["社團", "攝影", "光影", "作品", "club", "photo"] },
  { src: "/assets/samples/club-exhibit.jpg", label: "成果展", tags: ["社團", "展覽", "作品", "活動", "club", "exhibit"] },
  { src: "/assets/samples/course-slide.jpg", label: "課程簡報", tags: ["課程", "簡報", "學習", "教學", "course"] },
  { src: "/assets/samples/course-dashboard.jpg", label: "資料儀表板", tags: ["課程", "資料", "數據", "專題", "dashboard", "data"] },
  { src: "/assets/samples/course-data.jpg", label: "資料分析", tags: ["資料", "分析", "研究", "data"] },
  { src: "/assets/samples/course-result.jpg", label: "專題成果", tags: ["專題", "成果", "作品", "研究", "course"] },
];

/** Built-in pictures that fit a brief's words, best first (none when nothing fits). */
export function recommendBuiltIn(words: string) {
  const text = words.toLowerCase();
  return builtInLibrary
    .map((p) => ({ ...p, score: p.tags.filter((t) => text.includes(t.toLowerCase())).length }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score);
}
