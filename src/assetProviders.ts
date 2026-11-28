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
    id: "local", name: "你的照片", ready: true,
    purpose: "上傳自己拍的照片",
    keeps: "照片只存在這台電腦的瀏覽器裡；匯出時一起打包",
  },
  {
    id: "licensed-search", name: "Openverse 授權圖庫", ready: true,
    purpose: "依圖片需求搜尋 CC0 與公有領域圖片，可商用、可修改",
    service: "Openverse API（匿名使用，不需金鑰）",
    cost: "免費；匿名查詢有次數限制，超過時會暫停",
    permissions: "由伺服器代查，只從已知圖片主機下載",
    alternative: "上傳自己的照片",
    keeps: "作者、原始網址、授權（匯出時寫進 CREDITS.md）",
  },
  { id: "licensed-search", name: "Pexels", ready: false, purpose: "免費圖庫（目前暫停核發 API Key）", service: "Pexels API", cost: "免費", permissions: "需要 API Key", alternative: "Openverse", keeps: "攝影師、來源" },
  { id: "licensed-search", name: "Pixabay", ready: false, purpose: "免費圖庫", service: "Pixabay API", cost: "免費", permissions: "需要 API Key", alternative: "Openverse", keeps: "作者、來源" },
  { id: "licensed-search", name: "Unsplash", ready: false, purpose: "免費圖庫", service: "Unsplash API", cost: "免費，正式版需審核", permissions: "需要 API Key", alternative: "Openverse", keeps: "攝影師、來源" },
  {
    id: "ai-image", name: "AI 生成圖片", ready: false,
    purpose: "只用在裝飾、質感、插畫或示意，不能冒充真的商品、店面或人",
    service: "OpenAI 圖片生成（尚未核准，不會自動呼叫）",
    cost: "每張約 US$0.01–0.2，依尺寸與品質（需以官方價目再確認）；需另外核准預算",
    permissions: "使用現有伺服器的 API Key 與 D1 額度控制，每張都要你按確認",
    alternative: "Openverse 或自己的照片",
    keeps: "標示「AI 生成」、產生時的需求說明",
  },
];

