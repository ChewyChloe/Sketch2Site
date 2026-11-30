import { test, expect, type Page } from "@playwright/test";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { exportSite, openPanel, pageAction, viewAction } from "./helpers/workbench";

// P6 acceptance (2026-11-29): one person's whole path, from an empty draft to a three-page site
// and its React export. No paid AI call: the site is built by the local layout (no AI), 圈選生成
// goes through the local server's labelled Mock planner, and AI 修改 / notes get an answer in the
// shape the real rewrite returns. Screenshots land in test-results/p6-*.png.
const run = promisify(execFile);
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/p6-${name}.png` });
type N = { id: string; type: string; content?: string; children?: N[] };
const has = (n: N, x: string): boolean => n.id === x || (n.children ?? []).some((c) => has(c, x));

test("P6: empty draft → three pages → AI edits → site editing → preview → export", async ({ page, context }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  // AI is "on" for the buttons; each request decides: off for building (local layout), the local
  // server for 圈選生成, a rewrite-shaped answer for AI 修改.
  let ai: "off" | "server" = "server";
  const rewrites: { notes: { nodeId: string; note: string }[] }[] = [];
  await page.route(/\/api\/generation\/status$/, (r) => ai === "off" ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }) : r.fallback());
  await page.route(/\/api\/generation\/rewrite$/, async (r) => {
    const req = JSON.parse(r.request().postData() ?? "{}");
    rewrites.push(req);
    const ids = [...new Set(req.notes.map((n: { nodeId: string }) => req.page.sections.concat(...(req.page.subpages ?? []).map((p: { sections: N[] }) => p.sections)).find((s: N) => has(s, n.nodeId)).id))];
    const all: N[] = req.page.sections.concat(...(req.page.subpages ?? []).map((p: { sections: N[] }) => p.sections));
    const sections = ids.map((id) => {
      const s: N = structuredClone(all.find((x) => x.id === id)!);
      const walk = (n: N) => { if (n.type === "heading" && req.notes.some((x: { nodeId: string }) => has(n, x.nodeId) || n.id === x.nodeId || has(s, x.nodeId))) n.content = req.notes[0].note.includes("溫暖") ? "山腰上，慢慢喝一杯手沖" : "山腰上的一杯手沖"; n.children?.forEach(walk); };
      walk(s);
      return s;
    });
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ requestId: req.requestId, sections, notes: req.notes.map((n: { n: number }) => ({ n: n.n, summary: "標題改得更有溫度" })) }) });
  });

  // 1. An empty draft.
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await expect(page.getByTestId("canvas-node")).toHaveCount(0);
  await shot(page, "01-empty-draft");

  // 2. First block, then 圈選生成 in the empty room below it (local server, Mock planner).
  await page.getByRole("button", { name: "新增區塊：首屏介紹" }).click();
  await page.getByRole("button", { name: /^圈選生成/ }).click();
  const canvas = page.getByTestId("canvas");
  const cb = (await canvas.boundingBox())!, s = cb.width / 1440;
  const at = (x: number, y: number) => [cb.x + x * s, cb.y + y * s] as const;
  await page.mouse.move(...at(100, 430));
  await page.mouse.down();
  for (const p of [[1300, 430], [1300, 760], [100, 760], [110, 450]] as const) await page.mouse.move(...at(p[0], p[1]), { steps: 4 });
  await page.mouse.up();
  await page.getByRole("textbox", { name: "這裡想放什麼？" }).fill("放一段介紹和一張咖啡照片");
  await page.getByRole("button", { name: "立即生成" }).click();
  const region = page.getByRole("dialog", { name: "圈選生成預覽" });
  await expect(region).toBeVisible();
  await shot(page, "02-region-preview");
  await region.getByRole("button", { name: "套用", exact: true }).click();
  await expect(region).toHaveCount(0);
  await page.keyboard.press("Escape");

  // 3. Three pages of blocks.
  for (const b of ["三欄特色", "圖片展示"]) await page.getByRole("button", { name: "新增區塊：" + b }).click();
  await page.getByRole("button", { name: "＋ 新增頁面" }).click();
  for (const b of ["價目表", "常見問題"]) await page.getByRole("button", { name: "新增區塊：" + b }).click();
  await page.getByRole("button", { name: "＋ 新增頁面" }).click();
  for (const b of ["數字證明", "行動呼籲"]) await page.getByRole("button", { name: "新增區塊：" + b }).click();
  await expect(page.getByRole("tab", { name: "第 3 頁" })).toBeVisible();
  await page.getByRole("tab", { name: "首頁" }).click();
  await shot(page, "03-draft-three-pages");

  // 4. AI 修改 on the draft canvas: the title, reviewed, then applied as one step.
  const title = page.locator('[data-testid="canvas-node"].heading').first();
  const titleBefore = (await title.getAttribute("aria-label"))!;
  await title.click();
  await page.getByRole("button", { name: "AI 修改" }).click();
  const edit = page.getByRole("dialog", { name: "AI 修改" });
  await edit.getByLabel("想怎麼改").fill("標題更有山上咖啡館的溫度");
  await edit.getByRole("button", { name: "送出" }).click();
  await expect(edit.getByLabel("修改結果")).toContainText("會改");
  await expect(title).toHaveAttribute("aria-label", titleBefore);
  await shot(page, "04-draft-ai-result");
  await edit.getByLabel("修改結果").getByRole("button", { name: "套用" }).click();
  await expect(title).toContainText("山腰上的一杯手沖");
  await shot(page, "05-draft-ai-applied");
  await page.keyboard.press("Escape");

  // 5. Brand: main colour.
  await page.getByRole("button", { name: "品牌", exact: true }).click();
  const kit = page.getByRole("dialog", { name: "品牌模板設定" });
  await kit.getByRole("button", { name: /^主色用 / }).nth(1).click();
  await shot(page, "06-brand");
  await page.keyboard.press("Escape");
  if (await kit.isVisible()) await page.getByRole("button", { name: "品牌", exact: true }).click();

  // 6. Build the site (local layout, keep composition): candidates side by side, pick one.
  const draftHero = await page.evaluate(() => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-testid="canvas-node"]')];
    const img = els.find((e) => e.classList.contains("image")), head = els.find((e) => e.classList.contains("heading"));
    return { imageRight: img && head ? img.getBoundingClientRect().left > head.getBoundingClientRect().left : null };
  });
  ai = "off";
  await page.getByRole("button", { name: "生成網站", exact: true }).click();
  const candidate = page.getByRole("main", { name: "生成候選預覽" });
  await expect(candidate).toBeVisible();
  await page.getByRole("button", { name: "並排比較" }).click();
  await shot(page, "07-candidates-side-by-side");
  const side = page.getByRole("dialog", { name: "並排比較三個方向" });
  await side.getByRole("button", { name: "選這個方向" }).first().click();
  await candidate.getByRole("button", { name: "使用此版本", exact: true }).click();
  await expect(candidate).toHaveCount(0);
  ai = "server";
  const frame = page.getByTestId("preview-frame");
  // The draft's composition is kept: the hero picture stays on the same side.
  const hero = frame.locator(".page-section").first();
  const siteHero = await hero.evaluate((el) => {
    const img = el.querySelector<HTMLElement>(".page-image"), head = el.querySelector<HTMLElement>(".page-heading");
    return { imageRight: img && head ? img.getBoundingClientRect().left > head.getBoundingClientRect().left : null };
  });
  expect(siteHero.imageRight).toBe(draftHero.imageRight);
  await expect(frame.getByText("山腰上的一杯手沖").first()).toBeVisible();
  await shot(page, "08-site");

  // 7. Site editing: copy, add, spacing, Alt measure, motion, lock.
  const cards = frame.locator(".role-features .page-card");
  await expect(cards.first()).toBeVisible();
  const nCards = await cards.count();
  await cards.first().click({ position: { x: 6, y: 6 } }); // the card itself, not the words inside it
  const bar = page.getByRole("toolbar", { name: "直接修改這個元件" });
  await bar.getByRole("button", { name: "複製", exact: true }).click();
  await expect(cards).toHaveCount(nCards + 1);
  await bar.getByRole("button", { name: "新增", exact: true }).click();
  await page.getByRole("menuitem", { name: "標題" }).click();
  await expect(frame.getByRole("heading", { name: "新的標題" })).toBeVisible();
  await cards.first().click({ position: { x: 6, y: 6 } });
  await openPanel(page, "屬性");
  const spacing = page.locator(".section-spacing");
  await spacing.locator("summary").click();
  await spacing.getByRole("group", { name: "內容寬度" }).getByRole("button", { name: "窄" }).click();
  const pad = spacing.getByRole("slider", { name: "上下留白" });
  await pad.focus();
  await pad.fill("120");
  await pad.press("ArrowRight");
  const features = frame.locator(".page-section.role-features").first();
  await expect.poll(() => features.evaluate((el) => getComputedStyle(el).paddingTop)).toBe("128px");
  const narrow = await features.evaluate((el) => (el.querySelector(".page-container") as HTMLElement).getBoundingClientRect().width);
  const box1 = (await cards.first().boundingBox())!, box2 = (await cards.nth(1).boundingBox())!;
  await page.keyboard.down("Alt");
  await page.mouse.move(box2.x + box2.width / 2, box2.y + 10);
  await expect(page.locator(".site-measure text").first()).toBeVisible();
  await shot(page, "09-site-spacing-measure");
  await page.keyboard.up("Alt");
  void box1;
  await openPanel(page, "動畫");
  await page.getByRole("button", { name: "淡入", exact: true }).first().click();
  await expect(cards.first()).toHaveAttribute("data-effects", /fade/);
  await openPanel(page, "屬性");
  await page.getByRole("group", { name: "鎖定這一區" }).getByRole("button", { name: "版面" }).click();
  await expect(page.getByRole("group", { name: "鎖定這一區" }).getByRole("button", { name: "版面" })).toHaveAttribute("aria-pressed", "true");

  // 8. Theme CSS does not override the person's choices.
  await viewAction(page, "海洋");
  await expect.poll(() => features.evaluate((el) => getComputedStyle(el).paddingTop)).toBe("128px");
  expect(await features.evaluate((el) => (el.querySelector(".page-container") as HTMLElement).getBoundingClientRect().width)).toBeCloseTo(narrow, 0);
  await shot(page, "10-site-theme-kept-choices");

  // 9. AI note on the site, then a box selection edited together.
  const siteTitle = frame.locator(".page-section").first().locator(".page-heading").first();
  await siteTitle.click();
  await page.getByRole("button", { name: /說說這個標題/ }).click();
  const bubble = page.getByRole("dialog", { name: /註解：修改這個/ });
  await bubble.getByLabel("想怎麼改這個元件").fill("讓標題更溫暖");
  await bubble.getByRole("button", { name: "改", exact: true }).click();
  const tray = page.getByRole("region", { name: "待送出的修改" });
  await expect(tray.locator(".note-state").first()).toHaveText("可套用");
  await shot(page, "11-site-ai-note-result");
  await tray.getByRole("button", { name: /套用/ }).click();
  const compare = page.getByRole("dialog", { name: "AI 改了這些地方" });
  if (await compare.isVisible({ timeout: 3000 }).catch(() => false)) {
    await shot(page, "12-site-ai-compare");
    await compare.getByRole("button", { name: "關閉比較" }).click();
  }
  await expect(siteTitle).toContainText("山腰上，慢慢喝一杯手沖");

  // 10. Versions: save, change, restore.
  await pageAction(page, "版本紀錄");
  const versions = page.getByRole("dialog", { name: "網站版本" });
  // The AI change was saved as a version on its own; saving the same site again is not repeated.
  await expect(versions.getByRole("list", { name: "版本時間軸" }).getByRole("listitem").first()).toContainText("修改「");
  await versions.getByLabel("版本名稱").fill("驗收版");
  await versions.getByRole("button", { name: "存成新版本" }).click();
  await expect(versions.getByRole("status")).toContainText("和最新的版本一樣");
  await shot(page, "12b-versions");
  await versions.getByRole("button", { name: "關閉版本" }).click();
  await frame.getByRole("heading", { name: "新的標題" }).click();
  await bar.getByRole("button", { name: "刪除", exact: true }).click();
  // The section's layout is locked (step 7): the delete is refused and says why.
  await expect(page.getByRole("alert").filter({ hasText: "這一區已鎖定" })).toBeVisible();
  await expect(frame.getByRole("heading", { name: "新的標題" })).toHaveCount(1);
  await openPanel(page, "屬性");
  await page.getByRole("group", { name: "鎖定這一區" }).getByRole("button", { name: "版面" }).click();
  await frame.getByRole("heading", { name: "新的標題" }).click();
  await bar.getByRole("button", { name: "刪除", exact: true }).click();
  await expect(frame.getByRole("heading", { name: "新的標題" })).toHaveCount(0);
  await pageAction(page, "版本紀錄");
  const items = versions.getByRole("list", { name: "版本時間軸" }).getByRole("listitem");
  await items.first().getByRole("button", { name: "預覽", exact: true }).click();
  await versions.getByRole("button", { name: "還原這一版" }).click();
  await expect(frame.getByRole("heading", { name: "新的標題" })).toBeVisible();

  // 11. Switching 草稿 / 網站 keeps everything, regenerates nothing.
  // Text of the site, without the transient picture-loading caption.
  const siteText = async () => (await frame.locator(".rendered-page").first().innerText()).split("\n").filter((l) => l !== "正在載入圖片…").join("\n");
  const before = await siteText();
  const calls: string[] = [];
  page.on("request", (r) => { if (/\/api\/generation\/(generate|rewrite|region|refine)/.test(r.url())) calls.push(r.url()); });
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  // The site's AI edit reached the draft. Since 2026-12-01 a version restore brings back that
  // version's draft too (the owner asked for site and draft to stay one), so the restored heading is
  // in the draft again.
  await expect(page.locator('[data-testid="canvas-node"]').filter({ hasText: "新的標題" }).first()).toBeVisible();
  await expect(page.locator('[data-testid="canvas-node"]').filter({ hasText: "山腰上，慢慢喝一杯手沖" }).first()).toBeVisible();
  await shot(page, "13-draft-after-site-edits");
  await page.getByRole("button", { name: "網站", exact: true }).click();
  await expect.poll(siteText).toBe(before);
  expect(calls).toEqual([]);

  // 12. 預覽 at desktop, tablet and phone: the site alone, nothing wider than the screen.
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await expect(page.getByRole("main", { name: "網站預覽" })).toBeVisible();
  // No editor marks (lock outlines, selection, hover) on the site alone.
  expect(await frame.locator(".page-section").evaluateAll((els) => els.filter((e) => getComputedStyle(e).outlineStyle !== "none").length)).toBe(0);
  const previewSections = await frame.locator(".page-section").evaluateAll((els) => els.map((e) => [Math.round(e.getBoundingClientRect().height), (e.querySelector("h1,h2,h3")?.textContent ?? "").trim()]));
  for (const [w, h, name] of [[1440, 900, "desktop"], [834, 1112, "tablet"], [390, 844, "phone"]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await shot(page, `14-preview-${name}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // 13. React export: installs, builds, and shows the same sections as the preview.
  await page.getByRole("button", { name: "網站", exact: true }).click();
  const download = page.waitForEvent("download");
  await exportSite(page);
  const file = await download;
  const dir = await mkdtemp(join(tmpdir(), "p6-export-")), archive = join(dir, "site.zip"), project = join(dir, "site");
  await file.saveAs(archive);
  await run("python3", ["-c", "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", archive, project]);
  expect(await readFile(join(project, "package.json"), "utf8")).not.toContain("openai");
  await run("npm", ["ci", "--ignore-scripts", "--cache", "/workspace/.npm-cache"], { cwd: project, timeout: 180000, maxBuffer: 1024 * 1024 });
  await run("npm", ["run", "build"], { cwd: project, timeout: 120000, maxBuffer: 1024 * 1024 });
  const port = await new Promise<number>((res, rej) => { const s = createServer(); s.once("error", rej); s.listen(0, "127.0.0.1", () => { const a = s.address(); if (!a || typeof a === "string") return rej(new Error("port")); s.close(() => res(a.port)); }); });
  const server = spawn("npm", ["run", "preview", "--", "--port", String(port), "--strictPort"], { cwd: project, stdio: "ignore", detached: true });
  try {
    await expect.poll(async () => { try { return (await fetch(`http://127.0.0.1:${port}`)).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
    const site = await context.newPage();
    await site.setViewportSize({ width: 1440, height: 900 });
    await site.emulateMedia({ reducedMotion: "reduce" });
    await site.goto(`http://127.0.0.1:${port}`);
    await expect(site.locator(".page-section").first()).toBeVisible();
    await site.waitForTimeout(800);
    const exported = await site.locator(".page-section").evaluateAll((els) => els.map((e) => [Math.round(e.getBoundingClientRect().height), (e.querySelector("h1,h2,h3")?.textContent ?? "").trim()]));
    expect(exported.map((x) => x[1])).toEqual(previewSections.map((x) => x[1]));
    exported.forEach((x, i) => expect(Math.abs((x[0] as number) - (previewSections[i][0] as number))).toBeLessThanOrEqual(Math.max(24, (previewSections[i][0] as number) * 0.06)));
    await site.screenshot({ path: "test-results/p6-15-export-desktop.png" });
    await site.setViewportSize({ width: 390, height: 844 });
    await site.waitForTimeout(400);
    expect(await site.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await site.screenshot({ path: "test-results/p6-16-export-phone.png" });
  } finally {
    try { process.kill(-server.pid!); } catch { /* already gone */ }
  }
  console.log("P6 rewrites:", rewrites.length, "paid calls: 0");
});
