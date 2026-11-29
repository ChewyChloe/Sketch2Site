import { test, expect, type Page } from "@playwright/test";
// 保留構圖 (the new default): the site keeps the draft's arrangement — the picture on the left
// stays on the left, 2×2 cards stay two across, three photos in a row stay three — in every
// candidate direction. 重新構圖 is the comparison (the AI may rearrange).
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const node = (n: number, type: string, x: number, y: number, width: number, height: number, content: string, extra: Record<string, unknown> = {}) =>
  ({ id: id(n), type, x, y, width, height, content, effects: [], parentId: null, assetId: type === "image" ? "/assets/samples/cafe.jpg" : null, zIndex: n, ...extra });
const draftWith = (layoutMode: "keep" | "reflow") => ({
  schemaVersion: 1,
  metadata: { name: "山腰咖啡", width: 1440, height: 1800, layoutMode },
  constraints: [],
  nodes: [
    node(1, "image", 80, 80, 600, 420, "店裡的吧台"),
    node(2, "heading", 760, 140, 560, 110, "山腰上的一杯手沖"),
    node(3, "text", 760, 270, 560, 90, "週一到週六早上八點開門，走路三分鐘就到。"),
    node(4, "heading", 80, 600, 600, 80, "我們的堅持"),
    ...[0, 1, 2, 3].map((i) => node(5 + i, "card", 80 + (i % 2) * 420, 720 + Math.floor(i / 2) * 230, 380, 200, ["自家烘豆\n每週烘焙。", "安靜座位\n插座與長桌。", "季節甜點\n每月更換。", "學生優惠\n憑證九折。"][i])),
    node(9, "heading", 80, 1220, 600, 80, "店裡的日常"),
    ...[0, 1, 2].map((i) => node(10 + i, "image", 80 + i * 440, 1330, 400, 280, ["窗邊座位", "手沖器具", "早晨的光"][i], { assetId: ["/assets/samples/camera.jpg", "/assets/samples/coffee-pourover.jpg", "/assets/samples/coffee-tonic.jpg"][i] })),
  ],
});

async function generate(page: Page, layoutMode: "keep" | "reflow") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.evaluate((d) => new Promise<void>((res, rej) => {
    const r = indexedDB.open("sketch2site", 3);
    r.onsuccess = () => { const tx = r.result.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(d, "current"); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
  }), draftWith(layoutMode));
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByTestId("canvas").screenshot({ path: `test-results/layout-draft-${layoutMode}.png` });
  await page.getByRole("button", { name: "生成網站", exact: true }).click();
  const candidate = page.getByRole("main", { name: "生成候選預覽" });
  await expect(candidate).toBeVisible();
  return candidate.locator(".preview-frame .rendered-page").first();
}

/** Where things are on the drawn page. */
const measure = (site: import("@playwright/test").Locator) => site.evaluate((root) => {
  const box = (sel: string) => { const e = [...root.querySelectorAll<HTMLElement>(sel)].find((x) => x.getBoundingClientRect().width > 0); const r = e!.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width }; };
  const heroImg = box(".page-section:first-of-type .page-image"), heroTitle = box(".page-section:first-of-type h1, .page-section:first-of-type h2");
  const row = (text: string) => {
    const section = [...root.querySelectorAll<HTMLElement>(".page-section")].find((s) => s.textContent?.includes(text))!;
    const items = [...section.querySelectorAll<HTMLElement>(text === "我們的堅持" ? ".page-card" : ".page-image")].filter((e) => !e.parentElement?.closest(".page-card, .page-image"));
    const tops = items.map((e) => Math.round(e.getBoundingClientRect().top));
    return tops.filter((t) => Math.abs(t - tops[0]) < 8).length;
  };
  return { pictureLeft: heroImg.left < heroTitle.left, cardsAcross: row("我們的堅持"), photosAcross: row("店裡的日常") };
});

test("保留構圖: the draft's arrangement survives generation and every direction", async ({ page }) => {
  test.setTimeout(90_000);
  const site = await generate(page, "keep");
  await expect(site).toHaveAttribute("data-layout-freedom", "keep");
  expect(await measure(site)).toEqual({ pictureLeft: true, cardsAcross: 2, photosAcross: 3 });
  await page.getByRole("main", { name: "生成候選預覽" }).screenshot({ path: "test-results/layout-keep-1.png" });
  // The three directions are colourings of the same layout.
  const cards = page.locator(".direction-card");
  await expect(cards).toHaveCount(3);
  for (const i of [1, 2]) {
    await cards.nth(i).click();
    await page.waitForTimeout(400);
    expect(await measure(site)).toEqual({ pictureLeft: true, cardsAcross: 2, photosAcross: 3 });
  }
  await page.getByRole("main", { name: "生成候選預覽" }).screenshot({ path: "test-results/layout-keep-3.png" });
  // Nothing the author laid out side by side is drawn otherwise.
  const issues = await site.evaluate(async (root) => (await import("/src/layoutCheck.ts")).renderedLayoutIssues(root));
  expect(issues).toEqual([]);
});

test("重新構圖 (for comparison): the AI's own arrangement is allowed", async ({ page }) => {
  test.setTimeout(90_000);
  const site = await generate(page, "reflow");
  await expect(site).toHaveAttribute("data-layout-freedom", "recompose");
  await page.getByRole("main", { name: "生成候選預覽" }).screenshot({ path: "test-results/layout-reflow-1.png" });
});
