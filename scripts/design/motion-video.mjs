// A video of each site moving: 預覽 with motion on, a slow scroll from top to bottom with the
// pointer passing over each screen, so custom motions and 3D scenes play. No AI, nothing paid.
//   node scripts/design/motion-video.mjs <base-url> <out-dir> <project.sketch2site.json> [...]
import { chromium } from "playwright";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { basename } from "node:path";
import { execFileSync } from "node:child_process";

const [base, out, ...files] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const name = basename(file).replace(/\.sketch2site\.json$/, "");
  // Recorded from the start in one context (the project lives in this browser's storage); the
  // loading part is cut off afterwards with ffmpeg.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: out, size: { width: 1440, height: 900 } } });
  const t0 = Date.now();
  const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  await p.route("**/api/**", (r) => r.abort());
  await p.goto(base + "/?draft");
  await p.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor({ timeout: 20000 }).catch(() => {});
  const openSite = async () => { await p.getByRole("button", { name: "Sketch2Site 首頁" }).click(); await p.getByRole("button", { name: "開啟網站工作區", exact: true }).click(); };
  await openSite();
  const reloaded = p.waitForEvent("load");
  await p.getByLabel("開啟專案檔").setInputFiles({ name: name + ".sketch2site.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await reloaded;
  await openSite();
  await p.waitForFunction(() => document.querySelector('[data-testid="page-save-status"]')?.textContent === "已儲存", null, { timeout: 20000 });
  // The cut starts just before 預覽 is pressed, so the opening entrance is in the video.
  const start = Math.max(0, (Date.now() - t0) / 1000 - 0.05);
  await p.getByRole("button", { name: "預覽", exact: true }).click();
  await p.waitForTimeout(2500);
  const scroller = await p.evaluateHandle(() => { let s = document.querySelector(".rendered-page"); while (s && !(s.scrollHeight > s.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; return s ?? document.scrollingElement; });
  const total = await scroller.evaluate((s) => s.scrollHeight - s.clientHeight);
  // Linger on the opening (pointer moving over it), then scroll a screen at a time and stop, so
  // each section's entrance plays where a visitor would see it.
  for (let i = 0; i < 90; i++) { await p.mouse.move(300 + 840 * (0.5 + 0.5 * Math.sin(i / 9)), 250 + 400 * (0.5 + 0.5 * Math.cos(i / 13))); await p.waitForTimeout(40); }
  for (let y = 0, i = 0; y < total + 400; y += 12, i++) {
    await scroller.evaluate((s, y) => { s.scrollTop = y; }, y);
    await p.mouse.move(300 + 840 * (0.5 + 0.5 * Math.sin(i / 14)), 300 + 300 * (0.5 + 0.5 * Math.cos(i / 19)));
    await p.waitForTimeout(25);
    if (i % 45 === 44) for (let j = 0; j < 30; j++) { await p.mouse.move(300 + 840 * (0.5 + 0.5 * Math.sin((i + j) / 7)), 300 + 300 * (0.5 + 0.5 * Math.cos((i + j) / 9))); await p.waitForTimeout(40); }
  }
  await p.waitForTimeout(800);
  const v = p.video();
  await ctx.close();
  if (v) renameSync(await v.path(), `${out}/${name}-raw.webm`);
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-ss", start.toFixed(2), "-i", `${out}/${name}-raw.webm`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", `${out}/${name}.mp4`]);
  console.log(name, "video from", start.toFixed(1), "s");
}
await browser.close();
