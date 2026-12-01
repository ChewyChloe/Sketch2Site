// Screenshots of a whole-page 3D world: opens a project in 預覽, stops at every section and takes
// a picture (plus one mid-way between sections). No AI, nothing paid.
//   node scripts/design/world-view.mjs <base-url> <out-dir> <project.sketch2site.json> [width height]
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";

const [base, out, file, w = "1440", h = "900"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const name = basename(file).replace(/\.sketch2site\.json$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await (await browser.newContext({ viewport: { width: +w, height: +h } })).newPage();
p.on("dialog", (d) => d.accept());
p.on("pageerror", (e) => console.log("PAGEERROR", e.message));
p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 200)); });
await p.route("**/api/**", (r) => r.abort());
await p.goto(base + "/?draft");
await p.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor({ timeout: 20000 }).catch(() => {});
const openSite = async () => { await p.getByRole("button", { name: "Sketch2Site 首頁" }).click(); await p.getByRole("button", { name: "開啟網站工作區", exact: true }).click(); };
await openSite();
const reloaded = p.waitForEvent("load");
await p.getByLabel("開啟專案檔").setInputFiles({ name: name + ".sketch2site.json", mimeType: "application/json", buffer: readFileSync(file) });
await reloaded;
await openSite();
await p.waitForFunction(() => document.querySelector('[data-testid="page-save-status"]')?.textContent === "已儲存", null, { timeout: 20000 });
await p.getByRole("button", { name: "預覽", exact: true }).click();
await p.waitForSelector('.rendered-page[data-interact="on"]', { timeout: 30000 }).catch(() => console.log("INTERACT NOT ON"));
await p.waitForTimeout(4500);
const count = await p.evaluate(() => [...document.querySelectorAll(".rendered-page .page-section")].filter((s) => !s.parentElement?.closest(".page-section")).length);
await p.screenshot({ path: `${out}/${name}-0.png` });
for (let i = 1; i < count; i++) {
  for (const half of [true, false]) {
    await p.evaluate(([i, half]) => {
      const secs = [...document.querySelectorAll(".rendered-page .page-section")].filter((s) => !s.parentElement?.closest(".page-section"));
      let sc = document.querySelector(".rendered-page"); while (sc && !(sc.scrollHeight > sc.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      sc ??= document.scrollingElement;
      const mid = (s) => { const r = s.getBoundingClientRect(); return r.top + r.height / 2; };
      const view = sc.getBoundingClientRect ? sc.getBoundingClientRect() : { top: 0, height: innerHeight };
      const target = half ? (mid(secs[i - 1]) + mid(secs[i])) / 2 : mid(secs[i]);
      sc.scrollTop += target - (view.top + view.height / 2);
    }, [i, half]);
    await p.waitForTimeout(half ? 900 : 2600);
    await p.screenshot({ path: `${out}/${name}-${i}${half ? "a" : ""}.png` });
  }
}
console.log(name, count, "sections");
await browser.close();
