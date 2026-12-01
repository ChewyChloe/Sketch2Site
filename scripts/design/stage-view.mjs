// Shows the 3D scenes working: opens project files in 預覽 with motion allowed, scrolls to the
// staged section, moves the pointer across it and takes two screenshots plus a short video.
//   node scripts/design/stage-view.mjs <base-url> <out-dir> <project.sketch2site.json> [...]
// Every /api request is aborted: nothing is paid.
import { chromium } from "playwright";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { basename } from "node:path";

const [base, out, ...files] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const name = basename(file).replace(/\.sketch2site\.json$/, "");
  const stage = JSON.parse(text).page?.extras?.stage;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: out, size: { width: 1440, height: 900 } } });
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.route("**/api/**", (r) => r.abort());
  await page.goto(base + "/?draft");
  await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor({ timeout: 20000 }).catch(() => {});
  const openSite = async () => { await page.getByRole("button", { name: "Sketch2Site 首頁" }).click(); await page.getByRole("button", { name: "開啟網站工作區", exact: true }).click(); };
  await openSite();
  const reloaded = page.waitForEvent("load");
  await page.getByLabel("開啟專案檔").setInputFiles({ name: name + ".sketch2site.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await reloaded;
  await openSite();
  await page.waitForFunction(() => document.querySelector('[data-testid="page-save-status"]')?.textContent === "已儲存", null, { timeout: 20000 });
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await page.waitForTimeout(1500);
  const holder = page.locator(".page-stage").first();
  await holder.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  const live = await page.evaluate(() => ({ live: !!document.querySelector(".page-stage.is-live"), canvases: document.querySelectorAll(".stage-canvas").length }));
  const box = await holder.boundingBox();
  if (box) {
    for (let i = 0; i <= 30; i++) await page.mouse.move(box.x + box.width * (0.15 + 0.7 * i / 30), box.y + box.height * (0.3 + 0.4 * Math.sin(i / 5)), { steps: 2 });
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}-a.png` });
  if (box) for (let i = 30; i >= 0; i--) await page.mouse.move(box.x + box.width * (0.15 + 0.7 * i / 30), box.y + box.height * 0.6, { steps: 2 });
  await page.mouse.wheel(0, 300); await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${name}-b.png` });
  console.log(name, JSON.stringify(stage), JSON.stringify(live));
  const video = page.video();
  await context.close();
  if (video) renameSync(await video.path(), `${out}/${name}.webm`);
}
await browser.close();
