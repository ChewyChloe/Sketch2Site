import { test, expect, type Page } from "@playwright/test";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:net";
import { openWebsiteWorkspace } from "./helpers/workbench";
import { exportSite } from "./helpers/workbench";

const run = promisify(execFile);
// Stage 1–2 (2026-12-01): a site with design tokens is drawn from them alone; sections can
// override the site; a site without tokens keeps the older looks; the export renders the same.
const brutalist = "docs/research/stage2/sites/3-neo-brutalist.json";

async function openSite(page: Page, file: string) {
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await openWebsiteWorkspace(page);
  await page.getByLabel("載入頁面檔案").setInputFiles(file);
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
}
const measure = (root: import("@playwright/test").Locator) =>
  root.evaluate((el) => {
    const h1 = el.querySelector("h1")!, card = el.querySelector(".role-features .page-card") ?? el.querySelector(".page-card")!;
    const pricing = el.querySelector(".page-section.role-pricing")!, features = el.querySelector(".page-section.role-features")!;
    return {
      design: el.hasAttribute("data-design"), theme: el.getAttribute("data-theme"), adScale: el.getAttribute("data-ad-scale"),
      h1: parseFloat(getComputedStyle(h1).fontSize), cardBorder: getComputedStyle(card).borderTopWidth, cardShadow: getComputedStyle(card).boxShadow,
      paper: getComputedStyle(el).backgroundColor, pricingPaper: getComputedStyle(pricing).backgroundColor, featuresPaper: getComputedStyle(features).backgroundColor,
    };
  });

test("a site with design tokens is drawn from them; a section overrides only itself", async ({ page }) => {
  await openSite(page, brutalist);
  const m = await measure(page.getByTestId("preview-frame").locator(".rendered-page").first());
  expect(m.design).toBe(true);
  // None of the older looks reach it.
  expect(m.theme).toBeNull();
  expect(m.adScale).toBeNull();
  // Tokens: huge type (scale 1.6), 4px borders with a hard shadow, its own paper.
  expect(m.h1).toBeGreaterThan(70);
  expect(m.cardBorder).toBe("4px");
  expect(m.cardShadow).toContain("8px 8px 0px");
  expect(m.paper).toBe("rgb(255, 254, 247)");
  // The pricing section's own paper (a section token); the next section is back to the site's.
  expect(m.pricingPaper).toBe("rgb(198, 255, 0)");
  expect(m.featuresPaper).not.toBe("rgb(198, 255, 0)");
});

test("a site without design tokens keeps its older look", async ({ page }) => {
  await openSite(page, "docs/research/stage2/sites/0-base.json");
  const root = page.getByTestId("preview-frame").locator(".rendered-page").first();
  await expect(root).not.toHaveAttribute("data-design", "");
  expect(await root.getAttribute("data-theme")).not.toBeNull();
});

test("the exported React project renders the tokens the same way", async ({ page, context }) => {
  test.setTimeout(240000);
  await openSite(page, brutalist);
  const inApp = await measure(page.getByTestId("preview-frame").locator(".rendered-page").first());
  const download = page.waitForEvent("download");
  await exportSite(page);
  const file = await download;
  const directory = await mkdtemp(join(tmpdir(), "sketch-tokens-")), archive = join(directory, "site.zip"), project = join(directory, "project");
  await file.saveAs(archive);
  await run("python3", ["-c", "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", archive, project]);
  expect(await readFile(join(project, "src/designTokens.css"), "utf8")).toContain("[data-design]");
  await run("npm", ["ci", "--ignore-scripts", "--cache", "/workspace/.npm-cache"], { cwd: project, timeout: 120000, maxBuffer: 1024 * 1024 });
  await run("npm", ["run", "build"], { cwd: project, timeout: 90000, maxBuffer: 1024 * 1024 });
  const port = await new Promise<number>((resolve, reject) => { const s = createServer(); s.once("error", reject); s.listen(0, "127.0.0.1", () => { const a = s.address(); if (!a || typeof a === "string") return reject(new Error("no port")); s.close(() => resolve(a.port)); }); });
  const service = spawn("npm", ["run", "preview", "--", "--port", String(port), "--strictPort"], { cwd: project, stdio: "ignore", detached: true });
  try {
    await expect.poll(async () => { try { return (await fetch(`http://127.0.0.1:${port}`)).status; } catch { return 0; } }).toBe(200);
    const standalone = await context.newPage();
    await standalone.setViewportSize(page.viewportSize()!);
    await standalone.goto(`http://127.0.0.1:${port}`);
    const exported = await measure(standalone.locator(".rendered-page").first());
    expect(exported.design).toBe(true);
    expect(exported.theme).toBeNull();
    expect(exported.cardBorder).toBe(inApp.cardBorder);
    expect(exported.cardShadow).toBe(inApp.cardShadow);
    expect(exported.paper).toBe(inApp.paper);
    expect(exported.pricingPaper).toBe(inApp.pricingPaper);
    expect(exported.h1).toBeGreaterThan(70);
  } finally {
    try { process.kill(-service.pid!); } catch { /* already stopped */ }
  }
});
