import { test, expect } from "@playwright/test";
import { buildSite, useTemplate } from "./helpers/workbench";
// 網站 editing: add, copy and delete elements on the responsive site; the draft follows, and
// switching 草稿 / 網站 / 預覽 or reloading loses nothing.
test("add, copy and delete on the site; the draft keeps them; 預覽 shows no tools", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await useTemplate(page, "巷口咖啡小店");
  await buildSite(page);
  await page.getByRole("button", { name: "使用此版本" }).click();
  const frame = page.getByTestId("preview-frame");
  const cards = frame.locator(".role-features .page-card");
  await expect(cards.first()).toBeVisible();
  const before = await cards.count();
  await cards.first().click({ position: { x: 6, y: 6 } }); // the card itself, not the words inside it
  const bar = page.getByRole("toolbar", { name: "直接修改這個元件" });
  await bar.getByRole("button", { name: "複製", exact: true }).click();
  await expect(cards).toHaveCount(before + 1);
  await bar.getByRole("button", { name: "刪除", exact: true }).click();
  await expect(cards).toHaveCount(before);
  await cards.first().click({ position: { x: 6, y: 6 } }); // the card itself, not the words inside it
  await bar.getByRole("button", { name: "新增", exact: true }).click();
  await page.getByRole("menuitem", { name: "標題" }).click();
  await expect(frame.getByRole("heading", { name: "新的標題" })).toBeVisible();
  // A heading added from a card goes below the cards, not into a grid cell.
  expect(await frame.getByRole("heading", { name: "新的標題" }).evaluate((e) => Boolean(e.parentElement?.closest("[data-page-type=grid]")))).toBe(false);
  await frame.screenshot({ path: "test-results/site-edit-nodes.png" });
  // The draft has the new heading too.
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  await expect(page.locator('[data-testid="canvas-node"].heading').filter({ hasText: "新的標題" })).toHaveCount(1);
  // Back on the site, and after a reload: still there, no stale banner.
  await page.getByRole("button", { name: "網站", exact: true }).click();
  await expect(frame.getByRole("heading", { name: "新的標題" })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿");
  await page.getByRole("button", { name: "網站", exact: true }).click();
  await expect(frame.getByRole("heading", { name: "新的標題" })).toBeVisible();
  await expect(page.getByText("草稿有新的變更，網站還沒更新")).toBeHidden();
  // 預覽: the site alone.
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await expect(page.getByRole("main", { name: "網站預覽" })).toBeVisible();
  await expect(page.locator(".visual-tools")).toBeHidden();
  await frame.getByRole("heading", { name: "新的標題" }).click();
  await expect(page.getByRole("toolbar", { name: "直接修改這個元件" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/clean-preview.png" });
});

test("間距與寬度: room, width and alignment change the rendered section, above the theme", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await useTemplate(page, "巷口咖啡小店");
  await buildSite(page);
  await page.getByRole("button", { name: "使用此版本" }).click();
  const frame = page.getByTestId("preview-frame");
  const section = frame.locator(".page-section.role-features").first();
  await section.locator(".page-card").first().click();
  const panel = page.locator(".section-spacing");
  await panel.locator("summary").click();
  const box = async () => section.evaluate((el) => { const s = getComputedStyle(el); return { pad: s.paddingTop, inner: (el.querySelector(".page-container") as HTMLElement).getBoundingClientRect().width, align: s.textAlign }; });
  const before = await box();
  const slider = panel.getByRole("slider", { name: "上下留白" });
  await slider.focus();
  await slider.fill("160");
  await slider.press("ArrowRight");
  await expect.poll(async () => (await box()).pad).toBe("168px");
  await panel.getByRole("group", { name: "內容寬度" }).getByRole("button", { name: "窄" }).click();
  await expect.poll(async () => (await box()).inner).toBeLessThan(before.inner);
  await panel.getByRole("group", { name: "對齊" }).getByRole("button", { name: "置中" }).click();
  await expect.poll(async () => (await box()).align).toBe("center");
  await page.screenshot({ path: "test-results/site-spacing.png" });
  // One undo per change.
  await page.getByRole("button", { name: "撤銷修改", exact: true }).click();
  await expect.poll(async () => (await box()).align).toBe(before.align);
});

test("Alt shows the room between the selected element and the one under the pointer", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await useTemplate(page, "巷口咖啡小店");
  await buildSite(page);
  await page.getByRole("button", { name: "使用此版本" }).click();
  const frame = page.getByTestId("preview-frame");
  const cards = frame.locator(".role-features .page-card");
  await cards.first().click({ position: { x: 6, y: 6 } }); // the card itself, not the words inside it
  const a = (await cards.first().boundingBox())!, b = (await cards.nth(1).boundingBox())!;
  await page.keyboard.down("Alt");
  await page.mouse.move(b.x + b.width / 2, b.y + 10);
  const label = page.locator(".site-measure text").first();
  await expect(label).toBeVisible();
  const gap = Math.round(b.y >= a.y + a.height ? b.y - (a.y + a.height) : b.x - (a.x + a.width));
  expect(Math.abs(Number(await label.textContent()) - gap)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: "test-results/site-measure.png" });
  await page.keyboard.up("Alt");
  await expect(page.locator(".site-measure")).toHaveCount(0);
});
