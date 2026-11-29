import { test, expect, type Page } from "@playwright/test";
import fixture from "./fixtures/rewrite-walkthrough.json" with { type: "json" };
// Replays a real AI answer (saved from the 2026-11-28 walkthrough, no new AI call): the note asked
// for three pictures side by side; the theme's mosaic gallery used to win and showed one large and
// two small. The asked-for arrangement is now explicit, and the drawn page is checked before the
// change counts as done.

async function openSite(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/ready$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true }) }));
  await page.route(/\/api\/generation\/status$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true, csrfToken: "a".repeat(64) }) }));
  await page.route(/\/api\/generation\/rewrite$/, async (r) => {
    const req = JSON.parse(r.request().postData() ?? "{}");
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ requestId: req.requestId, sections: [fixture.aiSection], notes: [{ n: req.notes[0].n, summary: fixture.summary }] }) });
  });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.evaluate((pageSpec) => new Promise<void>((res, rej) => {
    const r = indexedDB.open("sketch2site", 3);
    r.onsuccess = () => {
      const tx = r.result.transaction("pages", "readwrite");
      tx.objectStore("pages").put({ projectId: "local-project", schemaVersion: 1, pageSpec, revision: 1, writerSessionId: crypto.randomUUID(), updatedAt: new Date().toISOString() }, "local-project");
      tx.oncomplete = () => { r.result.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
  }), fixture.before);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "網站", exact: true }).click();
  return page.getByTestId("preview-frame");
}

async function askThreeSideBySide(page: Page, frame: import("@playwright/test").Locator) {
  await frame.getByRole("heading", { name: "山腰的日常" }).click();
  await page.getByRole("button", { name: /說說這個標題/ }).click();
  const bubble = page.getByRole("dialog", { name: /註解：修改這個/ });
  await bubble.getByLabel("想怎麼改這個元件").fill(fixture.note);
  await bubble.getByRole("button", { name: "改", exact: true }).click();
  const tray = page.getByRole("region", { name: "待送出的修改" });
  await expect(tray.getByText("可以改 1 / 1 則")).toBeVisible();
  await expect(tray.locator(".note-state")).toHaveText("可套用");
  await tray.screenshot({ path: "test-results/note-results-tray.png" });
  await tray.getByRole("button", { name: "套用 1 則" }).click();
}

test("an AI note asking for three side by side shows three side by side, above the theme", async ({ page }) => {
  test.setTimeout(60_000);
  const frame = await openSite(page, 1440);
  const gallery = frame.locator(".role-gallery").first();
  // Before: the mosaic gallery theme (one large, two small).
  await expect(frame.locator(".rendered-page").first()).toHaveAttribute("data-gallery", "mosaic");
  await askThreeSideBySide(page, frame);
  await expect(page.getByRole("dialog", { name: "AI 改了這些地方" })).toBeVisible();
  await page.getByRole("dialog", { name: "AI 改了這些地方" }).getByRole("button", { name: "關閉比較" }).click();
  const grid = gallery.locator("[data-section-arrangement='grid']");
  await expect(grid).toBeVisible();
  const boxes = await grid.locator(":scope > .page-node").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }));
  expect(boxes).toHaveLength(3);
  expect(new Set(boxes.map((b) => b[1])).size).toBe(1);
  expect(new Set(boxes.map((b) => b[0])).size).toBe(3);
  expect(Math.max(...boxes.map((b) => b[2])) - Math.min(...boxes.map((b) => b[2]))).toBeLessThan(3);
  await expect(frame.getByRole("heading", { name: "山上咖啡館的暖心日常" })).toBeVisible();
  await gallery.screenshot({ path: "test-results/note-layout-after.png" });
  if (process.env.PROBE) console.log(JSON.stringify(await grid.evaluate((g) => ({ cols: getComputedStyle(g).gridTemplateColumns, kids: [...g.children].map((k) => { const s = getComputedStyle(k); return [k.className.slice(0, 40), Math.round(k.getBoundingClientRect().width), s.width, s.maxWidth, s.justifySelf, s.marginInline]; }), inner: [...g.querySelectorAll(".page-image")].map((k) => { const s = getComputedStyle(k); return [Math.round(k.getBoundingClientRect().width), s.width, s.maxWidth, s.marginInline]; }) }))));
});

test("a locked layout is not changed, and the result says so instead of claiming it", async ({ page }) => {
  test.setTimeout(60_000);
  const locked = structuredClone(fixture.before);
  const g = locked.sections.find((s: { role?: string }) => s.role === "gallery") as { lock?: Record<string, boolean> };
  g.lock = { layout: true };
  fixture.before = locked;
  const frame = await openSite(page, 1440);
  await frame.getByRole("heading", { name: "山腰的日常" }).click();
  await page.getByRole("button", { name: /說說這個標題/ }).click();
  const bubble = page.getByRole("dialog", { name: /註解：修改這個/ });
  await bubble.getByLabel("想怎麼改這個元件").fill(fixture.note);
  await bubble.getByRole("button", { name: "改", exact: true }).click();
  const tray = page.getByRole("region", { name: "待送出的修改" });
  await expect(tray).toContainText("但排列沒改：這一區的排版已鎖定");
});
