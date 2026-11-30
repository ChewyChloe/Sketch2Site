// Stage 2 (2026-12-01): can the renderer draw clearly different designs from one site?
// Builds the 巷口咖啡小店 starter as a reflowed site (locally, no AI), then writes six copies with
// hand-written design tokens — site tokens plus a few section overrides — for measure.mjs.
// These tokens are written by hand: they show what the renderer can express, not what the AI
// would choose.
//   node scripts/design/stage2.mjs <base-url> <out-dir>
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const [base, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const directions = {
  "1-japanese-editorial": {
    compose: { hero: "column", gallery: "strip", features: "rows" },
    site: { paper: "#f6f3ec", ink: "#2b2a27", accent: "#8a5a3b", surface: "#efe9dd", headingFont: "serif", bodyFont: "serif", headingWeight: 400, headingTracking: 0.08, typeScale: 1.22, bodySize: 16, leading: 2.0, measure: 28, density: 0.12, radius: 0, border: 0, shadow: "none", imageFrame: 0, imageFilter: "warm", numerals: true, rules: 1, labels: "mono", texture: "paper", align: "start", lastCard: "keep", headingBreak: "balance" },
    sections: { content: { paper: "#2b2a27", ink: "#f6f3ec", accent: "#d9b99b" } },
  },
  "2-retro-collage": {
    compose: { hero: "split-left", gallery: "mosaic", features: "stagger" },
    site: { paper: "#f2e8d5", ink: "#2a1f1a", accent: "#d9482b", accent2: "#f2b134", surface: "#fff7e6", headingFont: "display", headingWeight: 900, headingCase: "upper", headingTracking: -0.02, typeScale: 1.45, density: 0.5, radius: 2, border: 2, shadow: "hard", shadowOffset: 6, imageFrame: 12, imageTilt: 3, imageFilter: "contrast", labels: "sticker", texture: "grain", numerals: false, lastCard: "keep" },
    sections: { pricing: { paper: "#2a1f1a", ink: "#f2e8d5", surface: "#3a2c24" } },
  },
  "3-neo-brutalist": {
    compose: { hero: "headline", gallery: "grid", features: "cards" },
    site: { paper: "#fffef7", ink: "#000000", accent: "#ff5c00", accent2: "#c6ff00", surface: "#ffffff", headingFont: "mono", bodyFont: "mono", headingWeight: 700, headingCase: "upper", typeScale: 1.6, bodySize: 15, density: 0.7, radius: 0, border: 4, shadow: "hard", shadowOffset: 8, imageFrame: 0, numerals: true, rules: 4, labels: "tag", texture: "none", mobileColumns: 2, lastCard: "keep", headingBreak: "none" },
    sections: { pricing: { paper: "#c6ff00" }, hero: { typeScale: 1.75 } },
  },
  "4-hand-drawn-playful": {
    compose: { hero: "stack-center", gallery: "mosaic", features: "cards" },
    site: { paper: "#fff8e7", ink: "#3b2f5c", accent: "#ff7aa2", accent2: "#7bd3ea", surface: "#ffffff", headingFont: "rounded", bodyFont: "rounded", headingWeight: 800, typeScale: 1.35, bodySize: 17, density: 0.4, radius: 28, border: 3, borderStyle: "dashed", shadow: "soft", shadowOffset: 6, imageRadius: 32, imageTilt: -2, labels: "sticker", texture: "dots", align: "center", lastCard: "keep" },
    sections: { features: { surface: "#e6f7fb" }, pricing: { surface: "#ffe6ee" } },
  },
  "5-swiss": {
    compose: { hero: "focus", gallery: "grid", features: "rows" },
    site: { paper: "#ffffff", ink: "#111111", accent: "#e30613", surface: "#f2f2f2", headingFont: "sans", bodyFont: "sans", headingWeight: 700, headingTracking: -0.03, typeScale: 1.5, bodySize: 16, leading: 1.5, measure: 40, density: 0.55, radius: 0, border: 0, shadow: "none", rules: 2, numerals: true, labels: "none", texture: "grid", align: "start", lastCard: "keep", headingBreak: "none" },
    sections: { hero: { accent: "#111111" } },
  },
  "6-cinematic": {
    compose: { hero: "headline", gallery: "lead", features: "rows" },
    site: { paper: "#0b0b0d", ink: "#ece7dd", accent: "#c9a227", surface: "#16161a", headingFont: "serif", headingWeight: 300, headingCase: "upper", headingTracking: 0.2, typeScale: 1.7, bodySize: 17, leading: 1.8, measure: 34, density: 0.05, radius: 0, border: 0, shadow: "none", imageFilter: "contrast", labels: "mono", numerals: false, texture: "grain", align: "center" },
    sections: { hero: { typeScale: 1.85 }, content: { paper: "#c9a227", ink: "#0b0b0d" } },
  },
};

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on("dialog", (d) => d.accept());
await page.route("**/api/**", (r) => r.abort());
await page.goto(base + "/?draft");
await page.getByRole("button", { name: "Sketch2Site 首頁" }).click();
await Promise.all([page.waitForEvent("load"), page.getByRole("article", { name: "範本：巷口咖啡小店" }).getByRole("button", { name: /用這個範本開始/ }).click()]);
await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor();
// Reflow: let the site arrange the sections, so tokens are seen on real cards, grids and pictures.
await page.evaluate(() => new Promise((res) => { const r = indexedDB.open("sketch2site"); r.onsuccess = () => { const tx = r.result.transaction("drafts", "readwrite"), st = tx.objectStore("drafts"); const g = st.get("current"); g.onsuccess = () => { const d = g.result; d.metadata.layoutMode = "reflow"; st.put(d, "current"); }; tx.oncomplete = () => { r.result.close(); res(); }; }; }));
await page.reload();
await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor();
await page.getByRole("button", { name: "生成網站", exact: true }).click();
const candidate = page.getByRole("main", { name: "生成候選預覽" });
await candidate.getByRole("button", { name: "使用此版本", exact: true }).click();
await candidate.waitFor({ state: "detached" });
const site = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open("sketch2site"); r.onsuccess = () => { const g = r.result.transaction("pages").objectStore("pages").get("local-project"); g.onsuccess = () => res(g.result.pageSpec); }; }));
await browser.close();

writeFileSync(`${out}/0-base.json`, JSON.stringify(site));
for (const [name, d] of Object.entries(directions)) {
  const copy = JSON.parse(JSON.stringify(site));
  copy.design = d.site;
  // Structure belongs to the composition, not to tokens: each direction sets its own.
  copy.compose = d.compose;
  for (const s of copy.sections) if (s.role && d.sections[s.role]) s.design = d.sections[s.role];
  writeFileSync(`${out}/${name}.json`, JSON.stringify(copy));
}
console.log("roles:", site.sections.map((s) => s.role ?? "-").join(", "));
