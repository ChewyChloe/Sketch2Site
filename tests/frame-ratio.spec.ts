import { test, expect, type Page } from "@playwright/test";
import { exportSite } from "./helpers/workbench";
// The frames the owner drew keep their own ratio on the site (保留構圖): 400×280 stays 10:7, not a
// theme's 4:3; 16:9, 1:1 and tall frames in one row keep their differences; screenshots and a
// see-through logo are shown whole, photos fill their frame around the chosen focus point.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const node = (n: number, type: string, x: number, y: number, width: number, height: number, content: string, extra: Record<string, unknown> = {}) =>
  ({ id: id(n), type, x, y, width, height, content, effects: [], parentId: null, assetId: null, zIndex: n, ...extra });
const img = (n: number, x: number, y: number, w: number, h: number, alt: string, asset: string, extra: Record<string, unknown> = {}) => node(n, "image", x, y, w, h, alt, { assetId: asset, ...extra });

const frames: Record<string, [number, number]> = {
  "窗邊座位": [400, 280], "儀表板截圖": [400, 280], "直式成果頁": [400, 280],
  "寬幅照片": [640, 360], "方形照片": [300, 300], "直式照片": [240, 320],
  "焦點在左": [400, 280], "透明標誌": [240, 120],
};
const draft = (logo: string) => ({
  schemaVersion: 1,
  metadata: { name: "比例測試", width: 1440, height: 1900, layoutMode: "keep" },
  constraints: [],
  nodes: [
    node(1, "heading", 80, 60, 800, 90, "圖片框比例"),
    // Three equal 400×280 frames: a photo, a landscape screenshot and a tall screenshot.
    img(2, 80, 200, 400, 280, "窗邊座位", "/assets/samples/camera.jpg"),
    img(3, 520, 200, 400, 280, "儀表板截圖", "/assets/samples/course-dashboard.jpg"),
    img(4, 960, 200, 400, 280, "直式成果頁", "/assets/samples/course-result.jpg"),
    node(5, "heading", 80, 560, 800, 80, "不同尺寸同一排"),
    img(6, 80, 680, 640, 360, "寬幅照片", "/assets/samples/coffee-tonic.jpg"),
    img(7, 760, 680, 300, 300, "方形照片", "/assets/samples/coffee-pourover.jpg"),
    img(8, 1100, 680, 240, 320, "直式照片", "/assets/samples/club-exhibit.jpg"),
    node(9, "heading", 80, 1120, 800, 80, "焦點與標誌"),
    img(10, 80, 1240, 400, 280, "焦點在左", "/assets/samples/cafe.jpg", { look: { focusX: 10, focusY: 50 } }),
    img(11, 560, 1240, 240, 120, "透明標誌", logo),
  ],
});

async function seed(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/(status|ready)$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: false }) }));
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  // A see-through PNG logo, stored the way an import stores it.
  const logo = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 200; c.height = 100;
    const x = c.getContext("2d")!; x.fillStyle = "#c0392b"; x.beginPath(); x.arc(50, 50, 40, 0, Math.PI * 2); x.fill(); x.fillRect(100, 30, 90, 40);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
    const m = await import("/src/assets.ts");
    return (await m.storeAsset(blob, 200, 100)).ref as string;
  });
  await page.evaluate((d) => new Promise<void>((res, rej) => {
    const r = indexedDB.open("sketch2site", 3);
    r.onsuccess = () => { const tx = r.result.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(d, "current"); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
  }), draft(logo));
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
}

/** Each picture's drawn box ratio, fit and kind on a rendered page. */
const measure = (root: import("@playwright/test").Locator) => root.evaluate(async (el) => {
  await new Promise((r) => setTimeout(r, 300));
  const out: Record<string, { ratio: number; fit: string; kind: string; pos: string; width: number }> = {};
  for (const box of el.querySelectorAll<HTMLElement>(".page-image")) {
    const i = box.querySelector("img");
    if (!i) continue;
    const r = i.getBoundingClientRect(), s = getComputedStyle(i);
    out[i.alt] = { ratio: Math.round((r.width / r.height) * 100) / 100, fit: s.objectFit, kind: box.dataset.kind ?? "", pos: s.objectPosition, width: r.width };
  }
  return out;
});
const expectRatios = (got: Record<string, { ratio: number; fit: string; kind: string; pos: string; width: number }>) => {
  // The row drawn 640 / 300 / 240 wide keeps those proportions (not three equal columns).
  expect(Math.abs(got["寬幅照片"].width / got["方形照片"].width - 640 / 300)).toBeLessThan(0.12);
  expect(Math.abs(got["方形照片"].width / got["直式照片"].width - 300 / 240)).toBeLessThan(0.12);
  for (const [alt, [w, h]] of Object.entries(frames)) expect(Math.abs(got[alt].ratio - w / h), alt).toBeLessThan(0.03);
  expect(got["儀表板截圖"].fit).toBe("contain");
  expect(got["直式成果頁"].fit).toBe("contain");
  expect(got["透明標誌"].kind).toBe("graphic");
  expect(got["透明標誌"].fit).toBe("contain");
  expect(got["窗邊座位"].fit).toBe("cover");
};

test("drawn frame ratios survive generation, every direction and the React export", async ({ page }) => {
  test.setTimeout(240_000);
  await seed(page);
  await page.getByRole("button", { name: "生成網站", exact: true }).click();
  const candidate = page.getByRole("main", { name: "生成候選預覽" });
  await expect(candidate).toBeVisible();
  const site = candidate.locator(".preview-frame").last().locator(".rendered-page").first();
  await expect(site).toHaveAttribute("data-layout-freedom", "keep");
  // Pictures load lazily: bring each into view so its kind (photo, screenshot, graphic) is read.
  const loadAll = async () => {
    const main = page.locator(".preview-frame").last();
    for (const b of await main.locator(".page-image img").all()) await b.scrollIntoViewIfNeeded({ timeout: 5000 });
    await page.waitForFunction(() => [...[...document.querySelectorAll(".preview-frame")].at(-1)!.querySelectorAll(".page-image")].every((b) => (b as HTMLElement).dataset.kind || !b.querySelector("img")), null, { timeout: 15000 });
  };
  await loadAll();
  expectRatios(await measure(site));
  // Every direction keeps them (a theme's crop never wins over the drawn frame).
  const cards = page.getByRole("radiogroup", { name: "三個方向" }).getByRole("radio");
  for (let i = 1; i < (await cards.count()); i++) {
    await cards.nth(i).click();
    await page.waitForTimeout(500);
    await loadAll();
    expectRatios(await measure(site));
  }
  await candidate.screenshot({ path: "test-results/frame-ratio-candidate.png" });
  await candidate.getByRole("button", { name: "使用此版本", exact: true }).click();
  await expect(candidate).toBeHidden();
  // The custom focus point reaches the photo.
  const frame = page.getByTestId("preview-frame");
  await loadAll();
  expect((await measure(frame.locator(".rendered-page").first()))["焦點在左"].pos).toMatch(/^10%/);
  // React export: the same ratios.
  const download = page.waitForEvent("download");
  await exportSite(page);
  const file = await download;
  const { mkdtemp, readFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "ratio-")), zip = join(dir, "site.zip");
  await file.saveAs(zip);
  const { execFileSync } = await import("node:child_process");
  execFileSync("python3", ["-c", "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", zip, join(dir, "site")]);
  const page1 = JSON.parse(await readFile(join(dir, "site", "src", "page.json"), "utf8").catch(async () => readFile(join(dir, "site", "src", "site.json"), "utf8")));
  const found: Record<string, { w: number; h: number }> = {};
  (function walk(n: { type?: string; alt?: string; frame?: { w: number; h: number }; children?: unknown[]; sections?: unknown[] }) {
    if (n.type === "image" && n.alt && n.frame) found[n.alt] = n.frame;
    for (const c of [...(n.children ?? []), ...(n.sections ?? [])]) walk(c as never);
  })(page1);
  for (const [alt, [w, h]] of Object.entries(frames)) expect(found[alt], alt).toEqual({ w, h });
});
