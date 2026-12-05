import { test, expect, type Page } from "@playwright/test";
import { cleanDirections, tokenDirections } from "../src/directions";
import { applyRefine, RefineSchema } from "../src/outline";
import { smartLayout } from "../src/smartLayout";
import { materializeWithFill, prepareIntent } from "../src/generation";
import { mockDirections, mockRefine } from "./fixtures/generation";
import { openWebsiteWorkspace } from "./helpers/workbench";

// Stage 3 (2026-12-01): the AI answers with three directions, each a design strategy carried by
// tokens and a composition. Only the model's answer is fixed (hand-written, tests/fixtures/
// generation.ts); the page is built from it by the same trusted code the server runs for a real
// answer (local plan, refinement, materialize, direction checks). It proves the flow and the
// rendering, not what a real model would choose.
const directions = cleanDirections(tokenDirections(mockDirections));
function realPath(canvasSpec: unknown) {
  const intent = prepareIntent(canvasSpec);
  const layout = applyRefine(smartLayout(intent.canvas), RefineSchema.parse(mockRefine(intent)), intent.canvas);
  const { page } = materializeWithFill(canvasSpec, layout, undefined);
  return { page, directions: cleanDirections(layout.directions) };
}

async function generate(page: Page) {
  await page.route(/\/api\/generation\/ready$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true }) }));
  await page.route(/\/api\/generation$/, async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    if (!res.ok()) return r.fulfill({ response: res });
    const built = realPath(JSON.parse(r.request().postData()!).canvasSpec);
    await r.fulfill({ response: res, contentType: "application/json", body: JSON.stringify({ ...body, ...built }) });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "Sketch2Site 首頁" }).click();
  await Promise.all([page.waitForEvent("load"), page.getByRole("article", { name: "範本：巷口咖啡小店" }).getByRole("button", { name: /用這個範本開始/ }).click()]);
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  await panel.getByRole("radiogroup", { name: "版面" }).getByRole("radio", { name: /重新構圖/ }).check();
  await panel.getByRole("button", { name: "確認生成" }).click();
}

test("token directions: the strategy is shown, the page is drawn from the tokens, gaps are stated", async ({ page }) => {
  expect(directions).toHaveLength(3);
  await generate(page);
  const cards = page.getByRole("radiogroup", { name: "三個方向" }).getByRole("radio");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toHaveAttribute("aria-checked", "true");
  await expect(cards.first()).toContainText("第一眼：大字店名與今日招牌");
  // 「手機上照片兩張並排」 has no setting behind it: the card says so instead of claiming it.
  await expect(cards.nth(1)).toContainText("有 1 項畫不出");
  const site = page.locator("main[aria-label='生成候選預覽'] .preview-frame .rendered-page").first();
  // Drawn from the tokens alone: none of the older looks.
  await expect(site).toHaveAttribute("data-design", "");
  expect(await site.getAttribute("data-theme")).toBeNull();
  expect(await site.getAttribute("data-concept")).toBeNull();
  expect(await site.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(18, 18, 18)");
  // Structure and a section's own tokens: a big headline across the top; the price list on its own colour.
  await expect(site).toHaveAttribute("data-hero", "headline");
  expect(await site.locator(".role-pricing").first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 210, 63)");
  // The thumbnails are drawn the same way.
  await expect(cards.nth(1).locator(".rendered-page[data-design]")).toBeAttached();

  // A centred design centres its words too, not only the button.
  await cards.nth(2).click();
  await expect(site).toHaveAttribute("data-hero", "stack-center");
  expect(await site.locator(".role-hero h1").first().evaluate((el) => getComputedStyle(el).textAlign)).toBe("center");
  await cards.nth(1).click();
  await expect(cards.nth(1)).toHaveAttribute("aria-checked", "true");
  await expect(site).toHaveAttribute("data-hero", "column");
  await expect(site).toHaveAttribute("data-d-texture", "paper");
  expect(await site.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(247, 243, 234)");
  // Variants change the direction's own tokens (heading voice), not a brand the page ignores.
  const heading = site.locator("h1.page-heading").first();
  const serif = await heading.evaluate((el) => getComputedStyle(el).fontFamily);
  await page.getByRole("radiogroup", { name: "同一方向的變化" }).getByRole("radio").nth(1).click();
  await expect.poll(() => heading.evaluate((el) => getComputedStyle(el).fontFamily)).not.toBe(serif);
  await page.getByRole("radiogroup", { name: "同一方向的變化" }).getByRole("radio").first().click();

  // The enlarged view shows the whole strategy.
  await cards.nth(1).getByRole("button", { name: "放大看：紙本手記" }).click();
  const big = page.getByRole("dialog", { name: "放大看：紙本手記" });
  await expect(big).toContainText("感受：安靜、手作");
  await expect(big).toContainText("不用粗黑框");
  // The design system in words: role, name, #hex and use (designSystem.ts).
  await expect(big).toContainText(/底色：\S+（#[0-9a-f]{6}）頁面背景/);
  await expect(big).toContainText(/強調：\S+（#[0-9a-f]{6}）按鈕與重點/);
  await expect(big).toContainText("目前畫不出：「手機上照片兩張並排」沒有對應的設定");
  await page.screenshot({ path: "test-results/design-strategy-big.png" });
  await big.getByRole("button", { name: "關閉" }).click();

  await page.getByRole("button", { name: "使用此版本" }).click();
  const used = page.getByTestId("preview-frame").locator(".rendered-page").first();
  await expect(used).toHaveAttribute("data-design", "");
  await expect(used).toHaveAttribute("data-d-texture", "paper");
  // Kept after a reload: tokens and strategy are part of the saved site.
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
  await page.reload();
  await openWebsiteWorkspace(page);
  await expect(page.getByTestId("preview-frame").locator(".rendered-page").first()).toHaveAttribute("data-d-texture", "paper");
});

test("on a token site: 字變大 grows the heading, Ctrl+Z undoes it, no theme list, the closing button is centred", async ({ page }) => {
  await generate(page);
  await page.getByRole("button", { name: "使用此版本" }).click();
  const frame = page.getByTestId("preview-frame");
  const site = frame.locator(".rendered-page").first();
  await expect(site).toHaveAttribute("data-design", "");
  // UI test 2026-12-01: the size field started from the draft's 32px, so 字變大 made a big heading smaller.
  await page.getByRole("button", { name: "工具", exact: true }).click();
  const heading = frame.locator(".page-main > .page-section:not(.role-hero) h2.page-heading").first();
  await heading.click();
  const bar = page.getByRole("toolbar", { name: "直接修改這個元件" });
  await expect(bar).toBeVisible();
  // Measured once selected (opening the tools narrows the page, and the heading scales with it).
  const before = await heading.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  // The field shows the desktop size: on-screen size scaled back to a 1440px page.
  const width = await site.evaluate((el) => (el as HTMLElement).clientWidth);
  await expect(bar.getByLabel("字級大小")).toHaveValue(String(Math.min(120, Math.round(before * Math.max(1, 1440 / width)))));
  await bar.getByRole("button", { name: "字變大" }).click();
  await expect.poll(() => heading.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(Math.min(before, 119));
  await expect(heading).toHaveAttribute("style", /font-size/);
  // Ctrl+Z works in the 網站 workspace too.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  // (The page widens when the tools close, so the owner's size setting itself is what must be gone.)
  await expect.poll(() => heading.evaluate((el) => el.getAttribute("style") ?? "")).not.toContain("font-size");
  await expect(page.getByText("已撤銷修改")).toBeVisible();
  // A token site has no theme: the 檢視 menu does not offer one.
  await page.locator(".visual-tools .workbench-menu > summary").filter({ hasText: "檢視" }).click();
  await expect(page.locator(".visual-tools .workbench-menu-content .theme-swatch")).toHaveCount(0);
  await page.keyboard.press("Escape");
  // The closing call to action is centred as a whole, its button too.
  const cta = site.locator(".role-cta").last();
  if (await cta.count()) {
    const [b, s] = await Promise.all([cta.locator(".page-button").first().boundingBox(), cta.boundingBox()]);
    expect(Math.abs(b!.x + b!.width / 2 - (s!.x + s!.width / 2))).toBeLessThan(24);
  }
});

test("混搭: colour or composition taken from another direction, the rest kept; choosing a direction clears it", async ({ page }) => {
  await generate(page);
  const cards = page.getByRole("radiogroup", { name: "三個方向" }).getByRole("radio");
  const site = page.locator("main[aria-label='生成候選預覽'] .preview-frame .rendered-page").first();
  await cards.nth(1).click();
  await expect(site).toHaveAttribute("data-hero", "column");
  expect(await site.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(247, 243, 234)");
  const mix = page.getByRole("group", { name: "混搭三個方向" });
  // The first direction's colours on the second direction's composition and paper texture.
  await mix.getByLabel("顏色來自").selectOption({ index: 1 });
  await expect.poll(() => site.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(18, 18, 18)");
  await expect(site).toHaveAttribute("data-hero", "column");
  await expect(site).toHaveAttribute("data-d-texture", "paper");
  // The third direction's composition under the same colours.
  await mix.getByLabel("構圖來自").selectOption({ index: 2 });
  await expect(site).toHaveAttribute("data-hero", "stack-center");
  expect(await site.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(18, 18, 18)");
  await page.screenshot({ path: "test-results/design-mix.png" });
  // Back to the direction as it was.
  await mix.getByLabel("顏色來自").selectOption("");
  await expect.poll(() => site.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(247, 243, 234)");
  await cards.nth(2).click();
  await expect(mix.getByLabel("構圖來自")).toHaveValue("");
});
