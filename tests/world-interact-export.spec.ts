import { test, expect, type Page } from "@playwright/test";
import { readFile, mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

// The 3D world and the interactive layer must still work after "匯出 React 專案": export each
// site through the real menu, build the project on its own, open the built site and check that
// the layer switched on. Uses two real Sol results (run14), so it skips where they are not kept.
const sites = [
  { name: "3D world", file: "outputs/acceptance-r4/run14m/run14-d1.sketch2site.json", on: '[data-world="on"]', canvas: true },
  { name: "interactive", file: "outputs/acceptance-r4/run14m/run14-d2.sketch2site.json", on: '[data-interact="on"]', canvas: false },
];

async function exportZip(page: Page, file: string) {
  await page.goto("/?draft");
  await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor({ timeout: 20000 }).catch(() => {});
  const openSite = async () => { await page.getByRole("button", { name: "Sketch2Site 首頁" }).click(); await page.getByRole("button", { name: "開啟網站工作區", exact: true }).click(); };
  await openSite();
  const reloaded = page.waitForEvent("load");
  await page.getByLabel("開啟專案檔").setInputFiles({ name: "site.sketch2site.json", mimeType: "application/json", buffer: await readFile(file) });
  await reloaded;
  await openSite();
  await expect(page.getByTestId("page-save-status")).toHaveText("已儲存", { timeout: 20000 });
  await page.getByRole("button", { name: "網站", exact: true }).click();
  await page.locator(".workbench-menu > summary").filter({ hasText: "頁面" }).click();
  const download = page.waitForEvent("download", { timeout: 60000 });
  await page.locator(".workbench-menu").getByRole("button", { name: "匯出 React 專案", exact: true }).click();
  const check = page.getByRole("dialog", { name: "上線前檢查" });
  if (await check.isVisible().catch(() => false)) await check.getByRole("button", { name: /匯出/ }).last().click();
  return (await download).path();
}

for (const site of sites) {
  test(`${site.name} site still works after the React export`, async ({ page, browser }) => {
    test.skip(!existsSync(site.file), "Requires the kept real-AI result " + site.file);
    test.setTimeout(300000);
    const zip = await exportZip(page, site.file);
    const root = await mkdtemp(join(tmpdir(), "sketch-world-export-"));
    await run("python3", ["-c", "import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", zip, root]);
    const top = existsSync(join(root, "package.json")) ? root : join(root, (await run("ls", [root])).stdout.trim().split("\n")[0]);
    expect(existsSync(join(top, "src/Interact.tsx"))).toBe(true);
    await run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: top, timeout: 180000 });
    const build = await run("npm", ["run", "build"], { cwd: top, timeout: 120000 });
    expect(build.stdout).toContain("built in");
    const port = site.canvas ? 4391 : 4392;
    const server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { cwd: top, stdio: "ignore" });
    try {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await ctx.newPage();
      const errors: string[] = [];
      p.on("pageerror", (e) => errors.push(e.message));
      for (let i = 0; i < 40; i++) { try { await p.goto(`http://127.0.0.1:${port}/`); break; } catch { await p.waitForTimeout(500); } }
      await expect(p.locator(site.on).first()).toBeAttached({ timeout: 30000 });
      if (site.canvas) await expect(p.locator('[data-world="on"] canvas').first()).toBeAttached({ timeout: 30000 });
      else {
        const chips = p.locator(".ix-chip");
        await expect(chips.first()).toBeVisible();
        await chips.nth(1).click();
        await expect(chips.nth(1)).toHaveAttribute("aria-pressed", "true");
        // The page is staged: an opening layout, a cut and a build are set, later screens keep a
        // place mark and the choice on a badge, and the last screen answers the choice.
        const root = p.locator('[data-interact="on"]').first();
        await expect(root).toHaveAttribute("data-ix-open", /^(full|split|poster|tiles)$/);
        await expect(root).toHaveAttribute("data-ix-cut", /^(cover|wipe|zoom|turn)$/);
        await expect(root).toHaveAttribute("data-ix-build", /^(rise|fan|drop|slide)$/);
        await expect(p.locator("[data-ix-scene]").first()).toBeAttached();
        await p.locator("[data-ix-scene]").last().scrollIntoViewIfNeeded();
        await expect(p.locator(".ix-hud[data-shown]")).toBeAttached();
        const badge = p.locator(".ix-badge b");
        const before = await badge.textContent();
        await p.locator(".ix-badge").click();
        await expect(badge).not.toHaveText(before ?? "");
        await expect(p.locator(".ix-close")).toContainText(/\S/);
      }
      expect(errors).toEqual([]);
      await ctx.close();
    } finally {
      server.kill();
    }
  });
}
