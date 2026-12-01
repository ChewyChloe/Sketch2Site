// Full-page screenshots of generated sites, as the owner sees them in 預覽 (desktop and phone).
//   node scripts/design/view.mjs <base-url> <out-dir> <project.sketch2site.json> [...]
// Opens each project file as a new project (pictures included), switches to 預覽 and grows the
// window to the page's height. Every /api request is aborted: nothing is paid. Motion is
// reduced so every element shows its final state.
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";

const [base, out, ...files] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const name = basename(file).replace(/\.sketch2site\.json$/, "");
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("dialog", (d) => d.accept());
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
    // The site scrolls inside the preview: make the window as tall as the page, then shoot it all.
    const h = await page.evaluate(() => { const r = document.querySelector(".rendered-page"); const top = r?.getBoundingClientRect().top ?? 0; return Math.ceil(top + (r?.scrollHeight ?? 1000) + 40); });
    await page.setViewportSize({ width, height: Math.min(h, 12000) });
    await page.waitForTimeout(1200);
    const shot = `${out}/${name}-${width}.png`;
    await page.screenshot({ path: shot, fullPage: true });
    console.log(shot, h);
    await context.close();
  }
}
await browser.close();
