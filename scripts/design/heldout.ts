// Held-out drafts (stage 0, 2026-12-01): three projects unlike the A/B/C acceptance sites, made
// with the same block builder as the home templates. They are not looked at while the renderer is
// being changed; they are measured only at stage acceptance, so no CSS is tuned to them.
// Run: npx tsx scripts/design/heldout.ts  → tests/fixtures/heldout/<id>.sketch2site.json
import { writeFileSync } from "node:fs";
import { blank, CanvasSchema, type CanvasSpec } from "../../src/spec";
import { createBlock, type BlockTemplateId } from "../../src/blockTemplates";

type Case = { id: string; name: string; blocks: BlockTemplateId[]; copy: string[][]; images?: string[] };
const cases: Case[] = [
  {
    id: "law-firm", name: "林與陳法律事務所",
    blocks: ["hero", "features", "stats", "faq", "contact", "footer"],
    copy: [
      ["遺產、租賃與勞資糾紛，先聽懂你的處境", "第一次諮詢四十分鐘，費用事先說清楚。", "預約諮詢", "事務所會議室"],
      ["我們處理的案件", "遺產與繼承\n分割協議、遺囑效力、繼承人爭議。", "租賃糾紛\n押金、修繕責任與提前解約。", "勞資爭議\n資遣費、加班費與職災補償。"],
      ["二十年的數字", "1,200+\n處理過的案件", "92%\n調解或和解成立", "40 分鐘\n首次諮詢"],
      ["常見問題", "第一次諮詢要準備什麼？\n相關契約、書信往來與時間順序。", "費用怎麼算？\n依案件階段報價，簽約前書面確認。", "可以視訊諮詢嗎？\n可以，平日晚上也能預約。"],
      ["預約諮詢", "填寫姓名與聯絡方式，我們會在一個工作天內回覆。"],
      ["林與陳法律事務所", "台北市中正區重慶南路一段 88 號 6 樓", "案件類型\n常見問題\n預約諮詢", "週一至週五 09:00–18:00", "© 2026 林與陳法律事務所"],
    ],
  },
  {
    id: "kids-art", name: "小手手兒童美術教室",
    blocks: ["hero", "gallery", "pricing", "faq", "cta"],
    copy: [
      ["弄髒手也沒關係，今天來畫一隻大怪獸！", "四到十歲，每班八個孩子，兩位老師陪著畫。", "預約體驗課", "孩子們畫畫的樣子"],
      ["孩子們的作品", "紙盤面具", "手指畫森林", "黏土小怪獸"],
      ["課程與費用", "體驗課\nNT$ 300 / 次\n材料全包。", "月課程\nNT$ 2,400 / 月\n每週一次，九十分鐘。", "寒暑假營隊\nNT$ 6,800 / 週\n含午餐與點心。"],
      ["家長常見問題", "孩子完全沒學過可以嗎？\n可以，我們從玩顏料開始。", "衣服會弄髒嗎？\n會提供圍裙，但請穿舊衣服。", "可以旁聽嗎？\n第一堂課歡迎家長陪同。"],
      ["週六早上，來畫畫吧", "體驗課名額每週十個，先預約先保留。", "我要預約"],
    ],
  },
  {
    id: "indie-games", name: "夜行貓遊戲工作室",
    blocks: ["hero", "collage", "features", "logos", "cta", "footer"],
    copy: [
      ["《霧港》：一座只在夜裡出現的城市", "三人工作室的第一款解謎冒險，2027 春季上市。", "加入願望清單", "遊戲主視覺"],
      ["遊戲畫面", "霧中碼頭", "鐘樓謎題", "地下市場", "最後的燈塔"],
      ["遊戲特色", "會改變的地圖\n每晚城市的街道都不一樣。", "沒有對話框的故事\n從物件與聲音拼出真相。", "手繪的光影\n每一格畫面都是手繪。"],
      ["曾參與的展會", "台北電玩展", "BitSummit", "Indie Arena", "G-EIGHT"],
      ["想第一個玩到？", "訂閱開發日誌，每月一封，不會塞爆信箱。", "訂閱開發日誌"],
      ["夜行貓遊戲工作室", "台中市西區 · 三個人和一隻貓", "霧港\n開發日誌\n聯絡我們", "press@example.com", "© 2026 夜行貓遊戲工作室"],
    ],
  },
];

for (const c of cases) {
  const base = blank();
  let spec: CanvasSpec = { ...base, metadata: { ...base.metadata, name: c.name, layoutMode: "reflow" } };
  c.blocks.forEach((id, i) => {
    const block = createBlock(spec, id);
    if (!block) return;
    const lines = c.copy[i] ?? [];
    // A contact form needs a real submission address before a site is built (the app refuses one
    // without it); a placeholder service URL stands in for the owner's.
    const nodes = block.nodes.map((n, j) => ({ ...n, ...(lines[j] ? { content: lines[j] } : {}), ...(n.type === "form" ? { href: "https://formspree.io/f/heldout" } : {}) }));
    spec = { ...spec, metadata: { ...spec.metadata, height: block.height }, nodes: [...spec.nodes, ...nodes] };
  });
  const draft = CanvasSchema.parse(spec);
  const file = { format: "sketch2site-project", version: 1, savedAt: new Date().toISOString(), draft, page: null, versions: [], pictures: [] };
  writeFileSync(`tests/fixtures/heldout/${c.id}.sketch2site.json`, JSON.stringify(file));
  console.log(c.id, draft.nodes.length, "elements");
}
