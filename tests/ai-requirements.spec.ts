import { test, expect, type Page } from "@playwright/test";
import fixture from "./fixtures/rewrite-walkthrough.json" with { type: "json" };
import { compactSite } from "../src/sectionRewrite";
import { PageSchema, type PageNode } from "../src/pageSpec";
// Each thing a note asks for is checked on the drawn page, not taken from the AI's summary. A real
// answer (2026-11-28) is replayed with the requirements the AI listed: three in a row (done),
// pictures larger (not all of them grew) and one-after-another motion (not added). The visible part
// stays; the result says exactly which parts are missing, instead of claiming success.
const before = PageSchema.parse(fixture.before);
const site = compactSite(before);
const gallery = before.sections.find((s) => JSON.stringify(s).includes("山腰的日常"))!;
const images: string[] = [];
(function walk(n: PageNode) { if (n.type === "image") images.push(n.id); n.children?.forEach(walk); })(gallery);

async function openSite(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/ready$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true }) }));
  await page.route(/\/api\/generation\/status$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true, csrfToken: "a".repeat(64) }) }));
  await page.route(/\/api\/generation\/rewrite$/, async (r) => {
    const req = JSON.parse(r.request().postData() ?? "{}");
    const n = req.notes[0].n;
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({
      requestId: req.requestId, sections: [fixture.aiSection], notes: [{ n, summary: "三張並排、圖片放大、依序淡入" }],
      requirements: [
        { n, kind: "columns", detail: "三張一排", targets: [site.refOf(gallery.id)] },
        { n, kind: "image_size", detail: "圖片放大", targets: images.map((id) => site.refOf(id)) },
        { n, kind: "motion", detail: "依序淡入", targets: images.map((id) => site.refOf(id)) },
      ],
      refused: [{ n, op: "set_motion", reason: "這個動畫不適合這個元件" }],
    }) });
  });
  await page.goto("/?draft");
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.evaluate((pageSpec) => new Promise<void>((res, rej) => {
    const r = indexedDB.open("sketch2site", 3);
    r.onsuccess = () => {
      const tx = r.result.transaction("pages", "readwrite");
      tx.objectStore("pages").put({ projectId: "local-project", schemaVersion: 1, pageSpec, revision: 1, writerSessionId: crypto.randomUUID(), updatedAt: new Date().toISOString() }, "local-project");
      tx.oncomplete = () => { r.result.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
  }), fixture.before);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("草稿已就緒");
  await page.getByRole("button", { name: "網站", exact: true }).click();
  return page.getByTestId("preview-frame");
}

test("a partly done AI edit keeps what shows and names each part that did not", async ({ page }) => {
  test.setTimeout(60_000);
  const frame = await openSite(page);
  await frame.getByRole("heading", { name: "山腰的日常" }).click();
  await page.getByRole("button", { name: /說說這個標題/ }).click();
  const bubble = page.getByRole("dialog", { name: /註解：修改這個/ });
  await bubble.getByLabel("想怎麼改這個元件").fill("三張並排、圖片放大、依序淡入");
  await bubble.getByRole("button", { name: "改", exact: true }).click();
  const tray = page.getByRole("region", { name: "待送出的修改" });
  // The refused operation is said in the result, not hidden behind the AI's summary.
  await expect(tray).toContainText("未套用：這個動畫不適合這個元件");
  await tray.getByRole("button", { name: /^套用/ }).click();
  const notice = page.getByText(/已套用看得到的部分/);
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("動畫沒有加到每一個項目");
  await expect(notice).toContainText("圖片在畫面上沒有變大");
  // The visible part (three in a row, the new heading) stays.
  await expect(frame.getByRole("heading", { name: "山上咖啡館的暖心日常" })).toBeVisible();
});
