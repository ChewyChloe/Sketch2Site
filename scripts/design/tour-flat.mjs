// Films a flat site (interactive or motion only) for the demo video with the browser's virtual
// time: every video frame gets exactly 1/30 s of page time, so transitions and scroll animations
// come out smooth however busy this machine is.
//   node scripts/design/tour-flat.mjs <base-url> <out-dir> <project.sketch2site.json> <interactive|motion> [seconds]
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
const [base, out, file, kind, secs = "12"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const p = await ctx.newPage();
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
if (kind === "interactive") { await p.getByRole("button", { name: "預覽", exact: true }).click(); await p.waitForSelector('.rendered-page[data-interact="on"]', { timeout: 30000 }); await p.waitForTimeout(800); }
const cdp = await ctx.newCDPSession(p);
const step = (ms) => new Promise((done) => { cdp.once("Emulation.virtualTimeBudgetExpired", done); void cdp.send("Emulation.setVirtualTimePolicy", { policy: "advance", budget: ms }); });
await step(10);
if (kind !== "interactive") { await p.getByRole("button", { name: "預覽", exact: true }).click(); await step(60); }
const total = await p.evaluate(() => { let s = document.querySelector(".rendered-page"); while (s && !(s.scrollHeight > s.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; window.__sc = s ?? document.scrollingElement; return window.__sc.scrollHeight - window.__sc.clientHeight; });
const frames = Math.round(Number(secs) * 30);
const chips = kind === "interactive" ? await p.locator(".ix-chip").count() : 0;
const scrollFrom = kind === "interactive" ? 230 : 75;
for (let f = 0; f < frames; f++) {
  if (kind === "interactive") {
    if (f === 50 && chips > 1) await p.locator(".ix-chip").nth(1).click();
    if (f === 135 && chips > 2) await p.locator(".ix-chip").nth(2).click();
    if (f < scrollFrom) await p.mouse.move(900 + 500 * Math.sin(f / 35), 520 + 220 * Math.cos(f / 50));
  }
  const k = Math.min(1, Math.max(0, (f - scrollFrom) / Math.max(1, frames - scrollFrom - 25)));
  await p.evaluate((y) => { window.__sc.scrollTop = y; }, total * (k * k * (3 - 2 * k)));
  await step(1000 / 30);
  // a paused clock can leave the screenshot waiting for a frame that never comes: nudge time on
  const shot = p.screenshot({ path: `${out}/${String(f).padStart(4, "0")}.jpg`, type: "jpeg", quality: 90, timeout: 120000 });
  let done = false; void shot.then(() => { done = true; });
  while (!done) { await Promise.race([shot, new Promise((r) => setTimeout(r, 1500))]); if (!done) await step(4); }
}
console.log("frames", frames, "scroll", total, "chips", chips);
await browser.close();
