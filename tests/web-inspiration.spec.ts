import { test, expect } from "@playwright/test";
import { openBriefExtras } from "./helpers/workbench";
import { readFileSync } from "node:fs";
// 上網找靈感 through the real local server path (owner session, CSRF, limits, schemas) with the
// test server's stand-in AI and screenshots (Mock: not evidence of AI quality). The board shows
// evidence type, desktop and phone pictures, quality kept apart from relevance, and principles
// with conditions and renderer settings; it can be liked, excluded and limited to some aspects.
// Only what it teaches reaches the layout request, never the screenshots.

test("web inspiration: search, screenshots, board with evidence, principles and choices; hints reach generation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const layoutBodies: string[] = [];
  const searches: { query?: Record<string, unknown> }[] = [];
  page.on("request", (r) => {
    if (r.method() !== "POST") return;
    if (/\/api\/generation$/.test(r.url())) layoutBodies.push(r.postData() ?? "");
    if (r.url().endsWith("/inspiration/search")) searches.push(JSON.parse(r.postData() ?? "{}"));
  });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  for (const n of ["首屏介紹", "三欄特色", "行動呼籲"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await openBriefExtras(panel);
  const web = panel.getByRole("region", { name: "上網找靈感" });
  const go = web.getByRole("button", { name: "上網找靈感" });
  // Needs a purpose and a feeling first.
  await expect(go).toBeDisabled();
  await panel.getByRole("button", { name: "附近居民" }).click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await expect(go).toBeEnabled();
  // Aspects to learn and a preferred source go into the search.
  await web.getByRole("group", { name: "想學的面向" }).getByRole("button", { name: "字體" }).click();
  await web.getByRole("group", { name: "偏好的設計來源" }).getByRole("button", { name: "MUUUUU" }).click();
  // A pasted CodePen is never captured: the author describes it and existing motions are matched.
  await web.getByLabel("貼上網站、CodePen 或作品網址").fill("https://codepen.io/someone/pen/abcdef");
  await web.getByRole("button", { name: "加入" }).click();
  const interaction = web.getByRole("group", { name: "描述這個互動" });
  await expect(interaction).toContainText("不允許 AI 代理擷取");
  await expect(interaction.getByRole("list", { name: "相近的現有動畫" }).locator(":scope > li").first()).toBeVisible();
  await interaction.getByRole("button", { name: "關閉" }).click();
  await go.click();
  const board = web.getByRole("list", { name: "靈感板" });
  const cards = board.locator(":scope > li");
  await expect(cards).toHaveCount(2);
  expect(searches[0].query).toMatchObject({ focus: ["type"], sources: ["muuuuu"], content: expect.stringContaining("個標題") });
  await expect(web).toContainText("搜尋：neighborhood cafe website");
  await expect(web).toContainText("網站不允許 AI 擷取");
  const first = cards.first();
  await expect(first.getByRole("img", { name: "Cafe One 的桌面畫面" })).toBeVisible();
  await expect(first.getByRole("img", { name: "Cafe One 的手機畫面" })).toBeVisible();
  await expect(first).toContainText("實際作品網站");
  await expect(first.getByRole("link", { name: "Cafe One" })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(first).toContainText("設計品質（AI 主觀評分，只用來篩選）");
  await expect(first).toContainText("適用：商品或食物照片；不適用：抽象或人像藝術照");
  await expect(first).toContainText("對應設定：photo = natural");
  await expect(cards.nth(1)).toContainText("跨產業");
  await expect(web.getByRole("status").last()).toContainText("生成時會參考");
  await expect(web.getByRole("status").last()).toContainText("photo=natural");
  // Exclude the serif one: the type learned changes to the other case.
  await expect(web.getByRole("status").last()).toContainText("襯線字");
  await board.getByRole("group", { name: "Cafe One 的選擇" }).getByRole("button", { name: "排除" }).click();
  await expect(web.getByRole("status").last()).toContainText("黑體");
  // Back in, liked, and the second case only teaches type.
  await board.getByRole("group", { name: "Cafe One 的選擇" }).getByRole("button", { name: "排除" }).click();
  await board.getByRole("group", { name: "Cafe One 的選擇" }).getByRole("button", { name: "喜歡" }).click();
  await board.getByRole("group", { name: "只參考 Roaster Two 的" }).getByRole("button", { name: "字體" }).click();
  await expect(cards.first()).toHaveClass(/liked/);
  const typeChip = board.getByRole("group", { name: "只參考 Roaster Two 的" }).getByRole("button", { name: "字體" });
  await expect(typeChip).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(0, 0);
  await expect(typeChip).toHaveCSS("background-color", "rgb(29, 36, 32)");
  await expect(typeChip).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.screenshot({ path: "test-results/web-inspiration.png", fullPage: true });
  await web.screenshot({ path: "test-results/web-inspiration-board.png" });
  await panel.getByRole("button", { name: "查看生成計畫" }).click();
  await panel.getByRole("button", { name: "確認生成" }).click();
  await expect.poll(() => layoutBodies.length).toBeGreaterThan(0);
  const body = layoutBodies[0];
  expect(body).toContain('"inspiration":{');
  expect(body).toContain("cafe-one.example.com");
  expect(body).toContain('"params":[');
  // The screenshots never reach the layout request (only the drawing of the author's own draft does).
  const b64 = readFileSync("public/assets/samples/course-slide.jpg").toString("base64"), shot = b64.slice(b64.length / 2, b64.length / 2 + 80);
  expect(body).not.toContain(shot);
  // The board is kept with the project: after a reload it is back with its screenshots and choices,
  // and nothing is searched or captured again.
  const before = searches.length;
  await page.reload();
  await expect(page.getByRole("status").first()).toContainText(/草稿|網站/);
  await page.getByRole("button", { name: "草稿", exact: true }).click().catch(() => {});
  await page.getByRole("button", { name: "描述網站" }).click();
  await openBriefExtras(page.getByRole("dialog", { name: "描述你的網站" }));
  const again = page.getByRole("dialog", { name: "描述你的網站" }).getByRole("list", { name: "靈感板" });
  await expect(again.locator(":scope > li")).toHaveCount(2);
  await expect(again.getByRole("img", { name: "Cafe One 的桌面畫面" })).toBeVisible();
  await expect(again.locator(":scope > li").first()).toHaveClass(/liked/);
  await expect(again.getByRole("group", { name: "只參考 Roaster Two 的" }).getByRole("button", { name: "字體" })).toHaveAttribute("aria-pressed", "true");
  expect(searches.length).toBe(before);
});

test("inspiration without AI: cases from MUUUUU with their original sites, screenshots, measured colours and space, kept on the board", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // AI off: nothing here may need it.
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  const paid: string[] = [];
  page.on("request", (r) => { if (/\/inspiration\/(search|analyse)$|\/api\/generation$/.test(r.url())) paid.push(r.url()); });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  for (const n of ["首屏介紹", "三欄特色"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await openBriefExtras(panel);
  await panel.getByRole("button", { name: "附近居民" }).click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  await panel.getByRole("group", { name: /選擇/ }).getByRole("button").first().click();
  const web = panel.getByRole("region", { name: "上網找靈感" });
  await web.getByRole("button", { name: "找案例" }).click();
  // Each gallery says how it went; one that cannot be reached does not stop the others.
  const stages = web.getByRole("list", { name: "各設計網站的情況" });
  await expect(stages).toContainText("MUUUUU：已讀取，3 個案例");
  await expect(stages).toContainText("Awwwards：連不上");
  const found = web.getByRole("list", { name: "找到的案例" }).locator(":scope > li");
  await expect(found).toHaveCount(3);
  await expect(found.first()).toContainText("Mr.BLACK");
  await expect(found.first().getByRole("link", { name: "mrblack-case.dolganev.com" })).toHaveAttribute("href", "https://mrblack-case.dolganev.com/");
  await web.getByRole("button", { name: /擷取畫面並量測（3 個，不用 AI）/ }).click();
  const board = web.getByRole("list", { name: "靈感板" }).locator(":scope > li");
  await expect(board).toHaveCount(3);
  await expect(board.first()).toContainText("由畫面量出，未經 AI");
  // Motion seen while the capture scrolled the real page (stand-in capture here), not guessed.
  await expect(board.first()).toContainText("實際捲動與滑過時看到：捲動時逐一出現、捲動視差、固定導覽列");
  await expect(board.first().getByRole("list", { name: "Mr.BLACK 的進度" })).toContainText("原始網址");
  await expect(board.first().getByRole("img", { name: "Mr.BLACK 的桌面畫面" })).toBeVisible();
  await expect(web.getByRole("status").last()).toContainText("生成時會參考");
  await web.screenshot({ path: "test-results/web-inspiration-free.png" });
  expect(paid).toEqual([]);
  // Kept with the project.
  await page.reload();
  await expect(page.getByRole("status").first()).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "描述網站" }).click();
  await openBriefExtras(page.getByRole("dialog", { name: "描述你的網站" }));
  await expect(page.getByRole("dialog", { name: "描述你的網站" }).getByRole("list", { name: "靈感板" }).locator(":scope > li")).toHaveCount(3);
});
