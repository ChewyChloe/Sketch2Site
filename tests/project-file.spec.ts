import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { openWebsiteWorkspace, pageAction } from "./helpers/workbench";

// A whole project as one file (2026-12-01): download it in one browser, open it in another (a
// fresh context stands in for the Preview site). Draft, site, versions and the owner's own
// pictures come back; a file whose picture does not match its record is refused.
const uid = (n: number) => `76000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const styleOf = () => ({ gap: "medium", padding: "medium", align: "start", tone: "plain", width: "full" });
const site = (heading: string, src: string) => ({
  schemaVersion: 2, metadata: { title: "小島咖啡", language: "zh-Hant" }, typography: "sans", styles: "neutral", responsive: { mobileColumns: 1, desktopColumns: 1 },
  sections: [{ id: uid(1), type: "section", style: styleOf(), effects: [], children: [
    { id: uid(2), type: "heading", level: 1, content: heading, style: styleOf(), effects: [] },
    { id: uid(3), type: "image", src, alt: "店裡的吧台", style: styleOf(), effects: [] },
  ] }],
});

test("download a project file and open it in another browser", async ({ page, browser }) => {
  page.on("dialog", (d) => d.accept());
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  // An own upload, so the file carries a real stored picture.
  const photo = await readFile("public/assets/samples/cafe.jpg");
  const ref = await page.evaluate(async (bytes) => {
    const { importImage } = await import("/src/assets.ts");
    return (await importImage(new File([new Uint8Array(bytes)], "bar.jpg", { type: "image/jpeg" }))).ref;
  }, [...photo]);
  await openWebsiteWorkspace(page);
  await page.getByLabel("載入頁面檔案").setInputFiles({ name: "site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(site("帶走的標題", ref))) });
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
  await pageAction(page, "版本紀錄");
  const panel = page.getByRole("dialog", { name: "網站版本" });
  await panel.getByLabel("版本名稱").fill("搬家前");
  await panel.getByRole("button", { name: "存成新版本" }).click();
  await panel.getByRole("button", { name: "關閉版本" }).click();
  const download = page.waitForEvent("download");
  await pageAction(page, "下載專案檔");
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.sketch2site\.json$/);
  const text = await readFile((await file.path())!, "utf8");
  const saved = JSON.parse(text);
  expect(saved.pictures.map((p: { ref: string; own: boolean }) => [p.ref, p.own])).toEqual([[ref, true]]);
  await expect(page.locator(".preview-notice, [role=status]").filter({ hasText: "已下載專案檔" }).first()).toBeVisible();

  // Another browser.
  const other = await browser.newContext();
  const tab = await other.newPage();
  tab.on("dialog", (d) => d.accept());
  await tab.goto("/?draft");
  await expect(tab.getByRole("status")).toContainText("草稿已就緒");
  await openWebsiteWorkspace(tab);
  // A tampered picture is refused and nothing is added.
  const bad = { ...saved, pictures: [{ ...saved.pictures[0], ref: ref.replace(/[0-9a-f]{8}\./, "00000000.") }] };
  await tab.getByLabel("開啟專案檔").setInputFiles({ name: "bad.sketch2site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(bad)) });
  await expect(tab.getByText("專案檔裡的圖片和記錄不符")).toBeVisible();
  // Opening reloads the app: wait for that new load, not the one already done.
  const reloaded = tab.waitForEvent("load");
  await tab.getByLabel("開啟專案檔").setInputFiles({ name: "ok.sketch2site.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await reloaded;
  await openWebsiteWorkspace(tab);
  const frame = tab.getByTestId("preview-frame");
  await expect(frame.getByRole("heading", { name: "帶走的標題" })).toBeVisible();
  // The picture came with the file and shows (decoded, not a broken image).
  const img = frame.getByRole("img", { name: "店裡的吧台" });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  await expect(tab.locator(".project-name")).toHaveValue("未命名草稿");
  await pageAction(tab, "版本紀錄");
  await expect(tab.getByRole("dialog", { name: "網站版本" })).toContainText("搬家前");
  // The picture is the owner's own upload there too.
  expect(await tab.evaluate(async (r) => (await import("/src/assets.ts")).isOwnUpload(r), ref)).toBe(true);
  await other.close();
});
