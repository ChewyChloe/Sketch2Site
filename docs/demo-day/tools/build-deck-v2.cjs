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
  headFontFace: "Microsoft JhengHei",
  bodyFontFace: "Microsoft JhengHei",
  colors: { dk1: "0D0E11", lt1: "FFFFFF", dk2: "2B302C", lt2: "F7F6F2", accent1: "10E560", accent2: "0F8A3E", accent3: "5A625C", accent4: "D9DDD6", accent5: "E9F9EF", accent6: "C2352B", hlink: "0F8A3E", folHlink: "5A625C" },
};
const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.title = "Sketch2Site｜先畫草稿，再做成網站";
pres.author = "全隊 呂沛珍";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;

pres.defineSlideMaster({ title: "DARK", background: { color: "0D0E11" }, objects: [], slideNumber: { x: 12.3, y: 6.95, w: 0.5, h: 0.3, fontSize: 10, color: "5A625C" } });
pres.defineSlideMaster({
  title: "DARK_TITLE", background: { color: "0D0E11" },
  objects: [{ placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.45, w: 12.1, h: 0.95, fontSize: 34, bold: true, color: C.background1, valign: "middle", align: "left", margin: 0 }, text: "" } }],
  slideNumber: { x: 12.3, y: 6.95, w: 0.5, h: 0.3, fontSize: 10, color: "5A625C" },
});
pres.defineSlideMaster({
  title: "LIGHT", background: { color: "F7F6F2" }, margin: [0.5, 0.6, 0.5, 0.6],
  objects: [{ placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.45, w: 12.1, h: 0.95, fontSize: 34, bold: true, color: C.text1, valign: "middle", align: "left", margin: 0 }, text: "" } }],
  slideNumber: { x: 12.3, y: 6.95, w: 0.5, h: 0.3, fontSize: 10, color: "5A625C" },
});
pres.defineSlideMaster({ title: "PLAIN", background: { color: "FFFFFF" }, objects: [] });

const T = (s, text, o) => s.addText(text, { isTextBox: true, margin: 0, ...o });
const pic = (s, file, x, y, w, h, name) => s.addImage({ path: IMG + file, x, y, w, h, objectName: name, altText: name });
const box = (s, x, y, w, h, fill, name, line) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.1, fill: { color: fill }, line: line ?? { color: fill }, objectName: name });
const b64 = (file) => "image/jpeg;base64," + fs.readFileSync(IMG + file).toString("base64");
const clip = (s, file, cover, x, y, w, h, name) => STATIC ? pic(s, cover, x, y, w, h, name) : s.addMedia({ type: "video", path: IMG + file, cover: b64(cover), x, y, w, h, objectName: name });

const NOTES = [
  "【0:00–0:10】\n各位評審好，我是資管三的呂沛珍。我的作品叫 Sketch2Site：先在畫布上畫出網站草稿，再請 AI 把它做成網站。\n（講完直接按下一頁。）",
  "【0:10–0:18】\n今天要介紹的是一個 AI 網站生成工具，以下分成前言、功能介紹和結論三個部分。\n（語氣放平，照著念。念完停兩秒，不要解釋，按下一頁。）",
  "【0:18–0:30】\n這種簡報大家都看過，看完也記不住。只用一句話請 AI 做網站，結果也差不多：版型和配色都是它最常用的那一套。這三個是我畫的示意圖。\n（看螢幕，讓觀眾自己比較三個網站。）",
  "【0:30–0:48】\n我自己用 AI 做網站時，最花時間的有兩件事。第一，版面和動畫很難用文字描述清楚，要來回修改很多次。第二，只想調整一個標題，整個頁面卻跟著重做。Sketch2Site 要處理的就是這兩件事：讓需求能說清楚，以及只改想改的地方。",
  "【0:48–1:04】\n使用者在畫布上拖曳標題、照片和表單，排出想要的版面，操作方式和做簡報接近。接著用四個填空句說明給誰看、做什麼用、想要的感覺，以及最想被注意的地方。草稿的排列本身就是需求的一部分，不必再用文字形容位置。",
  "【1:04–1:28】\n送出後，系統先上網找同類型的網站當參考，再把區塊大綱、填空內容和草稿縮圖交給 AI。AI 要先寫出設計策略，包括想給人的感受和第一眼看到什麼，再決定顏色、字型和構圖。網站上的文字和照片由程式保留。時間、地點這類事實，AI 不會自己編，會標成待確認；畫不出來的效果也會直接列出來。",
  "【1:28–1:33】\n這是剛才那張草稿。\n（停一下，按下一頁。）",
  "【1:33–1:55】\n同一張草稿會得到三種做法。第一種把整個網站做成 3D 空間，往下捲就像走進書店。第二種是互動式平面網站，訪客選一類書，首屏的照片和文字會跟著換。第三種是平面網站加上進場動畫。三個方向的構圖和標題文案也各自不同。\n（發表時只播第一段影片，約八秒；另外兩段留給提問。）",
  "【1:55–2:08】\n每個方向旁邊都寫了設計理由、參考的網站，以及目前畫不出來的部分。三個方向可以並排比較；選定後還能換標題字體和強調色，喜歡的搭配可以存成「我的風格」，下次直接套用。",
  "【2:08–2:28】\n網站生成後，可以直接點文字修改、調整區塊間距，或把元件拖到別的區塊。要交給 AI 改的地方，就在上面寫註解，多處可以一次送出。註解寫得太模糊時，AI 會先反問。修改前後的畫面可以對照，不滿意就撤銷；沒有寫註解的區塊不會變動。",
  "【2:28–2:42】\n上線前檢查會列出缺少的圖片或文字問題，修正後再檢查一次。每次修改都留在版本列表，可以還原。完成後切換手機版確認排版，再匯出完整的 React 專案，由使用者自行部署。",
  "【2:42–2:50】\n這些功能目前都能實際操作，自動化測試一千零七項通過。接下來要補的是手機觸控的測試，以及確認 3D 和互動網站匯出後也能正常運作。",
  "【2:50–3:00】\n回到一開始那三個分不出來的網站。這三個是同一張草稿做出來的。需求說不清楚，就用畫的；只想改一個地方，就只改那裡。這是我做 Sketch2Site 的原因。謝謝各位評審。\n（講完停住，不要補充。）",
];
let n = 0;
const note = (s) => s.addNotes(NOTES[n++]);

// 1. Cover: group information (required by the rules)
pres.addSection({ title: "開場" });
{
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "開場" });
  T(s, "MICROSOFT × NCU AI INNOVATION DEMO DAY", { x: 0.7, y: 0.9, w: 6.2, h: 0.4, fontSize: 13, bold: true, color: C.accent1, charSpacing: 3 });
  T(s, "先畫草稿，\n再做成網站", { x: 0.7, y: 1.6, w: 5.6, h: 2.4, fontSize: 50, bold: true, color: C.background1, valign: "top" });
  T(s, "Sketch2Site", { x: 0.7, y: 4.15, w: 5.6, h: 0.6, fontSize: 28, bold: true, color: C.accent1 });
  T(s, "全隊｜呂沛珍｜資訊管理學系三年級", { x: 0.7, y: 6.3, w: 5.6, h: 0.4, fontSize: 16, color: C.accent4 });
  pic(s, "w3d.jpg", 6.55, 1.25, 6.2, 3.31, "3D 網站畫面");
  T(s, "用一張草稿生成的網站（整頁是一個 3D 空間）", { x: 6.55, y: 4.7, w: 6.2, h: 0.35, fontSize: 12, color: C.accent4 });
  note(s);
}

// 2. The flat slide, on purpose
{
  const s = pres.addSlide({ masterName: "PLAIN", sectionTitle: "開場" });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 13.333, h: 7.5, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: "!!paper" });
  T(s, "AI 網站生成工具介紹", { x: 1.0, y: 0.9, w: 11.3, h: 1.0, fontSize: 40, color: "000000", fontFace: "Arial", objectName: "!!flat-title" });
  T(s, [
    { text: "前言", options: { bullet: true, breakLine: true } },
    { text: "功能介紹", options: { bullet: true, breakLine: true } },
    { text: "結論", options: { bullet: true } },
  ], { x: 1.2, y: 2.3, w: 10, h: 2.6, fontSize: 28, color: "262626", fontFace: "Arial", paraSpaceAfter: 14, valign: "top", objectName: "!!flat-list" });
  note(s);
}

// 3. The flat slide shrinks beside three sites that look alike (drawn, not real)
{
  const s = pres.addSlide({ masterName: "DARK_TITLE", sectionTitle: "開場" });
  s.addText("模板做的簡報長這樣，一句話叫 AI 做的網站也是", { placeholder: "title" });
  s.addShape(pres.shapes.RECTANGLE, { x: 0.6, y: 1.9, w: 2.9, h: 1.63, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: "!!paper" });
  T(s, "AI 網站生成工具介紹", { x: 0.8, y: 2.05, w: 2.5, h: 0.3, fontSize: 9, color: "000000", fontFace: "Arial", objectName: "!!flat-title" });
  T(s, [{ text: "前言", options: { bullet: true, breakLine: true } }, { text: "功能介紹", options: { bullet: true, breakLine: true } }, { text: "結論", options: { bullet: true } }],
    { x: 0.85, y: 2.45, w: 2.4, h: 0.9, fontSize: 7, color: "262626", fontFace: "Arial", valign: "top", objectName: "!!flat-list" });
  T(s, "剛才那一頁", { x: 0.6, y: 3.7, w: 2.9, h: 0.35, fontSize: 14, color: C.accent4 });
  ["網站 A", "網站 B", "網站 C"].forEach((label, i) => {
    const x = 4.1 + i * 3.0;
    box(s, x, 1.9, 2.75, 3.6, "1D2420", "!!site" + (i + 1), { color: "5A625C", width: 1 });
    s.addShape(pres.shapes.RECTANGLE, { x: x + 0.25, y: 2.15, w: 0.8, h: 0.1, fill: { color: "5A625C" }, line: { color: "5A625C" }, objectName: "導覽" + i });
    s.addShape(pres.shapes.RECTANGLE, { x: x + 0.25, y: 2.6, w: 2.2, h: 0.3, fill: { color: "D9DDD6" }, line: { color: "D9DDD6" }, objectName: "大標題" + i });
    s.addShape(pres.shapes.RECTANGLE, { x: x + 0.25, y: 3.0, w: 1.6, h: 0.3, fill: { color: "D9DDD6" }, line: { color: "D9DDD6" }, objectName: "大標題二" + i });
    s.addShape(pres.shapes.RECTANGLE, { x: x + 0.25, y: 3.5, w: 2.0, h: 0.09, fill: { color: "5A625C" }, line: { color: "5A625C" }, objectName: "內文" + i });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.25, y: 3.85, w: 1.0, h: 0.34, rectRadius: 0.17, fill: { color: "D9DDD6" }, line: { color: "D9DDD6" }, objectName: "按鈕" + i });
    [0, 1, 2].forEach((k) => s.addShape(pres.shapes.RECTANGLE, { x: x + 0.25 + k * 0.78, y: 4.5, w: 0.68, h: 0.6, fill: { color: "2B302C" }, line: { color: "5A625C", width: 0.75 }, objectName: `卡片${i}-${k}` }));
    T(s, label, { x, y: 5.6, w: 2.75, h: 0.35, fontSize: 14, color: C.accent4, align: "center" });
  });
  T(s, "三個網站是我畫的示意圖，不是真實網站", { x: 0.6, y: 6.55, w: 10, h: 0.35, fontSize: 12, color: C.accent4 });
  note(s);
}

// 4. The two problems
pres.addSection({ title: "問題與需求" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "問題與需求" });
  s.addText("用 AI 做網站，我卡在這兩件事", { placeholder: "title" });
  [["版面和動畫說不清楚", "用文字形容位置和動態，要來回修改很多次"], ["改一個地方，整頁重做", "只想換一個標題，其他排好的部分也跟著變"]].forEach(([a, b], i) => {
    const y = 1.75 + i * 1.75;
    box(s, 0.6, y, 7.0, 1.5, "FFFFFF", "問題卡" + (i + 1), { color: "D9DDD6", width: 1 });
    T(s, String(i + 1), { x: 0.9, y: y + 0.35, w: 0.7, h: 0.8, fontSize: 36, bold: true, color: C.accent2, valign: "middle" });
    T(s, [{ text: a, options: { fontSize: 22, bold: true, color: C.text1, breakLine: true } }, { text: b, options: { fontSize: 15, color: C.accent3 } }], { x: 1.75, y: y + 0.2, w: 5.65, h: 1.1, valign: "middle" });
  });
  box(s, 8.1, 1.75, 4.6, 3.25, "0D0E11", "對象底");
  T(s, "同樣會遇到的人", { x: 8.45, y: 2.05, w: 3.9, h: 0.4, fontSize: 16, bold: true, color: C.accent1 });
  T(s, [{ text: "辦活動的社團和系學會", options: { breakLine: true } }, { text: "想要自己網站的小店" }], { x: 8.45, y: 2.6, w: 3.9, h: 1.1, fontSize: 20, bold: true, color: C.background1, paraSpaceAfter: 8, valign: "top" });
  T(s, "照片和文字都有，但不會寫程式，也不知道怎麼跟 AI 描述版面。", { x: 8.45, y: 3.8, w: 3.9, h: 1.0, fontSize: 14, color: C.accent4, valign: "top" });
  T(s, "來源：我自己用 AI 工具做網站的經驗", { x: 0.6, y: 6.9, w: 8, h: 0.3, fontSize: 10, color: C.accent3 });
  note(s);
}

// 5. Draw the layout, answer four blanks
pres.addSection({ title: "AI 應用" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "AI 應用" });
  s.addText("版面用畫的，不必用文字形容", { placeholder: "title" });
  pic(s, "draft.jpg", 0.6, 1.7, 7.3, 4.11, "草稿畫布");
  T(s, "畫布上的草稿：圖書館二手書交換活動", { x: 0.6, y: 5.9, w: 7.3, h: 0.35, fontSize: 12, color: C.accent3 });
  T(s, "再回答四個填空", { x: 8.3, y: 1.7, w: 4.4, h: 0.4, fontSize: 16, bold: true, color: C.accent3 });
  [["誰會看", "校內學生"], ["網站用途", "二手書交換活動，讓人報名"], ["感覺", "溫暖、像在書店"], ["最想被注意的", "報名按鈕和活動流程"]].forEach(([k, v], i) => {
    const y = 2.2 + i * 0.92;
    box(s, 8.3, y, 4.4, 0.8, "FFFFFF", "填空" + (i + 1), { color: "D9DDD6", width: 1 });
    T(s, [{ text: k + "　", options: { fontSize: 13, color: C.accent2, bold: true } }, { text: v, options: { fontSize: 15, color: C.text1 } }], { x: 8.5, y, w: 4.05, h: 0.8, valign: "middle" });
  });
  T(s, "排列本身就是需求的一部分", { x: 8.3, y: 5.95, w: 4.4, h: 0.4, fontSize: 15, bold: true, color: C.text1 });
  note(s);
}

// 6. What the AI gets, what it must write first, what it may not do
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "AI 應用" });
  s.addText("AI 先寫設計理由，再決定畫面", { placeholder: "title" });
  ["區塊大綱（由草稿推算）", "四個填空的回答", "草稿縮圖", "上網找到的同類網站"].forEach((t, i) => {
    const y = 1.7 + i * 0.86;
    box(s, 0.6, y, 3.5, 0.72, "FFFFFF", "輸入" + (i + 1), { color: "D9DDD6", width: 1 });
    T(s, t, { x: 0.8, y, w: 3.2, h: 0.72, fontSize: 15, bold: true, color: C.text1, valign: "middle" });
  });
  s.addShape(pres.shapes.RIGHT_ARROW, { x: 4.3, y: 3.05, w: 0.7, h: 0.45, fill: { color: "5A625C" }, line: { color: "5A625C" }, objectName: "箭頭一" });
  box(s, 5.2, 1.7, 3.0, 3.3, "0D0E11", "AI 方塊");
  T(s, [{ text: "AI", options: { fontSize: 38, bold: true, color: C.accent1, breakLine: true } }, { text: "先寫設計策略：", options: { fontSize: 14, color: C.background1, breakLine: true } }, { text: "想給人的感受", options: { fontSize: 14, color: C.accent4, breakLine: true } }, { text: "第一眼看到什麼", options: { fontSize: 14, color: C.accent4, breakLine: true } }, { text: "每一個設計決定", options: { fontSize: 14, color: C.accent4 } }], { x: 5.4, y: 1.85, w: 2.6, h: 3.0, valign: "middle", paraSpaceAfter: 4 });
  s.addShape(pres.shapes.RIGHT_ARROW, { x: 8.4, y: 3.05, w: 0.7, h: 0.45, fill: { color: "5A625C" }, line: { color: "5A625C" }, objectName: "箭頭二" });
  [["三種方向", "3D 空間、互動式平面、平面動畫"], ["每個方向的內容", "顏色、字型、構圖、首屏文案與動態"]].forEach(([a, b], i) => {
    const y = 1.7 + i * 1.72;
    box(s, 9.3, y, 3.4, 1.58, "E9F9EF", "輸出" + (i + 1), { color: "10E560", width: 1.5 });
    T(s, [{ text: a, options: { fontSize: 19, bold: true, color: C.text1, breakLine: true } }, { text: b, options: { fontSize: 13, color: C.accent3 } }], { x: 9.5, y, w: 3.05, h: 1.58, valign: "middle" });
  });
  ["文字和照片由程式保留，AI 不能改寫或刪除", "時間、地點等事實不自己編，標成「待確認」", "畫不出來的效果，直接列在方向旁邊"].forEach((t, i) => {
    const x = 0.6 + i * 4.1;
    box(s, x, 5.45, 3.9, 0.95, "FFFFFF", "限制" + (i + 1), { color: "D9DDD6", width: 1 });
    T(s, t, { x: x + 0.2, y: 5.45, w: 3.5, h: 0.95, fontSize: 14, color: C.text1, valign: "middle" });
  });
  note(s);
}

// 7. Beat: the draft alone
pres.addSection({ title: "解決方案" });
{
  const s = pres.addSlide({ masterName: "DARK_TITLE", sectionTitle: "解決方案" });
  s.addText("同一張草稿", { placeholder: "title" });
  pic(s, "draft.jpg", 2.4, 1.6, 8.53, 4.8, "!!draft");
  note(s);
}

// 8. Beat: three kinds of site from it (clips play on click)
{
  const s = pres.addSlide({ masterName: "DARK_TITLE", sectionTitle: "解決方案" });
  s.addText("同一張草稿，三種做法", { placeholder: "title" });
  pic(s, "draft.jpg", 10.9, 0.5, 1.8, 1.01, "!!draft");
  [["clip-3d.mp4", "w3d.jpg", "3D 空間", "往下捲就像走進書店"], ["clip-ix.mp4", "wix.jpg", "互動式平面", "選一類書，首屏照片和文字跟著換"], ["clip-mo.mp4", "wmo.jpg", "平面動畫", "大字標題，捲動時各區塊依序進場"]].forEach(([v, c, a, b], i) => {
    const x = 0.6 + i * 4.1;
    clip(s, v, c, x, 1.85, 3.9, 2.08, "影片：" + a);
    T(s, a, { x, y: 4.1, w: 3.9, h: 0.45, fontSize: 22, bold: true, color: C.accent1 });
    T(s, b, { x, y: 4.6, w: 3.9, h: 0.7, fontSize: 15, color: C.background1, valign: "top" });
  });
  T(s, STATIC ? "三張都是實際生成的網站畫面。構圖、標題文案和互動方式各自不同。" : "三段都是實際生成的網站畫面，點一下播放。構圖、標題文案和互動方式各自不同。", { x: 0.6, y: 6.3, w: 11.5, h: 0.4, fontSize: 13, color: C.accent4 });
  note(s);
}

// 9. Each direction explains itself
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "解決方案" });
  s.addText("每個方向都寫出理由和參考來源", { placeholder: "title" });
  pic(s, "reasons.jpg", 0.6, 1.7, 7.5, 3.5, "方向說明");
  T(s, "「書店轉角」方向旁邊的說明（實際畫面）", { x: 0.6, y: 5.3, w: 7.5, h: 0.35, fontSize: 12, color: C.accent3 });
  [["看得到理由", "感受、第一眼、每個設計決定"], ["知道參考了誰", "列出參考網站，以及學了它的哪一點"], ["可以再調整", "並排比較、換字體和強調色、存成我的風格"]].forEach(([a, b], i) => {
    const y = 1.7 + i * 1.22;
    box(s, 8.5, y, 4.2, 1.08, "FFFFFF", "重點" + (i + 1), { color: "D9DDD6", width: 1 });
    T(s, [{ text: a, options: { fontSize: 18, bold: true, color: C.text1, breakLine: true } }, { text: b, options: { fontSize: 13, color: C.accent3 } }], { x: 8.7, y, w: 3.85, h: 1.08, valign: "middle" });
  });
  note(s);
}

// 10. Edit only what was marked
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "解決方案" });
  s.addText("只改寫了註解的地方", { placeholder: "title" });
  pic(s, "ask.jpg", 0.6, 1.7, 3.62, 4.4, "修改結果清單");
  T(s, "三則註解的處理結果：兩則可套用，一則太模糊，AI 先反問", { x: 0.6, y: 6.2, w: 3.9, h: 0.6, fontSize: 12, color: C.accent3, valign: "top" });
  pic(s, "compare.jpg", 4.75, 1.7, 4.61, 4.4, "修改前後對照");
  T(s, "套用後可以拖動中線，對照修改前後", { x: 4.75, y: 6.2, w: 4.6, h: 0.35, fontSize: 12, color: C.accent3 });
  [["直接改", "點文字修改、調間距、把元件拖到別的區塊"], ["交給 AI", "在元件上寫註解，多處一次送出"], ["不滿意", "撤銷就回到修改前，其他區塊沒有變動"]].forEach(([a, b], i) => {
    const y = 1.7 + i * 1.5;
    box(s, 9.85, y, 2.85, 1.36, "FFFFFF", "做法" + (i + 1), { color: "D9DDD6", width: 1 });
    T(s, [{ text: a, options: { fontSize: 18, bold: true, color: C.accent2, breakLine: true } }, { text: b, options: { fontSize: 13, color: C.text1 } }], { x: 10.03, y, w: 2.55, h: 1.36, valign: "middle" });
  });
  note(s);
}

// 11. Check, versions, phone, export
pres.addSection({ title: "成果與影響" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "成果與影響" });
  s.addText("上線前檢查、版本紀錄、手機版與匯出", { placeholder: "title" });
  pic(s, "check.jpg", 0.6, 1.7, 4.6, 2.54, "上線前檢查");
  T(s, "上線前檢查：列出還缺的東西，補上後再檢查一次", { x: 0.6, y: 4.32, w: 4.6, h: 0.35, fontSize: 12, color: C.accent3 });
  pic(s, "versions.jpg", 5.55, 1.7, 4.6, 2.45, "版本紀錄");
  T(s, "版本紀錄：每次修改都能預覽、比較、還原", { x: 5.55, y: 4.32, w: 4.6, h: 0.35, fontSize: 12, color: C.accent3 });
  pic(s, "phone.jpg", 10.6, 1.7, 1.95, 4.54, "手機版");
  T(s, "手機版", { x: 10.6, y: 6.3, w: 1.95, h: 0.35, fontSize: 12, color: C.accent3, align: "center" });
  box(s, 0.6, 4.95, 9.55, 1.3, "0D0E11", "匯出底");
  T(s, [{ text: "匯出完整的 React 專案", options: { fontSize: 20, bold: true, color: C.accent1, breakLine: true } }, { text: "包含頁面資料、圖片和用到的字型，使用者可以自行建置、部署。", options: { fontSize: 14, color: C.background1 } }], { x: 0.9, y: 4.95, w: 9.0, h: 1.3, valign: "middle" });
  note(s);
}

// 12. Where it stands (measured numbers only)
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "成果與影響" });
  s.addText("目前的完成度與下一步", { placeholder: "title" });
  [["1,007 項", "自動化測試通過", "單元測試，2026/12/1"], ["約 49 秒", "AI 產生三個方向", "實測 1 次，同一張草稿"], ["約 7 秒", "AI 依註解修改兩個區塊", "實測 1 次"]].forEach(([a, b, c], i) => {
    const y = 1.7 + i * 1.55;
    box(s, 0.6, y, 6.6, 1.38, "FFFFFF", "數字" + (i + 1), { color: "D9DDD6", width: 1 });
    T(s, a, { x: 0.85, y, w: 2.6, h: 1.38, fontSize: 30, bold: true, color: C.accent2, valign: "middle" });
    T(s, [{ text: b, options: { fontSize: 17, bold: true, color: C.text1, breakLine: true } }, { text: c, options: { fontSize: 12, color: C.accent3 } }], { x: 3.5, y, w: 3.55, h: 1.38, valign: "middle" });
  });
  box(s, 7.7, 1.7, 5.0, 4.48, "0D0E11", "下一步底");
  T(s, "下一步", { x: 8.05, y: 2.0, w: 4.3, h: 0.4, fontSize: 16, bold: true, color: C.accent1 });
  T(s, [
    { text: "手機觸控操作的測試", options: { bullet: true, breakLine: true } },
    { text: "3D 與互動網站匯出後的驗證", options: { bullet: true, breakLine: true } },
    { text: "請社團實際試用，收集回饋", options: { bullet: true } },
  ], { x: 8.05, y: 2.6, w: 4.3, h: 2.4, fontSize: 18, color: C.background1, paraSpaceAfter: 12, valign: "top" });
  T(s, "目前還沒有外部使用者，這裡不放使用數據。", { x: 8.05, y: 5.2, w: 4.3, h: 0.7, fontSize: 13, color: C.accent4, valign: "top" });
  T(s, "數字來源：專案的測試結果與 AI 呼叫紀錄（生成 48.7 秒、局部修改 6.9 秒）", { x: 0.6, y: 6.9, w: 9, h: 0.3, fontSize: 10, color: C.accent3 });
  note(s);
}

// 13. Back to the three sites, now real
pres.addSection({ title: "結尾" });
{
  const s = pres.addSlide({ masterName: "DARK_TITLE", sectionTitle: "結尾" });
  s.addText("回到一開始那三個網站", { placeholder: "title" });
  [["w3d.jpg", "3D 空間"], ["wix.jpg", "互動式平面"], ["wmo.jpg", "平面動畫"]].forEach(([f, label], i) => {
    const x = 0.6 + i * 4.1;
    pic(s, f, x, 1.75, 3.9, 2.08, "!!site" + (i + 1));
    T(s, label, { x, y: 3.92, w: 3.9, h: 0.35, fontSize: 14, color: C.accent4, align: "center" });
  });
  T(s, [{ text: "需求說不清楚，就用畫的。", options: { breakLine: true } }, { text: "只想改一個地方，就只改那裡。" }], { x: 0.6, y: 4.7, w: 12.1, h: 1.3, fontSize: 28, bold: true, color: C.background1, paraSpaceAfter: 6, valign: "top" });
  T(s, "Sketch2Site｜全隊　呂沛珍", { x: 0.6, y: 6.4, w: 8, h: 0.4, fontSize: 16, color: C.accent1 });
  note(s);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
