import { test, expect } from "@playwright/test";
// A site that matches its draft must still match after reloading the page and after the
// editor's own adjustments (text boxes growing to fit their text). Before 2026-11-29 the draft
// read back from storage gave another fingerprint, so 「草稿有新的變更」 appeared with no edit.
test("no stale banner after reload, page tabs and text fitting; a real draft edit still shows it", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "新增區塊：首屏介紹" }).click();
  await page.getByRole("button", { name: "新增區塊：圖片展示" }).click();
  await page.getByRole("button", { name: "＋ 新增頁面" }).click();
  await page.getByRole("button", { name: "新增區塊：價目表" }).click();
  await page.getByRole("button", { name: "新增區塊：常見問題" }).click();
  await page.getByRole("tab", { name: "首頁" }).click();
  await page.getByRole("button", { name: "儲存草稿" }).click();
  await page.getByRole("button", { name: "生成網站", exact: true }).click();
  await page.getByRole("button", { name: "使用此版本", exact: true }).click();
  const banner = page.getByText("草稿有新的變更，網站還沒更新");
  await expect(page.locator(".preview-frame .rendered-page:visible").first()).toBeVisible();
  await expect(banner).toBeHidden();
  // Visit the draft and its second page (text boxes there are fitted on the way).
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  await page.getByRole("tab", { name: "第 2 頁" }).click();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await page.waitForTimeout(800);
  await expect(banner).toBeHidden();
  // Reload twice: nothing the person did, so no banner.
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.getByRole("status")).toContainText("草稿");
    await page.getByRole("button", { name: "預覽", exact: true }).click();
    await expect(page.locator(".preview-frame .rendered-page:visible").first()).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(banner).toBeHidden();
  }
  // A real change in the draft does show it.
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  await page.getByRole("button", { name: "新增區塊：行動呼籲" }).click();
  await page.getByRole("button", { name: "預覽", exact: true }).click();
  await expect(banner).toBeVisible();
});
