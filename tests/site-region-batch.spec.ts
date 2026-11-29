import { test, expect, type Page } from "@playwright/test";
import fixture from "./fixtures/rewrite-walkthrough.json" with { type: "json" };
// On the site: a box over empty room asks what goes there and hands it to the AI as a note on that
// section; a box over several elements edits them together in one AI request. The AI is stubbed
// (the answer has the real rewrite's shape); every change waits for 套用.
type N = { id: string; type: string; content?: string; children?: N[]; style?: unknown; effects?: unknown[] };
const has = (n: N, x: string): boolean => n.id === x || (n.children ?? []).some((c) => has(c, x));
async function openSite(page: Page, requests: { notes: { nodeId: string; note: string }[] }[]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/\/api\/generation\/ready$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true }) }));
  await page.route(/\/api\/generation\/status$/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ configured: true, csrfToken: "a".repeat(64) }) }));
  await page.route(/\/api\/generation\/rewrite$/, async (r) => {
    const req = JSON.parse(r.request().postData() ?? "{}");
    requests.push(req);
    const sectionIds = [...new Set(req.notes.map((n: { nodeId: string }) => req.page.sections.find((s: N) => has(s, n.nodeId)).id))];
    const sections = sectionIds.map((id) => {
      const s: N = structuredClone(req.page.sections.find((x: N) => x.id === id));
      if (req.notes[0].note.includes("加上")) {
        const container = s.children!.find((c) => c.type === "container") ?? s;
        const find = (n: N): N | undefined => n.type === "paragraph" ? n : n.children?.map(find).find(Boolean);
        const model = req.page.sections.map(find).find(Boolean) as N;
        container.children!.push({ ...structuredClone(model), id: crypto.randomUUID(), content: "每天早上八點，第一壺咖啡出爐。", effects: [] });
      } else {
        const walk = (n: N) => { if (req.notes.some((x: { nodeId: string }) => x.nodeId === n.id) && n.type === "heading") n.content = n.content + "！"; n.children?.forEach(walk); };
        walk(s);
      }
      return s;
    });
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ requestId: req.requestId, sections, notes: req.notes.map((n: { n: number }) => ({ n: n.n, summary: "已照著改" })) }) });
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

test("a box over empty room asks what goes there; the AI's addition lands after 套用", async ({ page }) => {
  test.setTimeout(60_000);
  const requests: { notes: { nodeId: string; note: string }[] }[] = [];
  const frame = await openSite(page, requests);
  await page.getByRole("button", { name: "選取", exact: true }).click();
  const section = frame.locator(".page-section").last();
  await section.scrollIntoViewIfNeeded();
  const b = (await section.boundingBox())!;
  await page.mouse.move(b.x + 6, b.y + b.height - 30);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + b.height - 6, { steps: 4 });
  await page.mouse.up();
  const ask = page.getByRole("dialog", { name: "這裡要放什麼" });
  await expect(ask).toBeVisible();
  await page.screenshot({ path: "test-results/site-region-ask.png" });
  await ask.getByRole("textbox").fill("一句開門時間");
  await ask.getByRole("button", { name: "送出" }).click();
  const tray = page.getByRole("region", { name: "待送出的修改" });
  await expect(tray).toBeVisible();
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  expect(requests[0].notes[0].note).toContain("加上：一句開門時間");
  await expect(tray.locator(".note-state").first()).toHaveText("可套用");
  await expect(frame.getByText("每天早上八點，第一壺咖啡出爐。")).toHaveCount(0);
  await tray.getByRole("button", { name: /套用/ }).click();
  await expect(frame.getByText("每天早上八點，第一壺咖啡出爐。")).toBeVisible();
});

test("a box over several elements edits them together in one AI request", async ({ page }) => {
  test.setTimeout(60_000);
  const requests: { notes: { nodeId: string; note: string }[] }[] = [];
  const frame = await openSite(page, requests);
  await page.getByRole("button", { name: "選取", exact: true }).click();
  const heads = frame.locator(".page-section").first().locator(".page-heading, .page-paragraph");
  const first = (await heads.first().boundingBox())!, last = (await heads.nth(1).boundingBox())!;
  await page.mouse.move(Math.min(first.x, last.x) - 8, first.y - 8);
  await page.mouse.down();
  await page.mouse.move(Math.max(first.x + first.width, last.x + last.width) + 8, last.y + last.height + 8, { steps: 6 });
  await page.mouse.up();
  const panel = page.getByRole("region", { name: "選取摘要" });
  await expect(panel).toBeVisible();
  await panel.getByLabel("這些元件要怎麼改").fill("語氣更熱情");
  await panel.getByRole("button", { name: "送出" }).click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].notes.length).toBeGreaterThan(1);
  await page.screenshot({ path: "test-results/site-batch-ai.png" });
});
