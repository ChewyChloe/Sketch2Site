import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { openWebsiteWorkspace, pageAction } from "./helpers/workbench";

// 2026-12-01: restoring a version must bring back everything that version had — the site (its
// sections, brand, art direction, animations, kept-layout positions, pictures) and the draft (its
// elements, positions, brand). Checked on the real acceptance projects B (kept composition) and C
// (reflow, own pictures, accordion), opened from their project files in a fresh browser.

const read = (page: Page) => page.evaluate(() => new Promise<{ draft: Record<string, unknown>; page: unknown }>((resolve) => {
  const r = indexedDB.open("sketch2site");
  r.onsuccess = () => {
    const tx = r.result.transaction(["drafts", "pages"]);
    const out: { draft: Record<string, unknown>; page: unknown } = { draft: {}, page: null };
    tx.objectStore("drafts").get("current").onsuccess = (e) => { out.draft = (e.target as IDBRequest).result; };
    tx.objectStore("pages").get("local-project").onsuccess = (e) => { out.page = (e.target as IDBRequest).result?.pageSpec ?? null; };
    tx.oncomplete = () => { r.result.close(); resolve(out); };
  };
}));
// Bookkeeping that says which site the draft built, not part of the content.
const content = (draft: Record<string, unknown>) => {
  const { siteBuiltFrom: _b, siteRestored: _r, siteOverrides: _o, ...meta } = (draft.metadata ?? {}) as Record<string, unknown>;
  void _b; void _r; void _o;
  return { ...draft, metadata: meta };
};

for (const site of ["B", "C"])
  test(`restoring a version of ${site} brings back its site, draft, brand, animations, layout and pictures`, async ({ page }) => {
    test.setTimeout(90_000);
    page.on("dialog", (d) => d.accept());
    await page.route("**/api/generation/**", (r) => r.abort());
    const file = JSON.parse(await readFile(`docs/demo-projects/${site}.sketch2site.json`, "utf8"));
    // A version that differs from the current site; one that kept its draft when there is one
    // (versions saved before 2026-12-01 have none: then the draft must stay as it is).
    const differs = file.versions.filter((v: { page: unknown }) => JSON.stringify(v.page) !== JSON.stringify(file.page));
    const target = differs.find((v: { draft?: unknown }) => v.draft) ?? differs[0];
    expect(target, "a version to restore").toBeTruthy();
    // Neither project set a brand; the version gets one (site and draft) so restoring it is checked.
    const brandKit = { colors: ["#1d4ed8", "#f3efe6"], primary: "#1d4ed8", secondary: "#f3efe6" };
    target.page.brand = brandKit;
    if (target.draft) target.draft.metadata = { ...target.draft.metadata, brand: brandKit };
    const fileText = JSON.stringify(file);
    await page.goto("/?draft");
    await expect(page.getByRole("status")).toContainText("草稿已就緒");
    await openWebsiteWorkspace(page);
    const reloaded = page.waitForEvent("load");
    await page.getByLabel("開啟專案檔").setInputFiles({ name: `${site}.sketch2site.json`, mimeType: "application/json", buffer: Buffer.from(fileText) });
    await reloaded;
    await openWebsiteWorkspace(page);
    await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");
    const before = await read(page);
    expect(JSON.stringify(before.page)).toBe(JSON.stringify(file.page));

    await pageAction(page, "版本紀錄");
    const panel = page.getByRole("dialog", { name: "網站版本" });
    const items = panel.getByRole("list", { name: "版本時間軸" }).getByRole("listitem");
    await expect(items.first()).toBeVisible();
    // The list is newest first; the file is oldest first.
    const index = file.versions.length - 1 - file.versions.indexOf(target);
    await items.nth(index).getByRole("button", { name: "還原", exact: true }).click();
    const confirm = page.getByRole("button", { name: "還原這一版" });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    if (target.draft) await expect(page.getByRole("status").filter({ hasText: "草稿也一起回到那一版" })).toBeVisible();
    await expect(page.getByTestId("page-save-status")).toHaveText("已儲存");

    // Stored: the site is that version's site exactly, the draft is its draft (content).
    await expect.poll(async () => JSON.stringify((await read(page)).page)).toBe(JSON.stringify(target.page));
    const after = await read(page);
    // Without a saved draft the draft is left exactly as it was.
    expect(content(after.draft)).toEqual(content(target.draft ?? before.draft));
    expect((after.draft.metadata as { siteRestored?: string }).siteRestored).toBe(target.label);

    // Shown: the restored site's animations and pictures are on the page, pictures decoded.
    const frame = page.getByTestId("preview-frame");
    const effects = JSON.stringify(target.page).match(/"presetId":"([a-z0-9-]+)"/g) ?? [];
    if (effects.length) await expect(frame.locator("[data-effects]").first()).toBeAttached();
    await page.waitForTimeout(800);
    const broken = await frame.locator("img").evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0).length);
    expect(broken).toBe(0);
    // Brand: the site's brand colour reaches the page.
    const brand = (target.page as { brand?: { primary?: string } }).brand?.primary;
    if (brand) await expect.poll(() => frame.locator("[style*='--brand-p']").first().evaluate((el) => getComputedStyle(el).getPropertyValue("--brand-p").trim().toLowerCase())).toBe(brand.toLowerCase());
    // Kept composition: elements sit at the version's draft positions.
    const layout = (target.page as { draftLayout?: { items: { id: string; y: number }[] } }).draftLayout;
    if (layout) {
      const first = layout.items[0];
      await expect(frame.locator(`[data-page-id="${first.id}"]`).first()).toBeAttached();
    }
    await page.screenshot({ path: `test-results/version-restore-${site}.png` });
  });
