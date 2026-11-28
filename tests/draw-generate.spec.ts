import { test, expect, type Page } from "@playwright/test";
// 圈選生成 through the real local server path (owner session, CSRF, paid-call limits, schemas) with
// the test server's Mock planner: the layouts are fixed Mock answers, not evidence of AI quality.

/** Canvas pixels → screen pixels, whatever the zoom and scroll. */
async function toScreen(page: Page) {
  const box = (await page.getByTestId("canvas").boundingBox())!;
  const s = box.width / 1440;
  return (x: number, y: number) => [box.x + x * s, box.y + y * s] as const;
}
async function stroke(page: Page, points: [number, number][]) {
  const at = await toScreen(page);
  await page.mouse.move(...at(...points[0]));
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...at(...p), { steps: 4 });
  await page.mouse.up();
}
async function start(page: Page) {
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "新增區塊：首屏介紹" }).click();
}
const box = async (page: Page, text: string) => page.getByTestId("canvas-node").filter({ hasText: text }).first().evaluate((e) => [parseFloat((e as HTMLElement).style.left), parseFloat((e as HTMLElement).style.top), (e as HTMLElement).offsetWidth, (e as HTMLElement).offsetHeight]);

test("circle an empty area, describe it, preview in place, apply as one undo step; nothing outside moves", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const regionCalls: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/generation/region")) regionCalls.push(r.postData() ?? ""); });
  await start(page);
  const heroBefore = await box(page, "一句話，說清楚你在做什麼");
  await page.getByRole("button", { name: /^圈選生成/ }).click();
  // A loose, unclosed loop below the opening block.
  await stroke(page, [[100, 420], [700, 400], [1300, 430], [1280, 760], [600, 780], [120, 740], [130, 470]]);
  const ask = page.getByRole("textbox", { name: "這裡想放什麼？" });
  await expect(ask).toBeFocused();
  await expect(ask).toHaveAttribute("placeholder", "這裡想放什麼？");
  await expect(page.locator(".region-ask")).toContainText("空白範圍");
  await page.screenshot({ path: "test-results/draw-generate-ask.png" });
  await ask.fill("放一段介紹和一張咖啡照片");
  await page.getByRole("button", { name: "立即生成" }).click();
  const preview = page.getByRole("dialog", { name: "圈選生成預覽" });
  await expect(preview).toContainText("Mock：新增標題、說明與圖片");
  await expect(preview).toContainText("放入了 1 張授權圖片");
  const canvas = page.getByTestId("canvas");
  await expect(canvas).toContainText("Mock 區塊標題");
  await expect(page.locator(".node.region-new")).toHaveCount(4);
  // The licensed picture (Mock source here) shows in the preview before anything is applied.
  await expect(page.locator(".node.region-new img").first()).toBeVisible();
  await expect.poll(() => page.locator(".node.region-new img").first().evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/draw-generate-preview.png" });
  // Before / after in place.
  await preview.getByRole("button", { name: "看原本" }).click();
  await expect(canvas).not.toContainText("Mock 區塊標題");
  await preview.getByRole("button", { name: "看新的" }).click();
  await expect(canvas).toContainText("Mock 區塊標題");
  await preview.getByRole("button", { name: "套用" }).click();
  await expect(preview).toHaveCount(0);
  expect(regionCalls).toHaveLength(1);
  const sent = JSON.parse(regionCalls[0]);
  expect(sent.regions[0]).toMatchObject({ x: 100, y: 400, width: 1200, height: 380, instruction: "放一段介紹和一張咖啡照片", nodeIds: [] });
  // Real draft elements, all inside the area; the opening block did not move.
  for (const t of ["Mock 區塊標題", "Mock 說明", "看更多"]) {
    const [x, y, w, h] = await box(page, t);
    expect(x).toBeGreaterThanOrEqual(100); expect(y).toBeGreaterThanOrEqual(400);
    expect(x + w).toBeLessThanOrEqual(1300); expect(y + h).toBeLessThanOrEqual(780);
  }
  expect(await box(page, "一句話，說清楚你在做什麼")).toEqual(heroBefore);
  // The tool turns off after applying; the new heading is editable like any other.
  await expect(page.getByRole("button", { name: /^圈選生成/ })).toHaveAttribute("aria-pressed", "false");
  // The new elements are one group: the first click picks the group, the second the heading.
  const heading = page.getByTestId("canvas-node").filter({ hasText: "Mock 區塊標題" }).first();
  await heading.click();
  await heading.click();
  await expect(page.getByRole("textbox", { name: "元素內容" })).toHaveValue("Mock 區塊標題");
  // One undo removes the whole result; redo brings it back.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expect(canvas).not.toContainText("Mock 區塊標題");
  await page.keyboard.press("Control+Shift+z");
  await expect(canvas).toContainText("Mock 區塊標題");
});

test("drag a rectangle over existing elements at 50% zoom: they are rearranged, not replaced", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await start(page);
  await page.getByRole("combobox", { name: "畫布縮放" }).click();
  await page.getByRole("option", { name: "50%" }).click();
  await page.getByRole("button", { name: /^圈選生成/ }).click();
  // A straight drag works like a rectangle.
  await stroke(page, [[60, 10], [740, 340]]);
  await expect(page.locator(".region-ask")).toContainText(/已有元件|部分已有內容/);
  await page.getByRole("textbox", { name: "這裡想放什麼？" }).fill("文字置中並加一點動畫");
  await page.getByRole("button", { name: "立即生成" }).click();
  const preview = page.getByRole("dialog", { name: "圈選生成預覽" });
  await expect(preview).toContainText("Mock：置中並加上動畫");
  await expect(page.locator(".node.region-changed").first()).toBeVisible();
  await expect(page.locator(".node.region-new")).toHaveCount(0);
  await page.screenshot({ path: "test-results/draw-generate-existing.png" });
  await preview.getByRole("button", { name: "不要" }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.locator(".node.region-changed")).toHaveCount(0);
});

test("save two areas, then 生成網站 sends them in one request before the site", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const calls: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/generation(\/region)?$/.test(r.url())) calls.push(r.url().endsWith("/region") ? "region" : "site"); });
  await start(page);
  await page.getByRole("button", { name: /^圈選生成/ }).click();
  await stroke(page, [[80, 420], [680, 420], [680, 700], [80, 700]]);
  await page.getByRole("textbox", { name: "這裡想放什麼？" }).fill("三個特色");
  await page.getByRole("button", { name: "先存起來" }).click();
  await stroke(page, [[760, 420], [1360, 430], [1350, 700], [770, 690]]);
  await page.getByRole("textbox", { name: "這裡想放什麼？" }).fill("一張店內照片");
  await page.getByRole("button", { name: "先存起來" }).click();
  await expect(page.getByRole("note", { name: /已存的圈選 2/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^圈選生成/ })).toContainText("2");
  expect(calls).toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "生成網站", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "圈選生成預覽" });
  await expect(preview.getByRole("listitem")).toHaveCount(2);
  expect(calls).toEqual(["region"]);
  await preview.getByRole("button", { name: "套用並生成網站" }).click();
  await expect(page.getByRole("main", { name: "生成候選預覽" })).toBeVisible();
  expect(calls).toEqual(["region", "site"]);
  // The saved areas were used up.
  await page.getByRole("button", { name: "草稿", exact: true }).click();
  await expect(page.getByRole("note", { name: /已存的圈選/ })).toHaveCount(0);
});

test("a request that does not fit asks to enlarge the area instead of spilling outside", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page);
  await page.getByRole("button", { name: /^圈選生成/ }).click();
  await stroke(page, [[80, 420], [380, 420], [380, 540], [80, 540]]);
  await page.getByRole("textbox", { name: "這裡想放什麼？" }).fill("放很多張卡片");
  await page.keyboard.press("Enter");
  const preview = page.getByRole("dialog", { name: "圈選生成預覽" });
  await expect(preview).toContainText("需要約 600×240");
  await expect(preview.getByRole("button", { name: "放大範圍再生成" })).toBeVisible();
  await expect(preview.getByRole("button", { name: "套用" })).toHaveCount(0);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });
  test("a finger stroke marks an area and the field appears next to it", async ({ page }) => {
    await start(page);
    await page.getByRole("button", { name: /^圈選生成/ }).click();
    const at = await toScreen(page);
    const cdp = await page.context().newCDPSession(page);
    const pts: [number, number][] = [[120, 420], [900, 430], [1200, 700], [300, 720], [130, 460]];
    const touch = (type: string, p: [number, number]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: at(...p)[0], y: at(...p)[1] }] });
    await touch("touchStart", pts[0]);
    for (const p of pts.slice(1)) await touch("touchMove", p);
    await touch("touchEnd", pts.at(-1)!);
    await expect(page.getByRole("textbox", { name: "這裡想放什麼？" })).toBeVisible();
    await expect(page.locator(".region-mark.drawing")).toBeVisible();
    await page.screenshot({ path: "test-results/draw-generate-touch.png" });
  });
});
