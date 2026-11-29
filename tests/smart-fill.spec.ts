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
  for (const n of ["首屏介紹", "三欄特色", "圖片展示", "行動呼籲"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await panel.getByRole("button", { name: "附近居民" }).click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  const modes = panel.getByRole("radiogroup", { name: "生成方式" });
  // 忠實還原 is the default.
  await expect(modes.getByRole("radio", { name: /忠實還原/ })).toBeChecked();
  // Names only; 自由創作 works and is no longer marked 開發中 (2026-11-29).
  await expect(modes.getByRole("radio", { name: /自由創作/ })).toBeEnabled();
  await expect(modes).not.toContainText("開發中");
  await modes.getByRole("radio", { name: /智慧補全/ }).check();
  await panel.screenshot({ path: "test-results/smart-fill-plan.png" });
  await panel.getByRole("button", { name: "確認生成" }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toContain('"mode":"fill"');
  await expect(page.getByRole("main", { name: "生成候選預覽" })).toBeVisible();
  const candidate = page.getByRole("main", { name: "生成候選預覽" });
  // The first frame allows a stand-in: a licensed picture (Mock source here) is placed before showing.
  await expect(page.getByRole("status").filter({ hasText: "放入了 1 張授權圖片" })).toBeVisible();
  await expect(candidate.getByRole("img", { name: "Mock：窗邊的咖啡" }).first()).toBeVisible();
  await expect(candidate).toContainText("Mock 標題：每天一杯");
  await expect(candidate).toContainText("［待確認：營業時間］");
  await page.screenshot({ path: "test-results/smart-fill-candidate.png" });
  await page.getByRole("button", { name: "使用此版本", exact: true }).click();
  await expect(page.getByRole("main", { name: "生成候選預覽" })).toHaveCount(0);
  // The pre-launch check lists the pending fact and the pictures still missing.
  await pageAction(page, "上線前檢查");
  const check = page.getByRole("dialog", { name: "上線前檢查" });
  await expect(check).toContainText("還有待確認的資訊");
  await expect(check).toContainText("這裡要放你自己的照片");
  await check.screenshot({ path: "test-results/smart-fill-check.png" });
  await check.getByRole("button", { name: "關閉" }).first().click();
  // The draft carries the copy; one undo takes all of it out, redo brings it back.
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  const canvas = page.locator(".canvas-stage, .canvas").first();
  await expect(canvas).toContainText("Mock 標題：每天一杯");
  await page.keyboard.press("Control+z");
  await expect(canvas).not.toContainText("Mock 標題：每天一杯");
  await page.keyboard.press("Control+Shift+z");
  await expect(canvas).toContainText("Mock 標題：每天一杯");
  // The placed picture: preview first, credit with a link, 重新推薦 swaps it, undo brings it back.
  await page.keyboard.press("Escape");
  await page.getByRole("img", { name: "Mock：窗邊的咖啡" }).first().click();
  const fill = page.getByRole("region", { name: "圖片補全" });
  await expect(fill.getByRole("link", { name: "Mock creator 1" })).toHaveAttribute("href", "https://openverse.org/image/mock-1");
  await expect(fill).toContainText("CC0・Openverse");
  await expect(fill.getByText("pour over coffee warm wood")).toBeHidden();
  await page.screenshot({ path: "test-results/smart-fill-brief.png" });
  await fill.getByRole("button", { name: "重新推薦" }).click();
  await expect(fill.getByRole("link", { name: "Mock creator 2" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await page.getByRole("img", { name: "Mock：窗邊的咖啡" }).first().click();
  await expect(fill.getByRole("link", { name: "Mock creator 1" })).toBeVisible();
  await fill.getByText("進階設定").click();
  await expect(fill.getByText("pour over coffee warm wood")).toBeVisible();
  await page.screenshot({ path: "test-results/smart-fill-picture-used.png" });
  // A frame that must be the author's own: a short note, no search, upload only.
  await page.keyboard.press("Escape");
  await page.getByRole("img", { name: "Mock：店裡的座位，可放入照片" }).first().click();
  await expect(fill).toContainText("這裡請放你自己的照片");
  await expect(fill.getByRole("button", { name: "找一張圖" })).toHaveCount(0);
  await expect(fill.getByRole("button", { name: "上傳圖片" })).toBeVisible();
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
  // Undone: the proposal waits again (kept with the project, also after a reload).
  await expect(page.getByRole("button", { name: "AI 提議 1" })).toBeVisible();
  await page.keyboard.press("Control+Shift+z");
  await expect(canvas).toContainText("Mock 常見問題");
  await expect(page.getByRole("button", { name: /AI 提議/ })).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "儲存" }).click().catch(() => {});
  await page.reload();
  await expect(page.getByRole("status").first()).toContainText(/草稿|網站/);
  await page.getByRole("button", { name: "草稿", exact: true }).click().catch(() => {});
  await page.getByRole("button", { name: "AI 提議 1" }).click();
  const back = page.getByRole("dialog", { name: "AI 提議新增的區塊" }).getByRole("listitem", { name: "提議：常見問題" });
  await expect(back).toContainText("第一次來要準備什麼？");
  // Turned down: it moves to the skipped list and can be brought back.
  await back.getByRole("button", { name: "不要" }).click();
  await expect(page.getByRole("button", { name: /AI 提議/ })).toHaveCount(0);
});
