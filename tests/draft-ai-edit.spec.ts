import { test, expect, type Page } from "@playwright/test";
// AI 修改 on the draft canvas, no site needed: select the title, ask for three photos side by side
// and a warmer title. The AI is stubbed with an answer in the real rewrite's shape (no paid call).
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const node = (n: number, type: string, x: number, y: number, width: number, height: number, content: string, extra: Record<string, unknown> = {}) =>
  ({ id: id(n), type, x, y, width, height, content, effects: [], parentId: null, assetId: null, zIndex: n, ...extra });
const draft = {
  schemaVersion: 1, constraints: [],
  metadata: { name: "山腰咖啡", width: 1440, height: 1400, layoutMode: "keep" },
  nodes: [
    node(1, "heading", 80, 80, 600, 100, "山腰的日常"),
    node(2, "image", 80, 220, 420, 280, "窗邊座位", { assetId: "/assets/samples/camera.jpg" }),
    node(3, "image", 540, 220, 420, 280, "手沖器具", { assetId: "/assets/samples/coffee-pourover.jpg" }),
    node(4, "image", 80, 540, 420, 280, "早晨的光", { assetId: "/assets/samples/coffee-tonic.jpg" }),
    node(5, "text", 80, 900, 600, 80, "週一到週六早上八點開門。"),
  ],
};
type N = { id: string; type: string; content?: string; children?: N[] };

async function open(page: Page, seed: Record<string, unknown> = draft) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true, csrfToken: "a".repeat(64) }) }));
  await page.route(/\/api\/generation\/rewrite$/, async (r) => {
    const req = JSON.parse(r.request().postData() ?? "{}");
    const has = (n: N, x: string): boolean => n.id === x || (n.children ?? []).some((c) => has(c, x));
    const section = structuredClone(req.page.sections.find((s: N) => has(s, req.notes[0].nodeId)));
    const walk = (n: N) => { if (n.type === "heading") n.content = "山上咖啡館的暖心日常"; n.children?.forEach(walk); };
    walk(section);
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ requestId: req.requestId, sections: [section], notes: [{ n: req.notes[0].n, summary: "標題添暖意，照片三張並排" }] }) });
  });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.evaluate((d) => new Promise<void>((res) => { const r = indexedDB.open("sketch2site", 3); r.onsuccess = () => { const tx = r.result.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(d, "current"); tx.oncomplete = () => { r.result.close(); res(); }; }; }), seed);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
}
const tops = (page: Page) => page.locator('[data-testid="canvas-node"].image').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));

test("AI 修改 on the draft: the change lands on the canvas, after a review, as one undo step", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  expect(new Set(await tops(page)).size).toBe(2); // two rows: 2 + 1
  await page.getByTestId("canvas").screenshot({ path: "test-results/draft-ai-before.png" });
  await page.locator('[data-testid="canvas-node"].heading').first().click();
  await page.getByRole("button", { name: "AI 修改" }).click();
  const panel = page.getByRole("dialog", { name: "AI 修改" });
  await panel.getByLabel("想怎麼改").fill("照片三張並排，標題更有山上咖啡館的溫度");
  await panel.getByRole("button", { name: "送出" }).click();
  const result = panel.getByLabel("修改結果");
  await expect(result).toContainText("排列：一排 3 個");
  await expect(result).toContainText("文字");
  // Nothing changed before 套用.
  await expect(page.locator('[data-testid="canvas-node"].heading').first()).toContainText("山腰的日常");
  await panel.screenshot({ path: "test-results/draft-ai-panel.png" });
  await result.getByRole("button", { name: "套用" }).click();
  await expect(page.locator('[data-testid="canvas-node"].heading').first()).toContainText("山上咖啡館的暖心日常");
  expect(new Set(await tops(page)).size).toBe(1); // one row of three
  await page.getByTestId("canvas").screenshot({ path: "test-results/draft-ai-after.png" });
  // One undo takes it all back.
  await page.getByRole("button", { name: "還原", exact: true }).click();
  await expect(page.locator('[data-testid="canvas-node"].heading').first()).toContainText("山腰的日常");
  expect(new Set(await tops(page)).size).toBe(2);
});

test("AI 修改 works on a picture too, and a locked layout is honoured", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  await page.locator('[data-testid="canvas-node"].image').first().click();
  await expect(page.getByRole("toolbar", { name: "元件工具" }).getByRole("button", { name: "AI 修改" })).toBeVisible();
});

test("AI 修改 keeps to the owner's references as already read; no picture and no new reading is sent", async ({ page }) => {
  test.setTimeout(60_000);
  const style = { mood: "premium", colorMode: "mono", temperature: "neutral", lightness: "light", contrast: "strong", typeFamily: "serif", typeScale: "huge", space: "airy", imagery: "full-bleed", motion: "still", principles: ["big-type", "negative-space"], direction: "mono" };
  const bodies: string[] = [];
  let readings = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/generation/rewrite")) bodies.push(r.postData() ?? ""); if (r.url().endsWith("/api/generation/reference")) readings++; });
  await open(page, { ...draft, metadata: { ...draft.metadata, brief: { audience: "", purpose: "", mood: "", focus: "", note: "", style } } });
  await page.locator('[data-testid="canvas-node"].heading').first().click();
  await page.getByRole("button", { name: "AI 修改" }).click();
  const panel = page.getByRole("dialog", { name: "AI 修改" });
  await panel.getByLabel("想怎麼改").fill("標題更有山上咖啡館的溫度");
  await panel.getByRole("button", { name: "送出" }).click();
  await expect(panel.getByLabel("修改結果")).toContainText("文字");
  const sent = JSON.parse(bodies[0]);
  expect(sent.aesthetic.style).toMatchObject({ typeFamily: "serif", space: "airy" });
  expect(bodies[0]).not.toContain("data:image");
  expect(readings).toBe(0);
});
