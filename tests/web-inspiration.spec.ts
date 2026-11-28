import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
// 上網找靈感 through the real local server path (owner session, CSRF, limits, schemas) with the
// test server's stand-in AI and screenshots. The board can be liked, excluded and limited to some
// aspects; only what it teaches reaches the layout request, never the screenshots.

test("web inspiration: search, screenshots, board with like / exclude / aspects, hints reach generation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const layoutBodies: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/generation$/.test(r.url())) layoutBodies.push(r.postData() ?? ""); });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  for (const n of ["首屏介紹", "三欄特色", "行動呼籲"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  const web = panel.getByRole("region", { name: "上網找靈感" });
  const go = web.getByRole("button", { name: "上網找靈感" });
  // Needs a purpose and a feeling first.
  await expect(go).toBeDisabled();
  await panel.getByRole("button", { name: "附近居民" }).click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await expect(go).toBeEnabled();
  await go.click();
  const board = web.getByRole("list", { name: "靈感板" });
  await expect(board.getByRole("listitem")).toHaveCount(2);
  await expect(web).toContainText("搜尋：neighborhood cafe website");
  await expect(web).toContainText("1 個打不開或不允許截圖");
  await expect(board.getByRole("img", { name: "Cafe One 的截圖" })).toBeVisible();
  await expect(board.getByRole("link", { name: "Cafe One" })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(web.getByRole("status").last()).toContainText("生成時會參考");
  // Exclude the serif one: the type learned changes to the other case.
  await expect(web.getByRole("status").last()).toContainText("襯線字");
  await board.getByRole("group", { name: "Cafe One 的選擇" }).getByRole("button", { name: "排除" }).click();
  await expect(web.getByRole("status").last()).toContainText("黑體");
  // Back in, liked, and only its type is used.
  await board.getByRole("group", { name: "Cafe One 的選擇" }).getByRole("button", { name: "排除" }).click();
  await board.getByRole("group", { name: "Cafe One 的選擇" }).getByRole("button", { name: "喜歡" }).click();
  await board.getByRole("group", { name: "只參考 Roaster Two 的" }).getByRole("button", { name: "字體" }).click();
  await expect(board.getByRole("listitem").first()).toHaveClass(/liked/);
  // A chosen aspect reads as chosen (dark chip, light text), not as a blank chip.
  const typeChip = board.getByRole("group", { name: "只參考 Roaster Two 的" }).getByRole("button", { name: "字體" });
  await expect(typeChip).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(0, 0);
  await expect(typeChip).toHaveCSS("background-color", "rgb(29, 36, 32)");
  await expect(typeChip).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.screenshot({ path: "test-results/web-inspiration.png" });
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  await panel.getByRole("button", { name: "確認生成" }).click();
  await expect.poll(() => layoutBodies.length).toBeGreaterThan(0);
  const body = layoutBodies[0];
  expect(body).toContain('"inspiration":{');
  expect(body).toContain("cafe-one.example.com");
  // The screenshots never reach the layout request (only the drawing of the author's own draft does).
  const b64 = readFileSync("public/assets/samples/course-slide.jpg").toString("base64"), shot = b64.slice(b64.length / 2, b64.length / 2 + 80);
  expect(body).not.toContain(shot);
});
