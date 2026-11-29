import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { exportSite } from "./helpers/workbench";
// 找圖片 through the real local server routes (owner session, CSRF, checks, credits) with the test
// server's stand-ins for Logo.dev and OpenAI Images (Mock: no network, no key, no cost). Unsplash
// was removed (2026-11-30): a project that already has an Unsplash photo still shows it with its
// credit. Picture hosts are answered locally. Shows: ranking for the frame, that old photo with its
// credit on the site, a real logo only (no monogram), a generated picture only after confirming the
// estimate, the drawn frame kept, and the credits in the React export.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const node = (n: number, type: string, x: number, y: number, width: number, height: number, content: string, extra: Record<string, unknown> = {}) =>
  ({ id: id(n), type, x, y, width, height, content, effects: [], parentId: null, assetId: null, zIndex: n, ...extra });
const draft = {
  schemaVersion: 1, constraints: [],
  metadata: { name: "山腰咖啡", width: 1440, height: 1200, layoutMode: "keep", assetCredits: { "unsplash:mockwide2": { source: "unsplash", id: "mockwide2", title: "Mock photo mockwide2", creator: "Mock Photographer 2", creatorUrl: "https://unsplash.com/@mock2?utm_source=sketch2site&utm_medium=referral", landingUrl: "https://unsplash.com/photos/mockwide2?utm_source=sketch2site&utm_medium=referral", imageUrl: "https://images.unsplash.com/photo-mockwide2?ixid=mock123&w=1080&fit=max", license: "unsplash" } } },
  nodes: [
    node(1, "heading", 80, 60, 800, 90, "山腰咖啡"),
    // Placed with Unsplash before it was removed: kept, shown from Unsplash, credited.
    node(2, "image", 80, 200, 640, 360, "窗邊的咖啡", { assetId: "unsplash:mockwide2" }),
    node(3, "image", 760, 200, 240, 120, "合作夥伴標誌", { assetId: "/assets/workspace.svg" }),
    node(4, "image", 1040, 200, 300, 300, "店裡的一角", { assetId: "/assets/workspace.svg" }),
    node(5, "text", 80, 620, 600, 80, "每天早上八點開門。"),
  ],
};
async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const jpeg = readFileSync("public/assets/samples/coffee-pourover.jpg");
  await page.route(/^https:\/\/images\.unsplash\.com\//, (r) => r.fulfill({ contentType: "image/jpeg", body: jpeg }));
  await page.route(/^https:\/\/api\.openverse\.org\/v1\/images\/.+\/thumb\//, (r) => r.fulfill({ contentType: "image/jpeg", body: jpeg }));
  // Logo.dev: a real logo for example-cafe.com, a 404 (no monogram) for anything else.
  await page.route(/^https:\/\/img\.logo\.dev\//, (r) => r.request().url().includes("/example-cafe.com?") ? r.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAEklEQVR4nGNQSHD4jw8zjAwFAFO/b8G3O5ntAAAAAElFTkSuQmCC", "base64") }) : r.fulfill({ status: 404, body: "" }));
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.evaluate((d) => new Promise<void>((res) => { const r = indexedDB.open("sketch2site", 3); r.onsuccess = () => { const tx = r.result.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(d, "current"); tx.oncomplete = () => { r.result.close(); res(); }; }; }), draft);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
}
const frame = (page: Page, alt: string) => page.locator('[data-testid="canvas-node"].image').filter({ has: page.locator(`[aria-label^="${alt}"], img[alt="${alt}"]`) });
async function pickerFor(page: Page, alt: string) {
  await frame(page, alt).first().click();
  await page.getByRole("button", { name: /^(找圖片|換圖片)$/ }).click();
  return page.getByRole("dialog", { name: "找圖片" });
}

test("找圖片: an old Unsplash photo kept, a logo and a generated picture, each with its credit, frame kept, in the site and the export", async ({ page }) => {
  test.setTimeout(180_000);
  const generations: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/generation/assets/image")) generations.push(r.postData() ?? ""); });
  await open(page);

  // The old Unsplash photo still shows on the canvas; the picker no longer offers Unsplash.
  await expect(frame(page, "窗邊的咖啡").locator("img")).toHaveAttribute("src", /^https:\/\/images\.unsplash\.com\/photo-mockwide2\?ixid=mock123/);
  let picker = await pickerFor(page, "窗邊的咖啡");
  await expect(picker.getByRole("tablist", { name: "圖片來源" }).getByRole("tab")).toHaveText(["免費圖庫", "品牌標誌", "AI 生成", "上傳"]);
  await expect(picker).toContainText("相框 640×360");
  await picker.getByRole("button", { name: "關閉" }).click();

  // Logo.dev: a domain with no real logo is refused (no monogram); a real one is placed.
  picker = await pickerFor(page, "合作夥伴標誌");
  await expect(picker.getByRole("tab", { name: "品牌標誌" })).toHaveAttribute("aria-selected", "true");
  await picker.getByLabel("品牌網域").fill("no-such-brand.com");
  await picker.getByRole("button", { name: "查詢" }).click();
  await expect(picker).toContainText("沒有這個品牌的真正標誌");
  await expect(picker.getByRole("button", { name: /使用 .* 的標誌/ })).toBeDisabled();
  await picker.getByLabel("品牌網域").fill("example-cafe.com");
  await picker.getByRole("button", { name: "查詢" }).click();
  await picker.getByRole("button", { name: "使用 example-cafe.com 的標誌" }).click();
  await expect(frame(page, "合作夥伴標誌").locator("img")).toHaveAttribute("src", /^https:\/\/img\.logo\.dev\/example-cafe\.com\?token=pk_mockpublishable&.*fallback=404/);

  // AI 生成: nothing is sent before the estimate is confirmed; then one request, stored locally.
  picker = await pickerFor(page, "店裡的一角");
  await picker.getByRole("tab", { name: "AI 生成" }).click();
  await picker.getByLabel("想要的畫面").fill("a quiet corner of a small cafe with plants, morning light");
  await expect(picker).toContainText("1024x1024");
  await picker.getByRole("button", { name: "生成一張" }).click();
  await expect(picker.getByRole("group", { name: "確認費用" })).toContainText("US$ 0.011");
  expect(generations).toEqual([]);
  await picker.getByRole("button", { name: "確認生成" }).click();
  await expect(picker).toBeHidden();
  expect(generations).toHaveLength(1);
  expect(JSON.parse(generations[0])).toMatchObject({ size: "1024x1024", quality: "low", confirmedUsd: 0.011 });
  await expect(frame(page, "店裡的一角").locator("img")).toHaveAttribute("src", /^blob:/);
  await page.getByTestId("canvas").screenshot({ path: "test-results/image-picker-canvas.png" });

  // The site: the hotlinked photo and logo, the credit line, the drawn frames kept.
  await page.getByRole("button", { name: "生成網站", exact: true }).click();
  const candidate = page.getByRole("main", { name: "生成候選預覽" });
  await expect(candidate).toBeVisible();
  await candidate.getByRole("button", { name: "使用此版本", exact: true }).click();
  await expect(candidate).toBeHidden();
  const site = page.getByTestId("preview-frame").locator(".rendered-page").first();
  const photo = site.locator('img[src^="https://images.unsplash.com/photo-mockwide2"]');
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toBeVisible();
  const box = (await photo.boundingBox())!;
  expect(Math.abs(box.width / box.height - 640 / 360)).toBeLessThan(0.03);
  const credits = site.locator(".page-credits");
  await expect(credits).toContainText("Photos by Mock Photographer 2 on Unsplash");
  await expect(credits).toContainText("Logos provided by Logo.dev");
  await expect(credits.getByRole("link", { name: "Mock Photographer 2" })).toHaveAttribute("href", "https://unsplash.com/@mock2?utm_source=sketch2site&utm_medium=referral");
  const logo = site.locator('img[src^="https://img.logo.dev/example-cafe.com"]');
  // A logo fills its drawn frame (shown whole), never left at its tiny file size.
  const logoBox = (await logo.boundingBox())!;
  expect(logoBox.width).toBeGreaterThan(100);
  expect(Math.abs(logoBox.width / logoBox.height - 2)).toBeLessThan(0.05);
  await page.getByTestId("preview-frame").screenshot({ path: "test-results/image-picker-site.png" });

  // React export: credits kept, the Unsplash photo and the logo are not copied in (hotlinked).
  const download = page.waitForEvent("download");
  await exportSite(page);
  const file = await download;
  const { mkdtemp, readFile, readdir } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "picker-")), zip = join(dir, "site.zip");
  await file.saveAs(zip);
  const { execFileSync } = await import("node:child_process");
  execFileSync("python3", ["-c", "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", zip, join(dir, "site")]);
  const creditsMd = await readFile(join(dir, "site", "CREDITS.md"), "utf8");
  expect(creditsMd).toContain("Photo by Mock Photographer 2");
  expect(creditsMd).toContain("Logos provided by Logo.dev");
  expect(creditsMd).toContain("made with OpenAI Images (gpt-image-2)");
  const pageJson = await readFile(join(dir, "site", "src", "page.json"), "utf8");
  expect(pageJson).toContain('"unsplash:mockwide2"');
  const local = await readdir(join(dir, "site", "public", "assets", "local")).catch(() => [] as string[]);
  expect(local).toHaveLength(1); // only the generated picture is a file
});

test("找圖片, free library: English words, results for the frame's shape, a licensed picture stored locally with its credit", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  const picker = await pickerFor(page, "店裡的一角");
  await expect(picker.getByRole("tab", { name: "免費圖庫" })).toHaveAttribute("aria-selected", "true");
  await picker.getByLabel("英文關鍵字").fill("咖啡");
  await picker.getByRole("button", { name: "搜尋" }).click();
  await expect(picker).toContainText("請用英文關鍵字");
  await picker.getByLabel("英文關鍵字").fill("pour over coffee");
  await picker.getByRole("button", { name: "搜尋" }).click();
  const results = picker.getByRole("list", { name: "圖庫結果" }).locator(":scope > li");
  await expect(results).toHaveCount(2);
  await expect(results.first()).toContainText("Mock creator 1・CC0");
  // Keyboard: the source tabs move with the arrow keys.
  await picker.getByRole("tab", { name: "免費圖庫" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(picker.getByRole("tab", { name: "品牌標誌" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await results.first().getByRole("button").click();
  await expect(picker).toBeHidden();
  await expect(frame(page, "店裡的一角").locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByRole("status").last()).toContainText("CC0");
});
