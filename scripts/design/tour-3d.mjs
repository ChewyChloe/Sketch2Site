// Films a whole-page 3D world for the demo video: the page's clock is driven by hand, one video
// frame at a time, so the 3D moves smoothly however slowly this machine draws it.
//   node scripts/design/tour-3d.mjs <base-url> <out-dir> <project.sketch2site.json> [seconds]
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
const [base, out, file, secs = "10"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
p.on("dialog", (d) => d.accept()); p.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await p.route("**/api/**", (r) => r.abort());
await p.goto(base + "/?draft");
await p.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor({ timeout: 20000 }).catch(() => {});
const openSite = async () => { await p.getByRole("button", { name: "Sketch2Site 首頁" }).click(); await p.getByRole("button", { name: "開啟網站工作區", exact: true }).click(); };
await openSite();
const reloaded = p.waitForEvent("load");
await p.getByLabel("開啟專案檔").setInputFiles({ name: "site.sketch2site.json", mimeType: "application/json", buffer: readFileSync(file) });
await reloaded; await openSite();
await p.waitForFunction(() => document.querySelector('[data-testid="page-save-status"]')?.textContent === "已儲存", null, { timeout: 20000 });
await p.clock.install();
await p.getByRole("button", { name: "預覽", exact: true }).click();
for (let i = 0; i < 80 && !(await p.evaluate(() => !!document.querySelector('.rendered-page[data-world="on"]'))); i++) await p.clock.runFor(100);
const total = await p.evaluate(() => { let s = document.querySelector(".rendered-page"); while (s && !(s.scrollHeight > s.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; window.__sc = s ?? document.scrollingElement; return window.__sc.scrollHeight - window.__sc.clientHeight; });
const frames = Math.round(Number(secs) * 30), hold = 75;
for (let f = 0; f < frames; f++) {
  // hold on the opening while the books fly in, then travel down the page at an even pace
  const k = Math.max(0, (f - hold) / (frames - hold - 20)), e = Math.min(1, k);
  await p.evaluate((y) => { window.__sc.scrollTop = y; }, total * (e * e * (3 - 2 * e)));
  await p.mouse.move(700 + 500 * Math.sin(f / 40), 480 + 160 * Math.cos(f / 55));
  await p.clock.runFor(1000 / 30);
  await p.screenshot({ path: `${out}/${String(f).padStart(4, "0")}.jpg`, type: "jpeg", quality: 90 });
}
console.log("frames", frames, "scroll", total);
await browser.close();
