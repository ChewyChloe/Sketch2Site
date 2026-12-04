import { test, expect } from "@playwright/test";

// 風格清單: pick a named style with its own thumbnail; the site is then drawn from its tokens.
test("style list: browse, search, pick, generate in that style, and clear", async ({ page }) => {
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  const outside: string[] = [];
  page.on("request", (r) => { if (!/^(http:\/\/(127\.0\.0\.1|localhost)|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  for (const n of ["首屏介紹", "三欄特色", "行動呼籲"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await panel.getByRole("button", { name: /視覺風格/ }).click();
  const book = page.getByRole("dialog", { name: "風格清單" });
  // All 61 styles, each with a drawn thumbnail that actually renders.
  await expect(book.locator(".stylebook-card")).toHaveCount(61);
  const broken = await book.locator(".stylebook-card img").evaluateAll((imgs) => Promise.all(imgs.map((i) => { const im = new Image(); im.src = (i as HTMLImageElement).src; return im.decode().then(() => im.naturalWidth === 0, () => true); })).then((r) => r.filter(Boolean).length));
  expect(broken).toBe(0);
  // Groups and search narrow the list.
  await book.getByRole("tab", { name: /印刷與類比/ }).click();
  await expect(book.locator(".stylebook-card")).toHaveCount(10);
  await book.getByRole("tab", { name: /全部/ }).click();
  await book.getByLabel("搜尋風格").fill("找不到的字");
  await expect(book.getByText(/找不到「找不到的字」/)).toBeVisible();
  await book.getByLabel("搜尋風格").fill("孔版");
  await expect(book.locator(".stylebook-card")).toHaveCount(1);
  // Nothing is used until confirmed: picking shows what it will change.
  await expect(book.getByRole("button", { name: "用這個風格" })).toBeDisabled();
  await book.getByRole("button", { name: /^孔版印刷/ }).click();
  await expect(book.getByLabel("會套用到網站的設定")).toContainText("粗黑體標題");
  // Esc closes the list only.
  await page.keyboard.press("Escape");
  await expect(book).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: /視覺風格/ })).toContainText("61 種");
  await panel.getByRole("button", { name: /視覺風格/ }).click();
  await book.getByRole("button", { name: /^孔版印刷/ }).click();
  await book.getByRole("button", { name: "用這個風格" }).click();
  await expect(panel.locator(".brief-look-open")).toContainText("孔版印刷");
  // The plan names it, and the generated site is drawn from the style's tokens.
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  await expect(panel.getByRole("region", { name: "生成前需求摘要" })).toContainText("孔版印刷");
  await panel.getByRole("button", { name: "確認生成" }).click();
  const site = page.locator(".preview-frame .rendered-page:visible").first();
  await expect(site).toHaveAttribute("data-design", /.*/);
  await expect.poll(() => site.evaluate((el) => getComputedStyle(el).getPropertyValue("--d-paper").trim())).toBe("#f4efe4");
  await expect(page.getByRole("main", { name: "生成候選預覽" }).getByText("孔版印刷").first()).toBeVisible();
  // It is saved with the draft, and can be cleared.
  await page.getByRole("button", { name: "返回草稿", exact: true }).click();
  await page.getByRole("button", { name: "描述網站 ✓" }).click();
  await expect(panel.locator(".brief-look-open")).toContainText("孔版印刷");
  await panel.getByRole("button", { name: "不指定視覺風格" }).click();
  await expect(panel.locator(".brief-look-open")).toContainText("61 種");
  expect(outside).toEqual([]);
});

test("style list on a phone: two columns, the confirm button stays in view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "描述網站" }).first().click();
  await page.getByRole("dialog", { name: "描述你的網站" }).getByRole("button", { name: /視覺風格/ }).click();
  const book = page.getByRole("dialog", { name: "風格清單" });
  await book.getByRole("button", { name: /^蒸汽波/ }).click();
  const use = book.getByRole("button", { name: "用這個風格" });
  await expect(use).toBeInViewport({ ratio: 1 });
  const cols = await book.locator(".stylebook-grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(cols).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
