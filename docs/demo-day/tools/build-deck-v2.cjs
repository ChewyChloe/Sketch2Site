// Layout rules (owner, 2026-12-01: "the layout looks very AI, the type too"): no cards, boxes or
// box-and-arrow diagrams; words sit on the page and hierarchy comes from size and space; screenshots
// are large but stay inside the 0.7" margins (owner: "the pictures all touch the edge"); a hand-drawn green ring marks the point, as the product does.
// Titles in Noto Serif TC, text in Noto Sans TC (both open licence; install them, or embed on save).
// Sketch2Site Demo Day deck v2 (3-minute pitch, also read on its own in the written review).
// Craft borrowed from the reference in docs/DECK_REFERENCE.md: a deliberately flat opening slide,
// one idea per slide, beats as separate slides, notes written as lines plus stage directions,
// and an ending that returns to the opening. Pictures and clips come from the real product
// (docs/demo-day/v2/deck/, cut from the v3 demo video). Run:
//   NODE_PATH=<dir with pptxgenjs>/node_modules node docs/demo-day/tools/build-deck-v2.cjs
// then  python3 docs/demo-day/tools/deck-transitions.py <out.pptx>  to add the transitions.
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const { applyTheme } = require("/root/.claude/skills/synced/36746548-5168-4249-b392-4aa251c447a5_6ccabd34-ca77-47ae-a4ba-92f029bd1b15/pptx/scripts/apply_theme.js");
const IMG = __dirname + "/../v2/deck/";
// STATIC=1 builds the version for PDF: stills instead of the clips, and no transitions are added afterwards.
const STATIC = process.env.STATIC === "1";
const OUT = __dirname + (STATIC ? "/../v2/Sketch2Site-DemoDay-v2-靜態版.pptx" : "/../v2/Sketch2Site-DemoDay-v2.pptx");

const THEME = {
  name: "Sketch2Site",
  headFontFace: "Noto Serif TC",
  bodyFontFace: "Noto Sans TC",
  colors: { dk1: "0D0E11", lt1: "FFFFFF", dk2: "2B302C", lt2: "F7F6F2", accent1: "12C257", accent2: "0F8A3E", accent3: "5A625C", accent4: "D9DDD6", accent5: "E9F9EF", accent6: "C2352B", hlink: "0F8A3E", folHlink: "5A625C" },
};
const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.title = "Sketch2Site｜先畫草稿，再做成網站";
pres.author = "全隊 呂沛珍";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;

const SERIF = "Noto Serif TC";
const titleBox = (color) => ({ placeholder: { options: { name: "title", type: "title", x: 0.7, y: 0.5, w: 11.9, h: 1.0, fontSize: 34, bold: true, fontFace: SERIF, color, valign: "middle", align: "left", margin: 0 }, text: "" } });
const pageNo = (color) => ({ x: 11.9, y: 6.85, w: 0.75, h: 0.35, fontSize: 13, bold: true, align: "right", color });
pres.defineSlideMaster({ title: "DARK", background: { color: "0D0E11" }, objects: [] });
pres.defineSlideMaster({ title: "DARK_TITLE", background: { color: "0D0E11" }, objects: [titleBox(C.background1)] });
pres.defineSlideMaster({ title: "LIGHT", background: { color: "F7F6F2" }, margin: [0.5, 0.7, 0.5, 0.7], objects: [titleBox(C.text1)] });
pres.defineSlideMaster({ title: "PLAIN", background: { color: "FFFFFF" }, objects: [] });

const T = (s, text, o) => s.addText(text, { isTextBox: true, margin: 0, fontFace: "Noto Sans TC", ...o });
const pic = (s, file, x, y, w, h, name, extra) => s.addImage({ path: IMG + file, x, y, w, h, objectName: name, altText: name, ...extra });
const mark = (s, kind, x, y, w, h, name, extra) => s.addImage({ path: IMG + "mark-" + kind + ".png", x, y, w, h, objectName: name, altText: "手繪標記", ...extra });
const b64 = (file) => "image/jpeg;base64," + fs.readFileSync(IMG + file).toString("base64");
const clip = (s, file, cover, x, y, w, h, name) => STATIC ? pic(s, cover, x, y, w, h, name) : s.addMedia({ type: "video", path: IMG + file, cover: b64(cover), x, y, w, h, objectName: name });
const label = (s, text, x, y, w, color) => T(s, text, { x, y, w, h: 0.35, fontSize: 13, color: color ?? C.accent3 });

const NOTES = [
  "【0:00–0:11】\n各位評審好，我是資管三的呂沛珍。我的作品叫 Sketch2Site：先在畫布上畫出網站草稿，再請 AI 把它做成網站。\n（講完直接按下一頁。）",
  "【0:11–0:32】\n我自己用 AI 做網站時，最花時間的有兩件事。第一，版面和動畫很難用文字描述清楚，要來回修改很多次。第二，只想調整一個標題，整個頁面卻跟著重做。Sketch2Site 要處理的就是這兩件事：讓需求能說清楚，以及只改想改的地方。",
  "【0:32–0:49】\n使用者在畫布上拖曳標題、照片和表單，排出想要的版面，再填一句話，說明給誰看、做什麼用、想要的感覺，以及最想被注意的地方。草稿的排列本身就是需求的一部分，不必再用文字形容位置。",
  "【0:49–1:04】\n畫布的操作方式和做簡報接近：拖曳時有參考線自動對齊，文字有工具列可以換字型、字級和顏色，圖層可以調整前後順序或鎖定。品牌設定裡選好配色和字型，整個網站都會套用。",
  "【1:04–1:26】\n動畫的部分，我整理了一百種動畫素材，從文字逐字出現、數字遞增，到滑過時浮起、捲動時進場。可以依照用在哪種元件、什麼時候動、動起來的樣子來篩選，選好之後先套在選取的元件上試看，滿意再套用。使用者不必用文字向 AI 形容動畫，直接挑就好。",
  "【1:26–1:28】\n這是剛才那張草稿。\n（停一下，按下一頁。）",
  "【1:28–1:48】\n同一張草稿會得到三種做法。第一種把整個網站做成 3D 空間，往下捲就像走進書店。第二種是互動式平面網站，訪客選一類書，首屏的照片和文字會跟著換。第三種是平面網站加上進場動畫。三個方向的構圖和標題文案也各自不同。\n（發表時只播第一段影片，約八秒；另外兩段留給提問。）",
  "【1:48–2:09】\n網站生成後，可以直接點文字修改、調整區塊間距，或把元件拖到別的區塊。要交給 AI 改的地方，就在上面寫註解，多處可以一次送出。註解寫得太模糊時，AI 會先反問。修改前後的畫面可以對照，不滿意就撤銷；沒有寫註解的區塊不會變動。",
  "【2:09–2:25】\n上線前檢查會列出缺少的圖片或文字問題，修正後再檢查一次。每次修改都留在版本列表，可以還原。完成後切換手機版確認排版，再匯出完整的 React 專案，由使用者自行部署。",
  "【2:25–2:48】\n接下來有三件事。第一是手機上的編輯，現在可以預覽手機版，觸控拖曳和縮放還要再調整。第二是讓 AI 的輸出更穩定，同一張草稿每次生成的品質還有落差，我要讓三個方向的品質更一致。第三是請社團用真實的活動網站試用，收集回饋後再調整問答和三種方向的設計。",
  "【2:48–3:00】\n回到一開始的兩個問題。需求說不清楚，就用畫的；只想改一個地方，就只改那裡。這是我做 Sketch2Site 的原因。謝謝各位評審。\n（講完停住，不要補充。）",
];
let n = 0;
// Page numbers are written as plain text (cover = page 0, unnumbered), so PowerPoint, PDF export
// and other viewers all show the same number.
let page = 0;
const note = (s) => {
  const dark = /DARK/.test((s._slideLayout && s._slideLayout._name) || "");
  if (page > 0) T(s, String(page), { ...pageNo(dark ? "D9DDD6" : "2B302C"), objectName: "頁碼" });
  page++;
  s.addNotes(NOTES[n++]);
};

// 1. Cover: group information (required by the rules); the picture sits inside the margins
pres.addSection({ title: "開場" });
{
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "開場" });
  pic(s, "w3d.jpg", 5.75, 1.75, 6.88, 3.68, "3D 網站畫面");
  T(s, "MICROSOFT × NCU AI INNOVATION", { x: 0.7, y: 0.8, w: 4.7, h: 0.4, fontSize: 11, color: C.accent1, charSpacing: 2 });
  T(s, "先畫草稿，\n再做成網站", { x: 0.7, y: 1.7, w: 4.7, h: 2.3, fontSize: 46, bold: true, fontFace: SERIF, color: C.background1, valign: "top" });
  T(s, "Sketch2Site", { x: 0.7, y: 4.1, w: 4.7, h: 0.6, fontSize: 24, fontFace: SERIF, color: C.accent1 });
  T(s, "全隊｜呂沛珍\n資訊管理學系三年級", { x: 0.7, y: 5.95, w: 4.7, h: 0.8, fontSize: 15, color: C.accent4, valign: "top" });
  note(s);
}

// 4. The two problems, as words on the page
pres.addSection({ title: "問題與需求" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "問題與需求" });
  s.addText("用 AI 做網站常卡在這兩件事", { placeholder: "title" });
  T(s, "說不清楚", { x: 0.7, y: 1.9, w: 5.4, h: 0.7, fontSize: 30, bold: true, fontFace: SERIF, color: C.text1 });
  T(s, "版面和動畫要用文字形容，來回改了很多次，還是對不上心裡想的樣子", { x: 0.7, y: 2.7, w: 5.2, h: 0.9, fontSize: 16, color: C.text2, valign: "top" });
  T(s, [{ text: "「照片放右邊，大一點」", options: { breakLine: true } }, { text: "「不是，是右上角」", options: { breakLine: true } }, { text: "「標題不要跟著動」" }], { x: 0.7, y: 3.85, w: 5.2, h: 1.5, fontSize: 18, fontFace: SERIF, color: C.accent3, paraSpaceAfter: 6, valign: "top" });
  T(s, "改一處　動全身", { x: 7.1, y: 1.9, w: 5.5, h: 0.7, fontSize: 30, bold: true, fontFace: SERIF, color: C.text1 });
  T(s, "只想換一個標題，AI 卻把整頁重新生成，原本排好的地方也變動", { x: 7.1, y: 2.7, w: 5.2, h: 0.9, fontSize: 16, color: C.text2, valign: "top" });
  T(s, [{ text: "同樣會遇到的人", options: { bold: true, color: C.accent2, breakLine: true } }, { text: "辦活動的社團和系學會、想要自己網站的小店", options: { paraSpaceBefore: 28, color: C.text1, breakLine: true } }, { text: "照片和文字都有，但不會寫程式，也不知道怎麼跟 AI 描述版面", options: { paraSpaceBefore: 28, color: C.text1 } }], { x: 7.1, y: 3.85, w: 5.4, h: 2.4, fontSize: 15, valign: "top" });
  note(s);
}

// 5. Draw the layout, then one fill-in sentence (the product's own form)
pres.addSection({ title: "AI 應用" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "AI 應用" });
  s.addText("版面用畫的，不必用文字形容", { placeholder: "title" });
  pic(s, "draft.jpg", 0.7, 1.75, 7.1, 3.99, "草稿畫布");
  label(s, "畫布上的草稿：圖書館二手書交換活動", 0.7, 5.87, 7);
  label(s, "再填一句話", 8.2, 1.8, 4);
  const g = { bold: true, color: C.accent2 };
  // Broken by hand at the commas, so no line ends with one character left over.
  T(s, [{ text: "這個網站是給" }, { text: "校內學生", options: g }, { text: "看的，", options: { breakLine: true } },
    { text: "用來" }, { text: "辦二手書交換活動、讓人報名", options: g }, { text: "，", options: { breakLine: true } },
    { text: "感覺要" }, { text: "溫暖、像在書店", options: g }, { text: "，", options: { breakLine: true } },
    { text: "最想被注意的是" }, { text: "報名按鈕和活動流程", options: g }],
    { x: 8.2, y: 2.25, w: 4.5, h: 2.6, fontSize: 18, fontFace: SERIF, color: C.text1, valign: "top", lineSpacingMultiple: 1.35 });
  T(s, "綠字由使用者自由填空", { x: 8.2, y: 5.0, w: 4.4, h: 0.4, fontSize: 14, color: C.accent3, valign: "top" });
  note(s);
}

// 5b. The canvas: four real screens
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "AI 應用" });
  s.addText("畫布像做簡報一樣好排", { placeholder: "title" });
  [["cv-guides.jpg", "參考線\n自動對齊"], ["cv-toolbar.jpg", "文字\n工具列"], ["cv-lock.jpg", "圖層\n與鎖定"], ["cv-brand.jpg", "品牌配色\n整站套用"]].forEach(([f, cap], i) => {
    const x = 0.7 + (i % 2) * 6.05, y = 1.7 + Math.floor(i / 2) * 2.7;
    pic(s, f, x, y, 3.9, 2.19, cap);
    T(s, cap, { x: x + 4.15, y: y + 0.05, w: 1.75, h: 1.2, fontSize: 18, bold: true, fontFace: SERIF, color: C.text1, valign: "top", lineSpacingMultiple: 1.2 });
  });
  note(s);
}

// 5c. One hundred animations to pick from
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "AI 應用" });
  s.addText("動畫用挑的，不必用文字形容", { placeholder: "title" });
  T(s, "100", { x: 0.7, y: 1.6, w: 4.2, h: 1.5, fontSize: 96, bold: true, fontFace: SERIF, color: C.accent2, valign: "bottom" });
  T(s, "種動畫素材", { x: 0.7, y: 3.15, w: 4.2, h: 0.5, fontSize: 22, bold: true, fontFace: SERIF, color: C.text1 });
  label(s, "可以依這五種條件篩選", 0.7, 3.95, 4.2);
  T(s, [{ text: "用在哪種元件", options: { breakLine: true } }, { text: "什麼時候動", options: { breakLine: true } }, { text: "動起來的樣子", options: { breakLine: true } }, { text: "想達成的效果", options: { breakLine: true } }, { text: "動態程度" }],
    { x: 0.7, y: 4.35, w: 4.2, h: 1.9, fontSize: 16, color: C.text1, paraSpaceAfter: 4, valign: "top" });
  T(s, "選好先套在元件上試看，滿意再套用", { x: 0.7, y: 6.3, w: 4.6, h: 0.4, fontSize: 14, color: C.accent3 });
  // Twelve real previews from all five families, as a 4 × 3 grid (owner: "at least nine").
  [["curved-path-text", "曲線文字"], ["count-up", "數字遞增"], ["hand-drawn-highlight", "手繪螢光標記"], ["gradient-text-flow", "流光漸層字"],
   ["liquid-button-fill", "液態填充按鈕"], ["orbiting-icon", "環繞圖示"], ["card-deck-fan", "卡片扇形展開"], ["circular-mask-expansion", "圓形遮罩擴展"],
   ["perspective-tilt", "透視傾斜"], ["chart-build", "圖表長出來"], ["numeric-gauge-sweep", "數值儀表掃描"], ["particle-constellation", "粒子星座連線"]].forEach(([id, name], i) => {
    const x = 5.6 + (i % 4) * 1.78, y = 1.6 + Math.floor(i / 4) * 1.72;
    pic(s, "anim-" + id + ".jpg", x, y, 1.62, 1.32, name);
    T(s, name, { x, y: y + 1.36, w: 1.62, h: 0.28, fontSize: 11, color: C.text2 });
  });
  note(s);
}

// 7. Beat (only with clips and transitions): the draft alone
pres.addSection({ title: "解決方案" });
if (!STATIC) {
  const s = pres.addSlide({ masterName: "DARK_TITLE", sectionTitle: "解決方案" });
  s.addText("同一張草稿", { placeholder: "title" });
  pic(s, "draft.jpg", 2.4, 1.6, 8.53, 4.8, "!!draft");
  note(s);
} else n++;

// 8. Three kinds of site from it: one large, two beside it
{
  const s = pres.addSlide({ masterName: "DARK_TITLE", sectionTitle: "解決方案" });
  s.addText("同一張草稿，三種做法", { placeholder: "title" });
  [["clip-3d.mp4", "w3d.jpg", "3D 空間"], ["clip-ix.mp4", "wix.jpg", "互動式平面"], ["clip-mo.mp4", "wmo.jpg", "平面動畫"]].forEach(([v, c, a], i) => {
    const x = 0.7 + i * 4.05;
    clip(s, v, c, x, 2.3, 3.85, 2.06, a);
    T(s, a, { x, y: 4.6, w: 3.85, h: 0.6, fontSize: 24, bold: true, fontFace: SERIF, color: C.accent1 });
  });
  note(s);
}

// 10. Edit only what was marked: the real screen, the unclear note ringed
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "解決方案" });
  s.addText("只改寫了註解的地方", { placeholder: "title" });
  pic(s, "edit-main.jpg", 2.28, 1.75, 6.19, 4.6, "編輯畫面");
  pic(s, "ask.jpg", 0.7, 2.85, 2.88, 3.5, "修改結果清單");
  T(s, [{ text: "直接改", options: { bold: true, breakLine: true } }, { text: "點選想修改的物件，調整間距、把元件拖到別的區塊", options: { color: C.accent3, breakLine: true } }, { text: "也可以交給 AI", options: { paraSpaceBefore: 28, bold: true, breakLine: true } }, { text: "寫下註解並暫存，最後一次修正", options: { color: C.accent3, breakLine: true } }, { text: "不滿意", options: { paraSpaceBefore: 28, bold: true, breakLine: true } }, { text: "修改前後可以對照，撤銷就回到原樣，沒寫註解的區塊不會變化", options: { color: C.accent3 } }],
    { x: 8.85, y: 1.8, w: 3.75, h: 4.5, fontSize: 15, color: C.text1, valign: "top" });
  note(s);
}

// 11. Check, versions, phone: laid like prints on a desk
pres.addSection({ title: "成果與影響" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "成果與影響" });
  s.addText("上線前檢查、版本紀錄、手機版與匯出", { placeholder: "title" });
  pic(s, "check.jpg", 0.7, 1.8, 4.9, 2.7, "上線前檢查", { rotate: -1.5 });
  label(s, "上線前檢查：列出還缺什麼，補上後再檢查一次", 0.7, 4.7, 4.9);
  pic(s, "versions.jpg", 5.1, 3.15, 5.2, 2.76, "版本紀錄", { rotate: 1.2 });
  label(s, "版本紀錄：每一版都能預覽、比較、還原", 5.1, 6.1, 5.2);
  pic(s, "phone.jpg", 10.75, 1.3, 2.05, 4.77, "手機版");
  label(s, "手機版", 10.75, 6.15, 2.05);
  T(s, "匯出完整的 React 專案", { x: 0.7, y: 5.3, w: 4.2, h: 0.5, fontSize: 22, bold: true, fontFace: SERIF, color: C.text1 });
  T(s, "頁面資料、圖片和字型都在裡面，可以自己建置、部署", { x: 0.7, y: 5.85, w: 4.1, h: 0.8, fontSize: 14, color: C.accent3, valign: "top" });
  note(s);
}

// 12. Next steps only (owner, 2026-12-01: keep just the plan; the measured numbers are dropped)
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "成果與影響" });
  s.addText("下一步", { placeholder: "title" });
  [["手機上也能編輯", "現在可以預覽手機版，接下來要讓觸控拖曳、縮放也能順手操作"],
   ["讓 AI 的輸出更穩定", "同一張草稿，每次生成的品質還有落差，接下來要讓三個方向的品質更一致"],
   ["請社團實際試用", "用真實的活動網站收集回饋，再調整問答和三種方向的設計"]].forEach(([a, b], i) => {
    const y = 1.85 + i * 1.6;
    T(s, String(i + 1), { x: 0.7, y, w: 0.9, h: 1.1, fontSize: 54, bold: true, fontFace: SERIF, color: C.accent2, valign: "top" });
    T(s, a, { x: 1.75, y: y + 0.08, w: 10.5, h: 0.55, fontSize: 24, bold: true, fontFace: SERIF, color: C.text1 });
    T(s, b, { x: 1.75, y: y + 0.66, w: 10.5, h: 0.45, fontSize: 16, color: C.accent3 });
  });
  note(s);
}

// Last. The home page section "why use Sketch2Site"
pres.addSection({ title: "結尾" });
{
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "結尾" });
  // Picture centred; name and links bottom left; a QR code for each link bottom right.
  pic(s, "why.jpg", 1.54, 0.5, 10.25, 4.6, "Sketch2Site 首頁：為什麼用 Sketch2Site 做網站");
  T(s, "Sketch2Site", { x: 1.54, y: 5.4, w: 5, h: 0.5, fontSize: 24, bold: true, fontFace: SERIF, color: C.accent1 });
  T(s, "全隊｜呂沛珍", { x: 1.54, y: 5.95, w: 5, h: 0.4, fontSize: 15, color: C.accent4 });
  const site = "https://sketch2site.pages.dev", repo = "https://github.com/ChewyChloe/Sketch2Site/tree/main";
  T(s, [{ text: "網站　", options: { color: C.accent3 } }, { text: "sketch2site.pages.dev", options: { color: C.background1, hyperlink: { url: site } } }], { x: 1.54, y: 6.38, w: 7.2, h: 0.3, fontSize: 13 });
  T(s, [{ text: "GitHub　", options: { color: C.accent3 } }, { text: "github.com/ChewyChloe/Sketch2Site/tree/main", options: { color: C.background1, hyperlink: { url: repo } } }], { x: 1.54, y: 6.72, w: 7.2, h: 0.3, fontSize: 13 });
  [["qr-site.png", "網站", site], ["qr-github.png", "GitHub", repo]].forEach(([f, cap, url], i) => {
    const x = 9.13 + i * 1.41;
    s.addImage({ path: IMG + f, x, y: 5.3, w: 1.25, h: 1.25, objectName: "QR code：" + cap, altText: "QR code：" + url, hyperlink: { url } });
    T(s, cap, { x, y: 6.6, w: 1.25, h: 0.3, fontSize: 12, color: C.accent4, align: "center" });
  });
  note(s);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
