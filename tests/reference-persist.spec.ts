import { test, expect } from "@playwright/test";
import { openBriefExtras } from "./helpers/workbench";
// Reference pictures belong to the project (2026-11-29): closing the panel, reloading the browser
// or undoing an edit never loses them, each keeps its own purpose, and the AI's reading of the
// same pictures is reused instead of asked again.
async function openBrief(page: import("@playwright/test").Page, fresh = true) {
  if (fresh) {
    await page.goto("/?draft");
    await expect(page.getByRole("status")).toContainText("草稿已就緒");
    for (const n of ["首屏介紹", "三欄特色"]) await page.getByRole("button", { name: "新增區塊：" + n }).click();
  }
  await page.getByRole("button", { name: "描述網站" }).click();
  const panel = page.getByRole("dialog", { name: "描述你的網站" });
  await openBriefExtras(panel);
  return panel;
}
const style = { mood: "premium", colorMode: "mono", temperature: "neutral", lightness: "light", contrast: "strong", typeFamily: "sans", typeScale: "huge", space: "airy", imagery: "full-bleed", motion: "still", principles: ["big-type", "negative-space"], direction: "mono" };

test("references survive closing the panel, a reload and undo; purposes stay per picture", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  let panel = await openBrief(page);
  await panel.getByLabel("選參考圖").setInputFiles(["public/assets/samples/camera.jpg", "public/assets/samples/cafe.jpg"]);
  const thumbs = () => panel.getByRole("list", { name: "已選的參考圖" }).getByRole("img");
  await expect(thumbs()).toHaveCount(2);
  // The second picture is for spacing only.
  await panel.getByText("用途：整體風格").nth(1).click();
  const second = panel.getByRole("group", { name: "第 2 張參考圖用途" });
  await second.getByLabel("留白與間距").check();
  await second.getByLabel("整體風格").uncheck();
  await expect(panel.getByText("用途：留白與間距")).toBeVisible();

  await panel.getByRole("button", { name: "關閉" }).click();
  panel = await openBrief(page, false);
  await expect(thumbs()).toHaveCount(2);
  await expect(panel.getByText("用途：留白與間距")).toBeVisible();
  await panel.getByRole("button", { name: "關閉" }).click();

  // An ordinary edit, then undo: the pictures are not part of the edit history.
  await page.getByRole("button", { name: "新增區塊：行動呼籲" }).click();
  await page.keyboard.press("Control+z");

  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  panel = await openBrief(page, false);
  await expect(thumbs()).toHaveCount(2);
  await expect(panel.getByText("用途：整體風格")).toHaveCount(1);
  await expect(panel.getByText("用途：留白與間距")).toBeVisible();
  // Stored as local assets (IndexedDB), never in localStorage.
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  expect(stored).not.toContain("data:image");

  await panel.getByRole("button", { name: "移除第 1 張參考圖" }).click();
  await expect(thumbs()).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  panel = await openBrief(page, false);
  await expect(thumbs()).toHaveCount(1);
  await expect(panel.getByText("用途：留白與間距")).toBeVisible();
});

test("the AI's reading of the same pictures is reused after a reload; a changed purpose asks again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route(/\/api\/generation\/ready$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true }) }));
  let asked = 0;
  await page.route(/\/api\/generation\/reference$/, async (r) => {
    asked++;
    const req = JSON.parse(r.request().postData() ?? "{}");
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ requestId: req.requestId, style }) });
  });
  // The layout request itself is not under test here.
  await page.route(/\/api\/generation$/, (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "TEST_STOP" }) }));
  let panel = await openBrief(page);
  await panel.getByLabel("選參考圖").setInputFiles("public/assets/samples/cafe.jpg");
  await expect(panel.getByRole("img", { name: "參考圖片縮圖 1" })).toBeVisible();
  const go = async () => {
    await panel.getByRole("button", { name: "查看生成計畫" }).click();
    await panel.getByRole("button", { name: "確認生成" }).click();
  };
  await go();
  await expect.poll(() => asked).toBe(1);
  // `asked` counts the request when it is sent; the reading is reused only once its answer is
  // stored with the project, so wait for that before reloading.
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((res) => { const r = indexedDB.open("sketch2site"); r.onsuccess = () => { const g = r.result.transaction("drafts").objectStore("drafts").get("current"); g.onsuccess = () => { res(Boolean(g.result?.metadata?.referenceAnalysis)); r.result.close(); }; }; }))).toBe(true);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  panel = await openBrief(page, false);
  await expect(panel.getByRole("img", { name: "參考圖片縮圖 1" })).toBeVisible();
  await go();
  await page.waitForTimeout(800);
  expect(asked).toBe(1);

  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  panel = await openBrief(page, false);
  await panel.getByText("用途：整體風格").click();
  await panel.getByRole("group", { name: "第 1 張參考圖用途" }).getByLabel("配色").check();
  await go();
  await expect.poll(() => asked).toBe(2);
});
