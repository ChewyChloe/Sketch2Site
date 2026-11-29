import { test, expect } from "@playwright/test";
import { openWebsiteWorkspace, pageAction } from "./helpers/workbench";

// Visual Critic: measured on the drawn page; one checked batch of fixes, applied once, undoable.
const uid = (n: number) => `77000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const styleOf = (extra = {}) => ({ gap: "none", padding: "medium", align: "start", tone: "plain", width: "full", ...extra });
const long = "我們每天早上在店裡烘一小批豆子，從生豆挑選、烘焙曲線到靜置天數都自己記錄，讓每一杯咖啡都喝得到剛出爐的香氣，也歡迎你在吧台邊和我們聊聊今天的豆子。".repeat(2);
const site = {
  schemaVersion: 2, metadata: { title: "小島咖啡", language: "zh-Hant" }, typography: "sans", styles: "neutral", responsive: { mobileColumns: 1, desktopColumns: 1 },
  sections: [1, 2, 3, 4].map((k) => ({ id: uid(k * 10), type: "section", style: styleOf(), effects: [], children: [
    { id: uid(k * 10 + 1), type: "heading", level: k === 1 ? 1 : 2, content: ["小島咖啡", "我們的豆子", "店裡的座位", "來坐坐"][k - 1], style: styleOf(), effects: [] },
    { id: uid(k * 10 + 2), type: "paragraph", content: k === 2 ? long : "週一到週六早上八點開門。", style: styleOf(), effects: [] },
  ] })),
};

test("finds long lines, a repeated background and crowding; fixes them once, in one undo step", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await openWebsiteWorkspace(page);
  await page.getByLabel("載入頁面檔案").setInputFiles({ name: "site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(site)) });
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
  await pageAction(page, "上線前檢查");
  const panel = page.getByRole("dialog", { name: "上線前檢查" });
  const critic = panel.getByRole("region", { name: "畫面建議" });
  await expect(critic).toContainText("一行字太長");
  await expect(critic).toContainText("連續三段同一個底色");
  await expect(critic).toContainText("內容擠在一起");
  await critic.scrollIntoViewIfNeeded();
  await panel.screenshot({ path: "test-results/visual-critic.png" });
  const fix = critic.getByRole("button", { name: /一次修正/ });
  await fix.click();
  await expect(fix).toBeDisabled();
  await expect(fix).toHaveText(/已一次修正/);
  await page.keyboard.press("Escape");
  const p2 = page.locator(`.preview-frame [data-page-id="${uid(22)}"]`), s3 = page.locator(`.preview-frame [data-page-id="${uid(20)}"]`);
  await expect(p2).toHaveClass(/width-content/);
  await expect(s3).toHaveClass(/tone-soft/);
  // One undo takes the whole batch back.
  await page.getByRole("button", { name: "撤銷修改", exact: true }).click();
  await expect(p2).not.toHaveClass(/width-content/);
  await expect(s3).not.toHaveClass(/tone-soft/);
});

test("AI looks at a picture of the page: scores, checked fixes applied once, advice it cannot apply stays advice", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const sent: { image?: string; page?: unknown }[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/generation/critic")) sent.push(JSON.parse(r.postData() ?? "{}")); });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await openWebsiteWorkspace(page);
  await page.getByLabel("載入頁面檔案").setInputFiles({ name: "site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(site)) });
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
  await pageAction(page, "上線前檢查");
  const panel = page.getByRole("dialog", { name: "上線前檢查" });
  const ai = panel.getByRole("region", { name: "AI 看畫面" });
  await ai.getByRole("button", { name: "請 AI 看一眼畫面" }).click();
  await expect(ai.getByRole("button", { name: "AI 已看過這一版" })).toBeDisabled();
  // A small JPEG drawn from the page itself (no screen capture).
  expect(sent).toHaveLength(1);
  expect(sent[0].image).toMatch(/^data:image\/jpeg;base64,\/9j/);
  const scores = ai.getByRole("list", { name: "AI 評分" }).getByRole("listitem");
  // No reference pictures were sent, so the reference score is not shown (6 of the 7 dimensions).
  await expect(scores).toHaveCount(6);
  await expect(scores.first()).toContainText("藝術方向與品牌個性");
  const advice = ai.getByRole("region", { name: "需要手動調整" });
  await expect(advice).toContainText("保留照片原色");
  await expect(advice).toContainText("沒有自動修正");
  const critic = panel.getByRole("region", { name: "畫面建議" });
  await expect(critic).toContainText("段落節奏太平");
  await panel.screenshot({ path: "test-results/visual-critic-ai.png" });
  await critic.getByRole("button", { name: /一次修正/ }).click();
  await page.keyboard.press("Escape");
  const second = page.locator(`.preview-frame [data-page-id="${uid(20)}"]`);
  await expect(second).toHaveClass(/tone-soft/);
  // The notice counts only fixes whose check on the drawn page shows the problem addressed.
  await expect(page.getByText(/已套用 1 項，畫面上都確認改善/)).toBeVisible();
  await page.getByRole("button", { name: "撤銷修改", exact: true }).click();
  await expect(second).not.toHaveClass(/tone-soft/);
});

test("AI design fixes: choose one, check it on the drawn page, compare before / after, reject it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // The critic answer as the server returns it (trusted mapping already applied): two fixes.
  const roomy = { operation: "set-space", targetId: uid(20), payload: { padBlock: 140 } };
  const tone = { operation: "set-style", targetId: uid(30), payload: { tone: "soft" } };
  await page.route(/\/api\/generation\/critic$/, async (r) => {
    const req = JSON.parse(r.request().postData() ?? "{}");
    const sc = { score: 3, note: "測試用" };
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ requestId: req.requestId, overall: "測試用回答", usage: {}, critic: {
      scores: { artDirection: sc, composition: sc, typography: sc, imagery: sc, rhythm: sc, genericAI: sc, referenceFidelity: sc }, advice: [],
      findings: [
        { id: "ai:crowded:section-space:looser", title: "太擠", why: "段落上下太擠", targetId: uid(20), fixed: true, patches: [roomy], probe: { kind: "space", targetId: uid(20), prop: "padding-block", px: 140 } },
        { id: "ai:flat-rhythm:" + uid(30), title: "段落節奏太平", why: "連續同色", targetId: uid(30), fixed: true, patches: [tone], probe: { kind: "drawn", targetId: uid(30) } },
      ],
      patches: [roomy, tone],
    } }) });
  });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await openWebsiteWorkspace(page);
  await page.getByLabel("載入頁面檔案").setInputFiles({ name: "site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(site)) });
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
  await pageAction(page, "上線前檢查");
  const panel = page.getByRole("dialog", { name: "上線前檢查" });
  await panel.getByRole("button", { name: "請 AI 看一眼畫面" }).click();
  const critic = panel.getByRole("region", { name: "畫面建議" });
  await expect(critic.getByRole("checkbox", { name: "套用這項修正：太擠" })).toBeChecked();
  // Reject the second fix; only the chosen one is applied.
  await critic.getByRole("checkbox", { name: "套用這項修正：段落節奏太平" }).uncheck();
  await critic.getByRole("button", { name: "套用選取的 1 項" }).click();
  await expect(critic).toContainText("已確認改善：上下留白 140px");
  const s2 = page.locator(`.preview-frame [data-page-id="${uid(20)}"]`), s3 = page.locator(`.preview-frame [data-page-id="${uid(30)}"]`);
  await expect(s2).toHaveCSS("padding-top", "140px");
  await expect(s3).not.toHaveClass(/tone-soft/);
  await panel.screenshot({ path: "test-results/visual-critic-choose.png" });
  // Before / after, then reject the change: the page goes back.
  await critic.getByRole("button", { name: "看修改前後" }).click();
  const compare = page.getByRole("dialog", { name: "AI 改了這些地方" });
  await expect(compare).toBeVisible();
  await compare.getByRole("button", { name: "不要這個修改" }).click();
  await expect(s2).not.toHaveAttribute("data-space-pad");
});
