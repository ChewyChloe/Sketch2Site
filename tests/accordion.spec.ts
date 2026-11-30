import { test, expect } from "@playwright/test";
import { openWebsiteWorkspace } from "./helpers/workbench";

// Questions that open and close (the 詳情收合 component as an accordion row): it opens with a click
// and with the keyboard, the answer is hidden until then, and it fits a phone without sideways scroll.
const uid = (n: number) => `77000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const st = (padding = "none") => ({ gap: "medium", padding, align: "start", tone: "plain", width: "full" });
const p = (n: number, content: string) => ({ id: uid(n), type: "paragraph", content, style: st(), effects: [] });
const card = (n: number, q: string, a: string) => ({ id: uid(n), type: "card", style: st("medium"), effects: [{ presetId: "disclosure-panel", presetVersion: 1, targetId: uid(n), validatedControls: { presentation: "disclosure", durationMs: 240 } }], children: [p(n + 1, q), p(n + 2, a)] });
const site = {
  schemaVersion: 2, metadata: { title: "攝影社招生", language: "zh-Hant" }, typography: "sans", styles: "neutral", responsive: { mobileColumns: 1, desktopColumns: 1 },
  sections: [{ id: uid(1), type: "section", role: "faq", style: st("medium"), effects: [], children: [{ id: uid(2), type: "container", style: st(), effects: [], children: [
    { id: uid(3), type: "heading", level: 2, content: "常見問題", style: st(), effects: [] },
    { id: uid(4), type: "stack", style: st(), effects: [], children: [card(10, "要自備相機嗎？", "不用，手機就可以。"), card(20, "社課需要多少時間？", "每週一次、兩小時。")] },
  ] }] }],
};
async function load(page: import("@playwright/test").Page) {
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await openWebsiteWorkspace(page);
  await page.getByLabel("載入頁面檔案").setInputFiles({ name: "site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(site)) });
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
}

test("an answer opens with a click and with the keyboard, and closes again", async ({ page }) => {
  await load(page);
  await page.getByRole("button", { name: "預覽", exact: true }).or(page.getByRole("tab", { name: "預覽", exact: true })).first().click();
  const frame = page.getByTestId("preview-frame");
  const toggles = frame.getByRole("button", { name: "展開內容" });
  await expect(toggles).toHaveCount(2);
  await expect(frame.getByText("不用，手機就可以。")).toBeHidden();
  await toggles.first().click();
  await expect(frame.getByText("不用，手機就可以。")).toBeVisible();
  await expect(frame.getByRole("button", { name: "收合內容" })).toHaveAttribute("aria-expanded", "true");
  // Keyboard: the second question, Enter to open, Space to close.
  const second = frame.getByRole("button", { name: "展開內容" });
  await second.focus();
  await page.keyboard.press("Enter");
  await expect(frame.getByText("每週一次、兩小時。")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(frame.getByText("每週一次、兩小時。")).toBeHidden();
  // The control is a round button, large enough to touch.
  const box = (await frame.getByRole("button", { name: "收合內容" }).boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(Math.abs(box.width - box.height)).toBeLessThan(2);
});

test("phone width: the questions fit and open without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  await page.getByRole("button", { name: "預覽", exact: true }).or(page.getByRole("tab", { name: "預覽", exact: true })).first().click();
  const frame = page.getByTestId("preview-frame");
  await frame.getByRole("button", { name: "展開內容" }).first().click();
  await expect(frame.getByText("不用，手機就可以。")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
