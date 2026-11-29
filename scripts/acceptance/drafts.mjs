// The three hand-built drafts for the 2026-11-29 AI acceptance round. Facts the author would know
// (opening days, what the club does) are written in; anything else (prices, address, fees) is left
// as a 待填 blank, never invented.
import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
const out = new URL("../../outputs/acceptance-ai/drafts/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
let z = 1;
const N = (type, x, y, w, h, content, more = {}) => ({ id: randomUUID(), type, x, y, width: w, height: h, content, effects: [], parentId: null, assetId: null, zIndex: z++, ...more });
const group = (pageId, ...nodes) => { const g = randomUUID(); return nodes.map((n) => ({ ...n, groupId: g, ...(pageId ? { pageId } : {}) })); };
const img = (x, y, w, h, alt, src, more = {}) => N("image", x, y, w, h, alt, { assetId: src, ...more });

// A. 山腰咖啡: three pages, serif headings, deep green and beige.
{
  const p1 = randomUUID(), p2 = randomUUID(), p3 = randomUUID();
  const featureHead = N("heading", 80, 1020, 600, 80, "我們在意的事");
  const nodes = [
    ...group(null,
      N("heading", 80, 80, 600, 130, "山腰上，慢慢喝一杯手沖"),
      N("text", 80, 230, 560, 90, "走路三分鐘就到。窗邊有一張長桌，適合一個人看書。"),
      N("button", 80, 340, 220, 60, "看看我們在意的事", { href: "#" + featureHead.id }),
      img(760, 80, 600, 400, "窗邊的吧台", "/assets/samples/coffee-flatwhite.jpg")),
    ...group(null,
      N("heading", 80, 560, 600, 80, "店裡的日常"),
      img(80, 660, 400, 280, "手沖的時候", "/assets/samples/coffee-pourover.jpg"),
      img(520, 660, 400, 280, "咖啡通寧", "/assets/samples/coffee-tonic.jpg"),
      img(960, 660, 400, 280, "冷萃", "/assets/samples/coffee-coldbrew.jpg")),
    ...group(null, featureHead,
      N("card", 80, 1120, 600, 180, "自家烘豆\n每週烘一次，豆子不放超過兩週。"),
      N("card", 740, 1120, 600, 180, "安靜的長桌\n有插座，可以待一整個下午。"),
      N("card", 80, 1340, 600, 180, "季節甜點\n寫一件具體的事，例如時間、地點或價格。"),
      N("card", 740, 1340, 600, 180, "週一到週六\n早上八點開門。")),
    ...group(p2,
      N("heading", 80, 80, 600, 90, "今天的飲品"),
      img(80, 200, 560, 380, "冷萃", "/assets/samples/coffee-coldbrew.jpg"),
      N("text", 720, 220, 600, 160, "每天早上手沖試豆，菜單上的豆子會依季節更換。")),
    ...group(p2,
      N("card", 80, 640, 400, 200, "手沖咖啡\n寫一件具體的事，例如時間、地點或價格。"),
      N("card", 520, 640, 400, 200, "冷萃咖啡\n寫一件具體的事，例如時間、地點或價格。"),
      N("card", 960, 640, 400, 200, "咖啡通寧\n寫一件具體的事，例如時間、地點或價格。")),
    ...group(p3,
      N("heading", 80, 80, 600, 90, "關於山腰咖啡"),
      N("text", 80, 190, 560, 200, "一間在學校後門巷口的小店。我們只做手沖與幾款冷飲，也賣自己烘的豆子。"),
      img(760, 80, 600, 400, "手沖器具", "/assets/samples/coffee-pourover.jpg")),
    ...group(p3,
      N("heading", 80, 560, 600, 80, "來坐坐"),
      N("text", 80, 660, 600, 90, "寫下給誰看、能得到什麼，例如：每週三晚上，帶新手拍出第一張照片。")),
  ];
  const draft = { schemaVersion: 1, constraints: [], nodes, metadata: { name: "山腰咖啡", width: 1440, height: 1600, layoutMode: "keep",
    pages: [{ id: p1, name: "首頁" }, { id: p2, name: "菜單" }, { id: p3, name: "關於" }],
    brand: { colors: ["#2f5d50", "#f3ece0", "#b17e43", "#21302c"], primary: "#2f5d50", secondary: "#f3ece0", accent: "#b17e43", neutral: "#21302c", headingFont: "serif", headingFontLatin: "classic", bodyFont: "sans", bodyFontLatin: "sans", radius: "small" },
    brief: { audience: "附近學生與上班族", purpose: "讓人想來店裡坐坐", mood: "安靜、溫暖", focus: "手沖與空間", note: "", mode: "fill" } } };
  writeFileSync(out + "A-cafe.json", JSON.stringify(draft, null, 1));
}
// B. 林小晴 portfolio: two pages, black and white with one orange, geometric sans, square corners.
{
  const p1 = randomUUID(), p2 = randomUUID();
  const works = [["班級數據儀表板", "course-dashboard"], ["資料視覺化練習", "course-data"], ["成果發表頁", "course-result"], ["課程簡報系統", "course-slide"], ["社團攝影展", "club-exhibit"], ["光影海報", "club-shadow"]];
  const nodes = [
    ...group(null,
      N("heading", 80, 100, 1040, 200, "林小晴，做介面與展覽設計。"),
      N("text", 80, 320, 640, 90, "這裡整理了六個我自己最喜歡的專案。")),
    ...group(null, N("heading", 80, 480, 600, 80, "作品"),
      ...works.map(([t, f], i) => img(80 + (i % 3) * 440, 580 + Math.floor(i / 3) * 330, 400, 280, t, `/assets/samples/${f}.jpg`))),
    ...group(p2, N("heading", 80, 80, 800, 100, "作品細節")),
    ...group(p2, img(80, 220, 640, 400, "班級數據儀表板", "/assets/samples/course-dashboard.jpg"), N("heading", 780, 260, 560, 80, "班級數據儀表板"), N("text", 780, 360, 560, 140, "把老師每週要看的出缺席與作業，整理成一頁看得懂的畫面。")),
    ...group(p2, N("heading", 80, 700, 560, 80, "社團攝影展"), N("text", 80, 800, 560, 140, "展場動線、牆面編排與說明牌，一起設計。"), img(720, 660, 640, 400, "社團攝影展", "/assets/samples/club-exhibit.jpg")),
    ...group(p2, img(80, 1140, 640, 400, "課程簡報系統", "/assets/samples/course-slide.jpg"), N("heading", 780, 1180, 560, 80, "課程簡報系統"), N("text", 780, 1280, 560, 140, "一套給老師用的簡報版型，字級與顏色固定，換內容就好。")),
  ];
  const draft = { schemaVersion: 1, constraints: [], nodes, metadata: { name: "林小晴作品集", width: 1440, height: 1800, layoutMode: "keep",
    pages: [{ id: p1, name: "首頁" }, { id: p2, name: "作品細節" }],
    brand: { colors: ["#111111", "#ffffff", "#e4572e", "#3a3a3a"], primary: "#111111", secondary: "#f4f4f2", accent: "#e4572e", neutral: "#3a3a3a", headingFont: "sans", headingFontLatin: "geometric", bodyFont: "sans", bodyFontLatin: "sans", radius: "none" },
    brief: { audience: "找設計師的團隊", purpose: "看作品、聯絡合作", mood: "俐落、安靜", focus: "作品", note: "", mode: "faithful" } } };
  writeFileSync(out + "B-portfolio.json", JSON.stringify(draft, null, 1));
}
// C. 攝影社 2027 春季招生: two pages, warm orange, rounded headings, large corners. Free create.
{
  const p1 = randomUUID(), p2 = randomUUID();
  const form = N("form", 80, 300, 640, 320, "姓名\nEmail\n想拍什麼", { href: "https://formspree.io/f/acceptance-test" });
  const nodes = [
    ...group(null,
      N("heading", 80, 80, 620, 130, "攝影社 2027 春季招生"),
      N("text", 80, 230, 560, 90, "不用有相機，手機也能拍。每週三晚上社課。"),
      N("button", 80, 340, 200, 60, "我要報名", { href: "#" + form.id }),
      img(760, 80, 600, 400, "社課的相機", "/assets/samples/club-camera.jpg")),
    ...group(null,
      N("heading", 80, 560, 600, 80, "上學期的作品"),
      img(80, 660, 760, 430, "期末攝影展", "/assets/samples/club-exhibit.jpg", { look: { frame: "rounded" } }),
      img(880, 660, 480, 205, "光與影", "/assets/samples/club-shadow.jpg", { look: { frame: "rounded" } }),
      img(880, 885, 480, 205, "相機", "/assets/samples/camera.jpg", { look: { frame: "rounded" } })),
    ...group(null,
      N("heading", 80, 1160, 600, 80, "常見問題"),
      N("card", 80, 1260, 600, 150, "要自備相機嗎？\n不用，手機就可以。"),
      N("card", 740, 1260, 600, 150, "社費多少？\n寫一件具體的事，例如時間、地點或價格。")),
    ...group(p2, N("heading", 80, 80, 600, 90, "報名"), N("text", 80, 190, 600, 90, "填好下面的表單，社長會在一週內回覆你。"), form),
  ];
  const draft = { schemaVersion: 1, constraints: [], nodes, metadata: { name: "攝影社招生", width: 1440, height: 1600, layoutMode: "keep",
    pages: [{ id: p1, name: "首頁" }, { id: p2, name: "報名" }],
    brand: { colors: ["#e8743b", "#fff4ec", "#2b6cb0", "#2b2b2b"], primary: "#e8743b", secondary: "#fff4ec", accent: "#2b6cb0", neutral: "#2b2b2b", headingFont: "rounded", headingFontLatin: "rounded", bodyFont: "sans", bodyFontLatin: "sans", radius: "large" },
    brief: { audience: "新生", purpose: "報名社團", mood: "輕鬆、有活力", focus: "作品與社課", note: "", mode: "create" } } };
  writeFileSync(out + "C-club.json", JSON.stringify(draft, null, 1));
}
console.log("drafts written to", out);
