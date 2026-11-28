import { test, expect } from "@playwright/test";
import { pageAction } from "./helpers/workbench";
// 智慧補全 end to end through the real local server path (owner session, CSRF, schemas, the same
// fill check on the server and in the browser) with the test server's Mock provider: the copy is
// fixed Mock text, not evidence of AI writing quality.

test("smart fill: a draft of only blanks gets copy and picture briefs, facts stay pending, one undo removes it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const bodies: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/generation$/.test(r.url())) bodies.push(r.postData() ?? ""); });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  for (const n of ["首屏介紹", "三欄特色", "行動呼籲"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await panel.getByRole("button", { name: "附近居民" }).click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  const modes = panel.getByRole("radiogroup", { name: "生成方式" });
  // 忠實還原 is the default.
  await expect(modes.getByRole("radio", { name: /忠實還原/ })).toBeChecked();
  const note = panel.locator(".fill-mode-note");
  await expect(note).toContainText(/還空著：\d+ 個標題、\d+ 段文字/);
  await expect(note).toContainText("個圖片框");
  await modes.getByRole("radio", { name: /智慧補全/ }).check();
  await expect(note).toContainText("不另外計費");
  await expect(note).toContainText("待確認");
  await panel.screenshot({ path: "test-results/smart-fill-plan.png" });
  await panel.getByRole("button", { name: "確認生成" }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toContain('"mode":"fill"');
  await expect(page.getByRole("main", { name: "生成候選預覽" })).toBeVisible();
  const candidate = page.getByRole("main", { name: "生成候選預覽" });
  await expect(candidate).toContainText("Mock 標題：每天一杯");
  await expect(candidate).toContainText("［待確認：營業時間］");
  await page.screenshot({ path: "test-results/smart-fill-candidate.png" });
  await page.getByRole("button", { name: "使用此版本", exact: true }).click();
  await expect(page.getByRole("main", { name: "生成候選預覽" })).toHaveCount(0);
  // The pre-launch check lists the pending fact and the missing real photo.
  await pageAction(page, "上線前檢查");
  const check = page.getByRole("dialog", { name: "上線前檢查" });
  await expect(check).toContainText("還有待確認的資訊");
  await expect(check).toContainText("這裡要放你自己的照片");
  await check.screenshot({ path: "test-results/smart-fill-check.png" });
  await check.getByRole("button", { name: "關閉" }).first().click();
  // The draft carries the copy; an empty frame shows what picture it needs.
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  const canvas = page.locator(".canvas-stage, .canvas").first();
  await expect(canvas).toContainText("Mock 標題：每天一杯");
  await page.getByRole("img", { name: "Mock：窗邊的咖啡（尚未放入圖片）" }).first().click();
  const brief = page.getByRole("region", { name: "AI 的圖片需求" });
  await expect(brief).toContainText("窗邊木桌上的咖啡");
  await expect(brief).toContainText("不能用 AI 圖代替");
  await expect(brief.getByRole("list", { name: "圖片來源" })).toContainText("授權圖庫搜尋（尚未設定）");
  await page.screenshot({ path: "test-results/smart-fill-brief.png" });
  // One undo takes all AI copy out of the draft again.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expect(canvas).not.toContainText("Mock 標題：每天一杯");
});

test("free create: proposed sections are reviewed one by one, added as one undo step, redo brings them back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  for (const n of ["首屏介紹", "三欄特色"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await panel.getByRole("button", { name: "附近居民" }).click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  await panel.getByRole("radiogroup", { name: "生成方式" }).getByRole("radio", { name: /自由創作/ }).check();
  await expect(panel.locator(".fill-mode-note")).toContainText("最多提議兩個新區塊");
  await panel.getByRole("button", { name: "確認生成" }).click();
  await expect(page.getByRole("main", { name: "生成候選預覽" })).toBeVisible();
  // Proposals wait until the site is accepted, and are not in the site.
  await expect(page.getByRole("dialog", { name: "AI 提議新增的區塊" })).toHaveCount(0);
  await expect(page.getByRole("main", { name: "生成候選預覽" })).not.toContainText("Mock 常見問題");
  await page.getByRole("button", { name: "使用此版本", exact: true }).click();
  const review = page.getByRole("dialog", { name: "AI 提議新增的區塊" });
  const faq = review.getByRole("listitem", { name: "提議：常見問題" });
  await expect(faq).toContainText("Mock：先回答訪客最常問的事");
  await expect(faq.getByRole("list", { name: "內容預覽" })).toContainText("第一次來要準備什麼？");
  await expect(faq).toContainText("待確認：連結");
  await review.screenshot({ path: "test-results/smart-fill-proposals.png" });
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  const canvas = page.locator(".canvas-stage, .canvas").first();
  await expect(canvas).not.toContainText("Mock 常見問題");
  await faq.getByRole("button", { name: "加入草稿" }).click();
  await expect(review).toHaveCount(0);
  await expect(canvas).toContainText("Mock 常見問題");
  await page.screenshot({ path: "test-results/smart-fill-proposal-added.png" });
  await page.keyboard.press("Control+z");
  await expect(canvas).not.toContainText("Mock 常見問題");
  await page.keyboard.press("Control+Shift+z");
  await expect(canvas).toContainText("Mock 常見問題");
});
