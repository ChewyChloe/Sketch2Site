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
