import { test, expect } from "@playwright/test";
import { buildSite, editSelection, pageAction, useTemplate, useThisVersion } from "./helpers/workbench";
// A restored site version and a newer draft: nothing rebuilds by itself, switching keeps the restored
// site, and 更新網站 says the restored version will be replaced and asks once more before doing it.
// Restoring brings that version's draft back too (2026-12-01).
test("restoring a version is never undone by a silent rebuild from the newer draft", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await useTemplate(page, "巷口咖啡小店");
  await buildSite(page);
  await page.getByRole("button", { name: "使用此版本" }).click();
  const frame = page.getByTestId("preview-frame");
  const h1 = frame.locator("h1").first();
  await expect(h1).toContainText("咖啡"); // the new site, not the one shown before it
  const oldTitle = (await h1.textContent())!.trim();
  // The built site is saved as 最初版本 by itself. Change the title on the site (the draft follows).
  const versions = page.getByRole("dialog", { name: "網站版本" });
  await h1.click();
  await editSelection(page);
  await page.getByLabel("標題文字").fill("新的店名標語");
  await page.getByRole("button", { name: "套用", exact: true }).click();
  await expect(h1).toHaveText("新的店名標語");
  // Restore 最初版本: the site goes back, and since 2026-12-01 its draft comes back with it.
  await pageAction(page, "版本紀錄");
  await versions.getByRole("list", { name: "版本時間軸" }).getByRole("listitem").filter({ hasText: "最初版本" }).getByRole("button", { name: "還原", exact: true }).click();
  await expect(h1).toHaveText(oldTitle);
  const banner = page.locator(".site-update-bar");
  await expect(banner).toHaveCount(0);
  // Switching modes and reloading do not rebuild anything.
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  await expect(page.locator('[data-testid="canvas-node"].heading').filter({ hasText: "新的店名標語" })).toHaveCount(0);
  await expect(page.locator('[data-testid="canvas-node"].heading').filter({ hasText: oldTitle }).first()).toBeVisible();
  await page.getByRole("button", { name: "網站", exact: true }).click();
  await expect(h1).toHaveText(oldTitle);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿");
  await page.getByRole("button", { name: "網站", exact: true }).click();
  await expect(h1).toHaveText(oldTitle);
  // A draft change: the bar names the restored version and asks before rebuilding.
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  await page.getByRole("button", { name: "新增區塊：行動呼籲" }).click();
  await page.getByRole("button", { name: "網站", exact: true }).click();
  await expect(banner).toContainText("網站目前是還原的「最初版本」");
  await expect(h1).toHaveText(oldTitle);
  await banner.getByRole("button", { name: "依草稿更新網站" }).click();
  await expect(banner).toContainText("還原的版本仍在版本紀錄裡");
  await expect(h1).toHaveText(oldTitle);
  await page.screenshot({ path: "test-results/restore-update-confirm.png" });
  await banner.getByRole("button", { name: "確定，依草稿重新產生" }).click();
  await useThisVersion(page);
  // Rebuilt from the restored draft: the older title, plus the new call-to-action block.
  await expect(h1).toHaveText(oldTitle);
  await expect(banner).toHaveCount(0);
});
