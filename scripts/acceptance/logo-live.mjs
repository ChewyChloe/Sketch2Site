// Real Logo.dev check (free, no AI): the publishable key the owner configured, real logos, through
// the real local server and the app. Places a logo in a 240×120 frame, builds the site without AI,
// checks the logo is shown whole in its drawn shape with the credit line, and exports the React
// project. Usage: LOGO_DEV_PUBLISHABLE_KEY=pk_... node scripts/acceptance/logo-live.mjs <outdir>
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
const out = process.argv[2] ?? "outputs/logo-live";
mkdirSync(out, { recursive: true });
if (!/^pk_/.test(process.env.LOGO_DEV_PUBLISHABLE_KEY ?? "")) { console.error("LOGO_DEV_PUBLISHABLE_KEY missing"); process.exit(2); }
const env = { ...process.env, NODE_USE_ENV_PROXY: "1" };
const log = (await import("node:fs")).openSync(join(out, "servers.log"), "a");
const api = spawn("npx", ["tsx", "server/index.ts"], { env, stdio: ["ignore", log, log], detached: true });
const web = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], { env: { ...env, SKETCH_API_PORT: "8787" }, stdio: ["ignore", log, log], detached: true });
const stop = () => { for (const p of [api, web]) try { process.kill(-p.pid); } catch {} };
process.on("exit", stop);
const wait = async (url) => { for (let i = 0; i < 120; i++) { try { const r = await fetch(url); if (r.status < 500) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error("not up: " + url); };
let page;
const report = { at: new Date().toISOString(), steps: [] };
const step = (name, ok, detail = "") => { report.steps.push({ name, ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : "")); };
try {
  await wait("http://127.0.0.1:8787/api/generation/ready");
  await wait("http://127.0.0.1:5173/");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const node = (n, type, x, y, w, h, content, extra = {}) => ({ id: id(n), type, x, y, width: w, height: h, content, effects: [], parentId: null, assetId: null, zIndex: n, ...extra });
  const draft = { schemaVersion: 1, constraints: [], metadata: { name: "合作夥伴", width: 1440, height: 1200, layoutMode: "keep" }, nodes: [
    node(1, "heading", 80, 60, 800, 90, "我們的合作夥伴"), node(2, "image", 80, 200, 240, 120, "合作夥伴標誌", { assetId: "/assets/workspace.svg" }),
    node(3, "image", 360, 200, 240, 120, "第二個標誌", { assetId: "/assets/workspace.svg" }), node(4, "text", 80, 380, 600, 60, "感謝這些品牌一起支持社區活動。") ] };
  await page.goto("http://127.0.0.1:5173/?draft");
  await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor();
  await page.evaluate((d) => new Promise((res) => { const r = indexedDB.open("sketch2site", 3); r.onsuccess = () => { const tx = r.result.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(d, "current"); tx.oncomplete = () => { r.result.close(); res(); }; }; }), draft);
  await page.reload();
  await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor();
  const place = async (alt, domain) => {
    await page.locator('[data-testid="canvas-node"].image').filter({ has: page.locator(`[aria-label^="${alt}"]`) }).first().click();
    await page.getByRole("button", { name: /^(找圖片|換圖片)$/ }).click();
    const picker = page.getByRole("dialog", { name: "找圖片" });
    await picker.getByRole("tab", { name: "品牌標誌" }).click();
    const box = picker.getByLabel(/品牌名稱或網域|品牌網域/);
    await box.fill(domain);
    await picker.getByRole("button", { name: "查詢" }).click();
    await page.waitForTimeout(2500);
    await picker.screenshot({ path: join(out, `picker-${domain}.png`) });
    return picker;
  };
  // A domain with no real logo: refused, never a monogram.
  let picker = await place("合作夥伴標誌", "no-such-brand-xq93k2.com");
  step("no real logo → refused (fallback=404, no monogram)", (await picker.textContent()).includes("沒有這個品牌的真正標誌"));
  await picker.getByLabel(/品牌名稱或網域|品牌網域/).fill("starbucks.com");
  await picker.getByRole("button", { name: "查詢" }).click();
  await picker.getByRole("button", { name: /使用 .* 的標誌/ }).first().waitFor();
  await picker.getByRole("button", { name: /使用 .* 的標誌/ }).first().click();
  await page.waitForTimeout(1500);
  const src = await page.locator('[data-testid="canvas-node"].image img[src^="https://img.logo.dev/starbucks.com"]').first().getAttribute("src").catch(() => null);
  step("real logo placed on the canvas from img.logo.dev with fallback=404", !!src && src.includes("fallback=404"), src ? src.replace(/token=pk_[^&]+/, "token=pk_…") : "");
  // Brand name search (needs the secret key on this server; skipped when it is not there).
  picker = await place("第二個標誌", "notion.so");
  await picker.getByRole("button", { name: /使用 .* 的標誌/ }).first().waitFor();
  await picker.getByRole("button", { name: /使用 .* 的標誌/ }).first().click();
  await page.waitForTimeout(1000);
  await page.getByTestId("canvas").screenshot({ path: join(out, "canvas.png") });
  // Kept after a reload (saved with the draft).
  await page.keyboard.press("Control+s"); await page.waitForTimeout(800);
  await page.reload(); await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor();
  step("logos kept after reload", await page.locator('[data-testid="canvas-node"].image img[src^="https://img.logo.dev/"]').count() === 2);
  // The site, built without AI.
  await page.getByRole("button", { name: "生成網站", exact: true }).click();
  const cand = page.getByRole("main", { name: "生成候選預覽" });
  await cand.waitFor();
  await cand.getByRole("button", { name: "使用此版本", exact: true }).click();
  await cand.waitFor({ state: "hidden" });
  const site = page.getByTestId("preview-frame").locator(".rendered-page").first();
  const logo = site.locator('img[src^="https://img.logo.dev/starbucks.com"]');
  await logo.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
  const m = await logo.evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, fit: getComputedStyle(e).objectFit, natural: e.naturalWidth, loaded: e.complete && e.naturalWidth > 0 }; });
  step("site: logo loaded, drawn 2:1 frame kept, shown whole (contain)", m.loaded && Math.abs(m.w / m.h - 2) < 0.05 && m.fit === "contain", JSON.stringify(m));
  const credit = await site.locator(".page-credits").textContent().catch(() => "");
  step("site: 'Logos provided by Logo.dev' credit", (credit ?? "").includes("Logos provided by Logo.dev"));
  const tint = await logo.evaluate((e) => getComputedStyle(e).filter);
  step("site: logo keeps its own colours (no theme filter)", tint === "none", tint);
  await page.getByTestId("preview-frame").screenshot({ path: join(out, "site.png") });
  // React export.
  const dl = page.waitForEvent("download");
  if (!(await page.getByRole("button", { name: "匯出 React 專案", exact: true }).isVisible())) await page.locator(".workbench-menu > summary").filter({ hasText: "頁面" }).click();
  await page.getByRole("button", { name: "匯出 React 專案", exact: true }).click();
  const anyway = page.getByRole("dialog", { name: "上線前檢查" }).getByRole("button", { name: "仍要匯出" });
  if (await anyway.isVisible({ timeout: 1500 }).catch(() => false)) await anyway.click();
  const file = await dl;
  const zip = join(out, "site.zip"); await file.saveAs(zip);
  execFileSync("python3", ["-c", "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", zip, join(out, "export")]);
  const creditsMd = readFileSync(join(out, "export", "CREDITS.md"), "utf8");
  const pageJson = readFileSync(join(out, "export", "src", "page.json"), "utf8");
  step("export: CREDITS.md names Logo.dev and the brand", creditsMd.includes("Logos provided by Logo.dev") && creditsMd.includes("starbucks.com"));
  step("export: page.json keeps the logo ref and its credit (hotlinked, not copied)", pageJson.includes('"logo:starbucks.com"') && pageJson.includes("img.logo.dev/starbucks.com"));
  await browser.close();
} catch (e) { step("run", false, String(e).slice(0, 600)); await page?.screenshot({ path: join(out, "failure.png") }).catch(() => {}); }
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1).replace(/token=pk_[A-Za-z0-9_-]+/g, "token=pk_…"));
stop(); process.exit(report.steps.every((s) => s.ok) ? 0 : 1);
