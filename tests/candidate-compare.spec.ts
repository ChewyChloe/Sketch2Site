import { test, expect } from "@playwright/test";
import { buildSite, useTemplate } from "./helpers/workbench";
// Candidates: each direction can be seen large, the three side by side, and chosen from either view.
test("放大看 and 並排比較 on the candidates; choosing from them picks that direction", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await useTemplate(page, "巷口咖啡小店");
  await buildSite(page);
  const cards = page.getByRole("radiogroup", { name: "三個方向" }).getByRole("radio");
  await expect(cards).toHaveCount(3);
  // Lean cards: a name, one reason and 放大看.
  await expect(cards.nth(1).locator("small")).toHaveCount(1);
  const name = (await cards.nth(1).locator("strong").textContent())!;
  await cards.nth(1).getByRole("button", { name: /放大看/ }).click();
  const big = page.getByRole("dialog", { name: "放大看：" + name });
  await expect(big).toBeVisible();
  await expect(big.locator(".rendered-page")).toBeVisible();
  await page.screenshot({ path: "test-results/candidate-big.png" });
  await big.getByRole("button", { name: "選這個方向" }).click();
  await expect(big).toHaveCount(0);
  await expect(cards.nth(1)).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "並排比較" }).click();
  const side = page.getByRole("dialog", { name: "並排比較三個方向" });
  await expect(side.locator(".rendered-page")).toHaveCount(3);
  const widths = await side.locator(".direction-side-thumb").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  expect(Math.min(...widths)).toBeGreaterThan(380);
  await expect(side.getByRole("region", { name })).toContainText("目前這個");
  await page.screenshot({ path: "test-results/candidate-side.png" });
  await side.getByRole("button", { name: "選這個方向" }).first().click();
  await expect(side).toHaveCount(0);
  await expect(cards.nth(1)).toHaveAttribute("aria-checked", "false");
});
