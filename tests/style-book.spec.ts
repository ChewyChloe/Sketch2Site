import { test, expect } from "@playwright/test";

// 風格清單: pick a named style by its picture; the site is then drawn from its tokens. A style
// without a picture yet is read-only; hovering any style shows one sentence about it.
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
  // All 61 styles are listed; the ones with a picture can be picked and their pictures really load.
  await expect(book.locator(".stylebook-card")).toHaveCount(61);
  await expect(book.locator(".stylebook-card img")).toHaveCount(14);
  await expect(book.locator('.stylebook-card[aria-disabled="true"]')).toHaveCount(47);
  const broken = await book.locator(".stylebook-card img").evaluateAll((imgs) => Promise.all(imgs.map((i) => { const im = new Image(); im.src = (i as HTMLImageElement).src; return im.decode().then(() => im.naturalWidth === 0, () => true); })).then((r) => r.filter(Boolean).length));
  expect(broken).toBe(0);
  // Groups and search narrow the list.
  await book.getByRole("tab", { name: /印刷與類比/ }).click();
  await expect(book.locator(".stylebook-card")).toHaveCount(10);
  await book.getByRole("tab", { name: /全部/ }).click();
  await book.getByLabel("搜尋風格").fill("找不到的字");
  await expect(book.getByText(/找不到「找不到的字」/)).toBeVisible();
  // A style without a picture is read-only: its sentence shows on hover, clicking picks nothing.
  await book.getByLabel("搜尋風格").fill("孔版");
  await expect(book.locator(".stylebook-card")).toHaveCount(1);
  const riso = book.getByRole("button", { name: /^孔版印刷/ });
  await riso.hover();
  await expect(riso.locator(".stylebook-story")).toHaveCSS("opacity", "1");
  await expect(riso.locator(".stylebook-story")).toContainText("獨立出版");
  await riso.click({ force: true });
  await riso.dblclick({ force: true });
  await expect(book).toBeVisible();
  await expect(book.getByRole("button", { name: "用這個風格" })).toBeDisabled();
  // Nothing is used until confirmed: picking shows the sentence and what it will change.
  await book.getByLabel("搜尋風格").fill("酸性");
  const acid = book.getByRole("button", { name: /^酸性設計/ });
  await acid.hover();
  await expect(acid.locator(".stylebook-story")).toContainText("電子音樂");
  await acid.click();
  await expect(book.locator(".stylebook-picked")).toContainText("電子音樂");
  await expect(book.getByLabel("會套用到網站的設定")).toContainText("粗黑體標題");
  // Esc closes the list only.
  await page.keyboard.press("Escape");
  await expect(book).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: /視覺風格/ })).toContainText("14 種可選");
  await panel.getByRole("button", { name: /視覺風格/ }).click();
  await book.getByRole("button", { name: /^酸性設計/ }).click();
  await book.getByRole("button", { name: "用這個風格" }).click();
  await expect(panel.locator(".brief-look-open")).toContainText("酸性設計");
  // The plan names it, and the generated site is drawn from the style's tokens.
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  await expect(panel.getByRole("region", { name: "生成前需求摘要" })).toContainText("酸性設計");
  await panel.getByRole("button", { name: "確認生成" }).click();
  const site = page.locator(".preview-frame .rendered-page:visible").first();
  await expect(site).toHaveAttribute("data-design", /.*/);
  await expect.poll(() => site.evaluate((el) => getComputedStyle(el).getPropertyValue("--d-paper").trim())).toBe("#0b0b0c");
  await expect(page.getByRole("main", { name: "生成候選預覽" }).getByText("酸性設計").first()).toBeVisible();
  // It is saved with the draft, and can be cleared.
  await page.getByRole("button", { name: "返回草稿", exact: true }).click();
  await page.getByRole("button", { name: "描述網站 ✓" }).click();
  await expect(panel.locator(".brief-look-open")).toContainText("酸性設計");
  await panel.getByRole("button", { name: "不指定視覺風格" }).click();
  await expect(panel.locator(".brief-look-open")).toContainText("14 種可選");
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
  await book.getByRole("button", { name: /^液態金屬/ }).click();
  const use = book.getByRole("button", { name: "用這個風格" });
  await expect(use).toBeInViewport({ ratio: 1 });
  const cols = await book.locator(".stylebook-grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(cols).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
