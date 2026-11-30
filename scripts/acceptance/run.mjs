// AI acceptance runner (2026-11-29). One step per call, one persistent browser profile per site, so
// the work survives between steps and server restarts. Screenshots go to outputs/acceptance-ai/<site>/.
// Usage: node scripts/acceptance/run.mjs <A|B|C> <step> [args...]
import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
const [site, step, ...args] = process.argv.slice(2);
const root = new URL("../../", import.meta.url).pathname;
const names = { A: "A-cafe", B: "B-portfolio", C: "C-club" };
const round = process.env.ACCEPT_ROUND === "r2" ? "acceptance-r2" : "acceptance-ai";
const outDir = `${root}outputs/${round}/${site}/`;
mkdirSync(outDir, { recursive: true });
const profile = `${process.env.ACCEPT_PROFILES ?? (round === "acceptance-r2" ? "/tmp/sketch-accept-r2" : "/tmp/sketch-accept-profiles")}/${site}`;
const width = Number(process.env.ACCEPT_WIDTH ?? 1440), height = Number(process.env.ACCEPT_HEIGHT ?? 900);
// This Chromium build crashes on a second download when the profile remembers the first one.
for (const f of ["History", "History-journal"]) rmSync(`${profile}/Default/${f}`, { force: true });
const ctx = await chromium.launchPersistentContext(profile, { executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"], viewport: { width, height }, reducedMotion: process.env.ACCEPT_MOTION ? "no-preference" : "reduce", acceptDownloads: true });
const page = ctx.pages()[0] ?? (await ctx.newPage());
page.setDefaultTimeout(Number(process.env.ACCEPT_TIMEOUT ?? 20000));
const log = [];
page.on("console", (m) => { if (m.type() === "error") log.push("console: " + m.text().slice(0, 300)); });
page.on("pageerror", (e) => log.push("pageerror: " + e.message.slice(0, 300)));
const requests = [];
page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/generation")) requests.push({ url: r.url().replace(/^.*\/api\//, ""), body: r.postData() ?? "" }); });
const responses = [];
page.on("response", async (r) => { if (r.request().method() === "POST" && r.url().includes("/api/generation")) { try { responses.push({ url: r.url().replace(/^.*\/api\//, ""), status: r.status(), body: await r.text() }); } catch { /* streamed */ } } });
// ACCEPT_REPLAY=<requests-*.json>: answer the AI routes with a saved real response instead of a new
// paid call (to re-check a client fix against the exact same answer). Files are named *-replay.
if (process.env.ACCEPT_REPLAY) {
  const saved = JSON.parse(readFileSync(process.env.ACCEPT_REPLAY, "utf8")).responses;
  await page.route(/\/api\/generation(\/[a-z-]+)?(\?|$)/, async (route) => {
    const url = route.request().url().replace(/^.*\/api\//, "");
    // Saved answers are served in the order they came, per endpoint (one per page for multi-page).
    const used = (globalThis.__replayUsed ??= new Map());
    const list = saved.filter((r) => r.url === url && r.status === 200);
    const n = used.get(url) ?? 0; used.set(url, n + 1);
    const hit = list[Math.min(n, list.length - 1)];
    // Free endpoints (status, check, ready) go to the server; a paid one is answered from the saved
    // file or refused here, never passed on, so a replay cannot spend a call.
    const paid = /^generation(\/(rewrite|critic|reference|copy|inspiration|region|regions))?$/.test(url);
    if (route.request().method() !== "POST" || !paid) return route.continue();
    if (!hit) { console.log("REPLAY MISS (refused, not sent)", url); return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "UNAVAILABLE" }) }); }
    console.log("replayed", url);
    const body = JSON.parse(hit.body);
    try {
      const req = JSON.parse(route.request().postData() ?? "{}");
      body.requestId = req.requestId ?? body.requestId;
      // Section ids are made fresh each time the draft becomes a page; element ids are stable,
      // so each saved section takes the id of the section that holds its elements now.
      const ids = (n, out = new Set()) => { out.add(n.id); (n.children ?? []).forEach((c) => ids(c, out)); return out; };
      const now = [...(req.page?.sections ?? []), ...(req.page?.subpages ?? []).flatMap((p) => p.sections)];
      for (const sec of body.sections ?? []) { const mine = ids(sec); const match = now.find((x) => [...ids(x)].some((id) => id !== x.id && mine.has(id))); if (match) sec.id = match.id; }
    } catch {}
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
}
// ACCEPT_OFFLINE=1: the generation endpoint answers UNAVAILABLE (as when the AI cannot be reached),
// to check the local fallback without a paid call. Other AI routes are untouched.
if (process.env.ACCEPT_OFFLINE) await page.route(/\/api\/generation(\?|$)/, (route) => route.request().method() === "POST" ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "UNAVAILABLE" }) }) : route.continue());
// The whole preview frame, painted: the window is grown to the page first (element shots inside a
// scroller leave the off-screen part blank).
const frameShot = async (file) => {
  const frame = page.getByTestId("preview-frame");
  const vp = page.viewportSize();
  await page.evaluate(async () => { const s = document.querySelector(".preview-scroll"); if (s) { for (let y = 0; y <= s.scrollHeight; y += 300) { s.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } s.scrollTo(0, 0); } });
  const tall = await frame.evaluate((f) => Math.ceil(f.scrollHeight + f.getBoundingClientRect().top + 40));
  await page.setViewportSize({ width: vp.width, height: Math.min(Math.max(vp.height, tall), 12000) }); await page.waitForTimeout(700);
  await frame.screenshot({ path: file });
  await page.setViewportSize(vp);
};
const shot = async (name, opts = {}) => { await page.screenshot({ path: outDir + name + ".png", ...opts }); console.log("shot", name); };
const ready = async () => { await page.getByRole("status").filter({ hasText: /草稿/ }).first().waitFor(); };
const open = async (mode) => {
  await page.goto("http://127.0.0.1:5173/?draft");
  await ready();
  if (mode) await page.getByRole("button", { name: mode, exact: true }).click();
};
const S = {
  // Put the hand-built draft into this profile's storage (and the seeded taste for B).
  async load() {
    const draft = JSON.parse(readFileSync(`${root}outputs/${round}/drafts/${names[site]}.json`, "utf8"));
    await page.goto("http://127.0.0.1:5173/?draft");
    await ready();
    await page.evaluate(async (d) => {
      await new Promise((res, rej) => { const r = indexedDB.open("sketch2site", 3); r.onsuccess = () => { const tx = r.result.transaction("drafts", "readwrite"); tx.objectStore("drafts").put(d, "current"); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); }; });
    }, draft);
    if (site === "B") await page.evaluate(() => localStorage.setItem("sketch2site.taste", JSON.stringify([
      { id: crypto.randomUUID(), dimension: "space", weight: 9, at: new Date().toISOString(), source: "critic" },
      { id: crypto.randomUUID(), dimension: "measure", weight: 6, at: new Date().toISOString(), source: "critic" }])));
    await page.reload();
    await ready();
    await S.draftshots();
  },
  // The draft, every page.
  async draftshots(prefix = "01-draft") {
    await page.goto("http://127.0.0.1:5173/?draft"); await ready();
    const pages = JSON.parse(readFileSync(`${root}outputs/${round}/drafts/${names[site]}.json`, "utf8")).metadata.pages ?? [{ name: "首頁" }];
    const n = pages.length;
    for (let i = 0; i < n; i++) {
      await page.getByRole("tab", { name: pages[i].name, exact: true }).click();
      await page.waitForTimeout(600);
      await page.getByTestId("canvas").screenshot({ path: `${outDir}${prefix}-p${i + 1}.png` });
    }
    console.log("draft pages", n);
  },
  // Generate through the plan dialog (the brief and mode are already in the draft), then show the
  // candidates: each direction large, all three side by side; pick one (args[0], 1-based) and use it.
  async gen() {
    const pick = Number(args[0] ?? 1);
    await open();
    await page.getByRole("button", { name: /^描述網站/ }).click();
    const panel = page.getByRole("dialog", { name: "描述你的網站" });
    await panel.waitFor();
    // Reference pictures live only in the open panel, so attach them in the same visit (ACCEPT_REFS=a,b).
    for (const f of (process.env.ACCEPT_REFS ?? "").split(",").filter(Boolean)) await panel.getByRole("region", { name: "參考圖片" }).locator("input[type=file]").setInputFiles(`${root}outputs/acceptance-ai/refs/${f}.jpg`);
    if (process.env.ACCEPT_REFS) { await page.waitForTimeout(1000); await panel.getByRole("region", { name: "參考圖片" }).screenshot({ path: outDir + "02-references.png" }); }
    await shot("02-brief");
    await panel.getByRole("button", { name: "查看生成計畫" }).click();
    await page.waitForTimeout(400);
    await shot("03-plan");
    await panel.getByRole("button", { name: "確認生成" }).click();
    const candidate = page.getByRole("main", { name: "生成候選預覽" });
    await candidate.waitFor({ timeout: 240000 });
    await page.waitForTimeout(2500);
    await shot("04-candidate-first");
    await page.getByRole("button", { name: "並排比較" }).click();
    await page.waitForTimeout(1500);
    await shot("05-candidates-side-by-side");
    const side = page.getByRole("dialog", { name: "並排比較三個方向" });
    const names = await side.locator("section strong").allTextContents();
    console.log("directions", JSON.stringify(names));
    await side.getByRole("button", { name: "關閉" }).click();
    const cards = page.getByRole("radiogroup", { name: "三個方向" }).getByRole("radio");
    for (let i = 0; i < 3; i++) {
      await cards.nth(i).getByRole("button", { name: /放大看/ }).click();
      await page.waitForTimeout(1200);
      const big = page.getByRole("dialog", { name: /^放大看/ });
      await big.locator(".direction-big-page").screenshot({ path: `${outDir}06-direction-${i + 1}.png` });
      await big.getByRole("button", { name: "關閉" }).click();
    }
    await cards.nth(pick - 1).click();
    await page.waitForTimeout(1500);
    await candidate.locator(".preview-frame").first().screenshot({ path: `${outDir}07-chosen-candidate.png` });
    await candidate.getByRole("button", { name: "使用此版本", exact: true }).click();
    const replace = candidate.getByRole("button", { name: "取代網站" });
    if (await replace.isVisible({ timeout: 1500 }).catch(() => false)) await replace.click();
    await candidate.waitFor({ state: "detached", timeout: 30000 });
    await page.waitForTimeout(1500);
    await shot("08-site");
    // ACCEPT_PROPOSAL=1: take the first AI-proposed section (自由創作) and show where it went.
    if (process.env.ACCEPT_PROPOSAL) {
      const box = page.getByRole("dialog", { name: /AI 提議新增的區塊/ });
      if (await box.isVisible().catch(() => false)) {
        await box.screenshot({ path: `${outDir}18-proposals.png` });
        await box.getByRole("button", { name: "加入草稿" }).first().click();
        await page.waitForTimeout(1500);
        await shot("18-proposal-added");
        console.log("proposal status:", (await page.getByRole("status").allTextContents()).join(" | ").slice(0, 300));
        // Drafts are saved by the owner (儲存草稿); an accepted proposal not saved is offered again.
        await page.keyboard.press("Control+s").catch(() => {}); await page.waitForTimeout(800);
      } else console.log("no proposals shown");
    }
  },
  // 上網找靈感: find cases on design galleries (free), capture args[0] of them (free) and, with "ai",
  // analyse the screenshots with the AI (one paid call). Galleries as args[2] (comma list).
  async inspire() {
    const count = Number(args[0] ?? 3), withAi = args[1] === "ai";
    await open();
    await page.getByRole("button", { name: /^描述網站/ }).click();
    const panel = page.getByRole("dialog", { name: "描述你的網站" });
    const web = panel.getByRole("region", { name: "上網找靈感" });
    await web.scrollIntoViewIfNeeded();
    const chips = web.getByRole("group", { name: "設計網站" }).getByRole("button");
    if (args[2]) for (const c of await chips.all()) { const name = (await c.textContent()).trim(); const want = args[2].split(",").some((g) => name.toLowerCase().includes(g.toLowerCase())); if ((await c.getAttribute("aria-pressed")) === "true" !== want) await c.click(); }
    await web.getByRole("button", { name: /^(找案例|再找一次)$/ }).click();
    await web.getByRole("list", { name: "各設計網站的情況" }).waitFor({ timeout: 120000 });
    console.log("galleries:", (await web.getByRole("list", { name: "各設計網站的情況" }).innerText()).replace(/\s+/g, " "));
    const found = web.getByRole("list", { name: "找到的案例" }).locator(":scope > li");
    console.log("found:", await found.count(), (await found.allInnerTexts()).slice(0, 8).map((t) => t.replace(/\s+/g, " ")).join(" | "));
    // Keep the first `count` cases whose original site this sandbox can reach (its network allowlist
    // blocks most hosts; the product itself has no such list). Reachability is checked from Node.
    const boxes = found.locator("input[type=checkbox]");
    let kept = 0;
    const reach = async (host) => { try { const r = await fetch(`https://${host}/robots.txt`, { signal: AbortSignal.timeout(8000) }); return r.status < 500; } catch { return false; } };
    for (let i = 0; i < await boxes.count(); i++) {
      const li = found.nth(i), text = await li.innerText(), host = (await li.getByRole("link").nth(1).textContent().catch(() => "")) ?? "";
      const ok = !text.includes("沒有原始網址") && kept < count && host && await reach(host.trim());
      if (!ok && host) console.log("skip (not reachable from this sandbox):", host);
      const on = await boxes.nth(i).isChecked(); if (ok) kept++;
      if (on !== !!ok) await boxes.nth(i).click();
    }
    await web.screenshot({ path: `${outDir}inspire-found.png` });
    await web.getByRole("button", { name: withAi ? /擷取並用 AI 分析/ : /擷取畫面並量測/ }).click();
    await web.getByRole("list", { name: "靈感板" }).waitFor({ timeout: 300000 });
    await page.waitForTimeout(1500);
    const board = web.getByRole("list", { name: "靈感板" }).locator(":scope > li");
    console.log("board:", await board.count(), (await board.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").slice(0, 260)).join(" || "));
    console.log("learned:", (await web.getByRole("status").allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 400));
    for (let i = 0; i < await board.count(); i++) await board.nth(i).screenshot({ path: `${outDir}inspire-case-${i + 1}.png` }).catch(() => {});
    await web.screenshot({ path: `${outDir}inspire-board.png` }).catch(() => {});
    await page.keyboard.press("Escape");
  },
  // 上網找靈感 with AI: web search (one paid call, at most 3 searches), then capture and analysis
  // of what this sandbox can reach. Logs each stage's outcome.
  async aiSearch() {
    await open();
    await page.getByRole("button", { name: /^描述網站/ }).click();
    const panel = page.getByRole("dialog", { name: "描述你的網站" });
    const web = panel.getByRole("region", { name: "上網找靈感" });
    await web.scrollIntoViewIfNeeded();
    const go = web.getByRole("button", { name: /^(上網找靈感|重新搜尋)$/ });
    if (await go.isDisabled()) console.log("search button disabled:", (await web.innerText()).replace(/\s+/g, " ").slice(-200));
    await go.click();
    await page.waitForFunction(() => !/搜尋中|擷取畫面中|分析中/.test(document.querySelector("[aria-label='上網找靈感']")?.textContent ?? ""), null, { timeout: 300000 });
    await page.waitForTimeout(1500);
    await web.screenshot({ path: `${outDir}ai-search.png` });
    console.log("ai search:", (await web.innerText()).replace(/\s+/g, " ").slice(0, 1800));
    await page.keyboard.press("Escape");
  },
  // 找圖片 on the draft frame whose alt is args[0]: AI 生成 with prompt args[1] (one picture, after the
  // estimate is confirmed), or a Logo.dev logo for domain args[1] when args[2] is "logo".
  async picture() {
    const [alt, what, kind] = args;
    await open();
    const frameNode = page.locator('[data-testid="canvas-node"].image').filter({ has: page.locator(`[aria-label^="${alt}"], img[alt="${alt}"]`) }).first();
    await frameNode.scrollIntoViewIfNeeded();
    await frameNode.click();
    await page.getByRole("button", { name: /^(找圖片|換圖片)$/ }).click();
    const picker = page.getByRole("dialog", { name: "找圖片" });
    if (kind === "logo") {
      await picker.getByRole("tab", { name: "品牌標誌" }).click();
      await picker.getByLabel(/品牌名稱或網域|品牌網域/).fill(what);
      await picker.getByRole("button", { name: "查詢" }).click();
      await page.waitForTimeout(3000);
      await picker.screenshot({ path: `${outDir}picker-logo.png` });
      await picker.getByRole("button", { name: /使用 .* 的標誌/ }).first().click();
    } else {
      await picker.getByRole("tab", { name: "AI 生成" }).click();
      await picker.getByLabel("想要的畫面").fill(what);
      await picker.getByRole("button", { name: "生成一張" }).click();
      await picker.screenshot({ path: `${outDir}picker-ai-confirm.png` });
      console.log("confirm:", (await picker.getByRole("group", { name: "確認費用" }).innerText()).replace(/\s+/g, " "));
      await picker.getByRole("button", { name: "確認生成" }).click();
      await picker.waitFor({ state: "hidden", timeout: 180000 }).catch(async () => console.log("picker note:", await picker.innerText()));
    }
    await page.waitForTimeout(1500);
    console.log("status:", (await page.getByRole("status").allTextContents()).join(" | ").slice(0, 300));
    await frameNode.scrollIntoViewIfNeeded();
    await page.getByTestId("canvas").screenshot({ path: `${outDir}picture-${kind === "logo" ? "logo" : "ai"}.png` });
    await page.keyboard.press("Control+s").catch(() => {});
  },
  // The saved site and draft, as JSON (for checking and for replaying without new AI calls).
  async dump() {
    await open();
    const data = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open("sketch2site", 3); r.onsuccess = () => { const db = r.result; const out = {}; const tx = db.transaction(["pages", "drafts"], "readonly"); tx.objectStore("pages").getAll().onsuccess = (e) => { out.pages = e.target.result; }; tx.objectStore("drafts").getAll().onsuccess = (e) => { out.drafts = e.target.result; }; tx.oncomplete = () => { db.close(); res(out); }; }; }));
    writeFileSync(`${outDir}${args[0] ?? "state"}.json`, JSON.stringify(data, null, 1));
    console.log("pages", data.pages?.length, "drafts", data.drafts?.length);
  },
  // Reference pictures in 描述網站 (analysed when the plan is confirmed).
  async refs() {
    await open();
    await page.getByRole("button", { name: /^描述網站/ }).click();
    const panel = page.getByRole("dialog", { name: "描述你的網站" });
    const input = panel.getByRole("region", { name: "參考圖片" }).locator("input[type=file]");
    for (const f of args) await input.setInputFiles(`${root}outputs/acceptance-ai/refs/${f}.jpg`);
    await page.waitForTimeout(800);
    await panel.getByRole("region", { name: "參考圖片" }).screenshot({ path: outDir + "02-references.png" });
    await page.keyboard.press("Escape");
  },
  // AI 修改 on the draft: select the element whose text contains args[0] (on page args[3]), ask args[1].
  async draftAi() {
    const [match, words, name, pageName] = args;
    await open();
    if (pageName) await page.getByRole("tab", { name: pageName, exact: true }).click();
    const nodes = page.locator('[data-testid="canvas-node"]');
    const node = (match.startsWith("alt:") ? nodes.filter({ has: page.locator(`img[alt="${match.slice(4)}"]`) }) : nodes.filter({ hasText: match })).first();
    await node.scrollIntoViewIfNeeded();
    await page.getByTestId("canvas").screenshot({ path: `${outDir}${name}-before.png` });
    await node.click();
    if (process.env.ACCEPT_SECOND_CLICK) await node.click();
    await page.getByRole("button", { name: "AI 修改" }).first().click();
    const panel = page.getByRole("dialog", { name: "AI 修改" });
    await panel.getByLabel("想怎麼改").fill(words);
    await panel.getByRole("button", { name: "送出" }).click();
    await panel.locator(".draft-ai-result, .note-ask, .draft-ai-msg[role=status]").first().waitFor({ timeout: 180000 });
    await page.waitForFunction(() => !document.querySelector(".draft-ai")?.textContent?.includes("處理中"), null, { timeout: 180000 });
    await panel.screenshot({ path: `${outDir}${name}-result.png` });
    console.log("result:", (await panel.innerText()).replace(/\s+/g, " ").slice(0, 400));
    const apply = panel.getByRole("button", { name: "套用" });
    if (await apply.isVisible().catch(() => false)) { await apply.click(); await page.waitForTimeout(1200); }
    // Some answers apply at once (no 套用 step): always capture the canvas and save the draft.
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await page.getByTestId("canvas").screenshot({ path: `${outDir}${name}-after.png` });
    const save = page.getByRole("button", { name: "儲存草稿" });
    if (await save.isVisible().catch(() => false)) { await save.click(); await page.waitForTimeout(800); }
  },
  // A note on the site: click the element containing args[0], 註解 with args[1], send to AI, apply.
  async siteNote() {
    const [match, words, name, pageName] = args;
    await open("網站");
    const frame = page.getByTestId("preview-frame");
    if (pageName) await frame.getByRole("link", { name: pageName, exact: true }).first().click();
    const el = frame.locator("[data-page-id]").filter({ hasText: match }).last();
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${outDir}${name}-before.png` });
    await el.click();
    await page.getByRole("button", { name: /^註解：/ }).click();
    const bubble = page.getByRole("dialog", { name: /註解：修改這個/ });
    await bubble.getByLabel("想怎麼改這個元件").fill(words);
    await bubble.getByRole("button", { name: "改", exact: true }).click();
    const tray = page.getByRole("region", { name: "待送出的修改" });
    await tray.locator(".note-state").first().waitFor({ timeout: 180000 });
    await page.waitForFunction(() => !/處理中|送出中/.test(document.querySelector("[aria-label='待送出的修改']")?.textContent ?? ""), null, { timeout: 180000 });
    await page.waitForTimeout(500);
    await tray.screenshot({ path: `${outDir}${name}-result.png` });
    console.log("result:", (await tray.innerText()).replace(/\s+/g, " ").slice(0, 500));
    const apply = tray.getByRole("button", { name: /^套用/ });
    if (await apply.isEnabled().catch(() => false)) {
      await apply.click();
      const cmp = page.getByRole("dialog", { name: "AI 改了這些地方" });
      if (await cmp.isVisible({ timeout: 4000 }).catch(() => false)) { await page.waitForTimeout(1200); await shot(`${name}-compare`); await cmp.getByRole("button", { name: "關閉比較" }).click(); }
      await page.waitForTimeout(1200);
      await el.scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `${outDir}${name}-after.png` });
      const notice = await page.locator(".workbench-feedback").first().textContent().catch(() => "");
      console.log("notice:", notice);
    }
  },
  // Box over several elements (texts args[0] and args[1]) in 選取, then one request for all.
  async siteBatch() {
    const [a, b, words, name] = args;
    await open("網站");
    const frame = page.getByTestId("preview-frame");
    const ea = frame.locator("[data-page-id]").filter({ hasText: a }).last(), eb = frame.locator("[data-page-id]").filter({ hasText: b }).last();
    await ea.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${outDir}${name}-before.png` });
    await page.getByRole("button", { name: "選取", exact: true }).click();
    const ba = (await ea.boundingBox()), bb = (await eb.boundingBox());
    const x0 = Math.min(ba.x, bb.x) - 6, y0 = Math.min(ba.y, bb.y) - 6, x1 = Math.max(ba.x + ba.width, bb.x + bb.width) + 6, y1 = Math.max(ba.y + ba.height, bb.y + bb.height) + 6;
    await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up();
    const panel = page.getByRole("region", { name: "選取摘要" });
    await panel.waitFor();
    console.log("selected:", (await panel.innerText()).replace(/\s+/g, " ").slice(0, 200));
    await panel.getByLabel("這些元件要怎麼改").fill(words);
    await panel.getByRole("button", { name: "送出" }).click();
    const tray = page.getByRole("region", { name: "待送出的修改" });
    await tray.locator(".note-state").first().waitFor({ timeout: 180000 });
    await page.waitForFunction(() => !/處理中|送出中/.test(document.querySelector("[aria-label='待送出的修改']")?.textContent ?? ""), null, { timeout: 180000 });
    await tray.screenshot({ path: `${outDir}${name}-result.png` });
    console.log("result:", (await tray.innerText()).replace(/\s+/g, " ").slice(0, 500));
    const apply = tray.getByRole("button", { name: /^套用/ });
    if (await apply.isEnabled().catch(() => false)) {
      await apply.click();
      const cmp = page.getByRole("dialog", { name: "AI 改了這些地方" });
      if (await cmp.isVisible({ timeout: 4000 }).catch(() => false)) { await page.waitForTimeout(1200); await shot(`${name}-compare`); await cmp.getByRole("button", { name: "關閉比較" }).click(); }
      await page.getByRole("button", { name: "瀏覽", exact: true }).click();
      await page.waitForTimeout(1000);
      await ea.scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `${outDir}${name}-after.png` });
    }
  },
  // Box over empty room at the bottom of the section containing args[0]: ask for args[1].
  async siteRegion() {
    const [match, words, name] = args;
    await open("網站");
    const frame = page.getByTestId("preview-frame");
    // By the section's own heading: a button elsewhere can carry the same words (「看看我們在意的事」).
    const byHeading = frame.locator(".page-section").filter({ has: page.locator("h1, h2, h3").filter({ hasText: match }) });
    const section = (await byHeading.count()) ? byHeading.first() : frame.locator(".page-section").filter({ hasText: match }).first();
    await section.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${outDir}${name}-before.png` });
    await page.getByRole("button", { name: "選取", exact: true }).click();
    // The section's end in view, and the box drawn above anything floating at the bottom of the window.
    await section.evaluate((el) => el.scrollIntoView({ block: "end" }));
    await page.waitForTimeout(500);
    const r = await section.boundingBox(), vh = page.viewportSize().height;
    const bottom = Math.min(r.y + r.height - 12, vh - 150);
    if (args[3] === "beside-heading") {
      // The empty room to the right of the section's heading.
      const h = section.locator("h1, h2, h3").first();
      await h.scrollIntoViewIfNeeded();
      const hb = await h.boundingBox(), sb = await section.boundingBox();
      await page.mouse.move(Math.max(hb.x + hb.width + 60, sb.x + sb.width * 0.55), hb.y + 4); await page.mouse.down(); await page.mouse.move(sb.x + sb.width - 40, hb.y + hb.height - 4, { steps: 6 }); await page.mouse.up();
    } else {
      await page.mouse.move(r.x + r.width - 260, bottom - 30); await page.mouse.down(); await page.mouse.move(r.x + r.width - 30, bottom, { steps: 6 }); await page.mouse.up();
    }
    const ask = page.getByRole("dialog", { name: "這裡要放什麼" });
    await ask.waitFor();
    await ask.getByRole("textbox").fill(words);
    await ask.getByRole("button", { name: "送出" }).click();
    const tray = page.getByRole("region", { name: "待送出的修改" });
    await tray.locator(".note-state").first().waitFor({ timeout: 180000 });
    await page.waitForFunction(() => !/處理中|送出中/.test(document.querySelector("[aria-label='待送出的修改']")?.textContent ?? ""), null, { timeout: 180000 });
    await tray.screenshot({ path: `${outDir}${name}-result.png` });
    console.log("result:", (await tray.innerText()).replace(/\s+/g, " ").slice(0, 500));
    const apply = tray.getByRole("button", { name: /^套用/ });
    if (await apply.isEnabled().catch(() => false)) {
      await apply.click();
      const cmp = page.getByRole("dialog", { name: "AI 改了這些地方" });
      if (await cmp.isVisible({ timeout: 4000 }).catch(() => false)) { await page.waitForTimeout(1200); await shot(`${name}-compare`); await cmp.getByRole("button", { name: "關閉比較" }).click(); }
      await page.getByRole("button", { name: "瀏覽", exact: true }).click();
      await page.waitForTimeout(1000);
      await section.scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `${outDir}${name}-after.png` });
    }
  },
  // 圈選生成 on the draft: a rectangle (canvas px) args[0..3] on page args[5], asking args[4].
  async draftRegion() {
    const [x0, y0, x1, y1, words, pageName, name = "region"] = args;
    await open();
    if (pageName) await page.getByRole("tab", { name: pageName, exact: true }).click();
    await page.getByRole("button", { name: /^圈選生成/ }).click();
    const canvas = page.getByTestId("canvas");
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox(), sc = box.width / 1440;
    const at = (x, y) => [box.x + x * sc, box.y + y * sc];
    await page.mouse.move(...at(+x0, +y0)); await page.mouse.down(); await page.mouse.move(...at(+x1, +y1), { steps: 8 }); await page.mouse.up();
    await page.getByRole("textbox", { name: "這裡想放什麼？" }).fill(words);
    await page.getByTestId("canvas").screenshot({ path: `${outDir}${name}-before.png` });
    await page.getByRole("button", { name: "立即生成" }).click();
    const dlg = page.getByRole("dialog", { name: "圈選生成預覽" });
    await dlg.waitFor({ timeout: 180000 });
    await page.waitForTimeout(1500);
    await shot(`${name}-preview`);
    console.log("region:", (await dlg.innerText()).replace(/\s+/g, " ").slice(0, 400));
    const apply = dlg.getByRole("button", { name: "套用", exact: true });
    if (await apply.isVisible().catch(() => false)) { await apply.click(); await page.waitForTimeout(1200); await page.keyboard.press("Escape"); await page.getByTestId("canvas").screenshot({ path: `${outDir}${name}-after.png` }); }
  },
  // Visual Critic from 上線前檢查, then apply what it can fix; screenshots before and after.
  async critic() {
    await open("網站");
    await page.waitForTimeout(1500);
    await frameShot(`${outDir}critic-before.png`);
    const { pageAction } = { pageAction: async (n) => { if (!(await page.getByRole("button", { name: n, exact: true }).isVisible())) await page.locator(".workbench-menu > summary").filter({ hasText: "頁面" }).click(); await page.getByRole("button", { name: n, exact: true }).click(); } };
    await pageAction("上線前檢查");
    const dlg = page.getByRole("dialog", { name: "上線前檢查" });
    await dlg.getByRole("button", { name: "請 AI 看一眼畫面" }).click();
    await dlg.getByText(/AI 已看過這一版|AI 這次|沒有完成/).first().waitFor({ timeout: 240000 });
    await page.waitForTimeout(800);
    await dlg.screenshot({ path: `${outDir}critic-report.png` });
    console.log("critic:", (await dlg.innerText()).replace(/\s+/g, " ").slice(0, 1500));
    const fix = dlg.getByRole("button", { name: /一次修正|套用 AI 的建議|修正這些/ }).first();
    if (await fix.isVisible().catch(() => false)) {
      await fix.click(); await page.waitForTimeout(2000);
      await dlg.screenshot({ path: `${outDir}critic-applied.png` }).catch(() => {});
      console.log("after fix:", (await dlg.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 600));
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1500);
    await frameShot(`${outDir}critic-after.png`);
  },
  // 預覽 at three widths, whole page, every page of the site.
  async previews() {
    const prefix = args[0] ?? "09-preview";
    for (const [w, h, label] of [[1440, 900, "desktop"], [834, 1112, "tablet"], [390, 844, "phone"]]) {
      await page.setViewportSize({ width: w, height: h });
      await open("預覽");
      await page.waitForTimeout(1500);
      const links = page.getByTestId("preview-frame").getByRole("navigation", { name: "網站頁面" }).getByRole("link");
      // Count every page link, also when the phone keeps them behind 選單.
      const n = Math.max(1, await page.getByTestId("preview-frame").locator('nav[aria-label="網站頁面"] a').count().catch(() => 0));
      for (let i = 0; i < n; i++) {
        if (i > 0) { const nav = page.getByTestId("preview-frame").getByRole("navigation", { name: "網站頁面" }); if (!(await nav.isVisible())) { await page.getByTestId("preview-frame").getByRole("button", { name: /選單/ }).first().click().catch(() => {}); } await nav.getByRole("link").nth(i).click(); await page.waitForTimeout(1200); }
        // Scroll through first so scroll-triggered reveals have run, as they would for a visitor.
        await page.evaluate(async () => { const s = document.querySelector(".preview-scroll"); const els = [s, document.scrollingElement].filter(Boolean); for (const el of els) { for (let y = 0; y <= el.scrollHeight; y += 300) { el.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } } });
        await page.waitForTimeout(900);
        await page.evaluate(() => { document.querySelector(".preview-scroll")?.scrollTo(0, 0); document.scrollingElement?.scrollTo(0, 0); });
        const frame = page.getByTestId("preview-frame");
        // Element shots inside a scroller leave the off-screen part unpainted: grow the window to the page first.
        const tall = await frame.evaluate((f) => Math.ceil(f.scrollHeight + f.getBoundingClientRect().top + 40));
        await page.setViewportSize({ width: w, height: Math.min(Math.max(h, tall), 12000) }); await page.waitForTimeout(700);
        await frame.screenshot({ path: `${outDir}${prefix}-${label}-p${i + 1}.png` });
        await page.setViewportSize({ width: w, height: h });
        const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        if (over) console.log("SIDEWAYS SCROLL", label, i + 1);
      }
    }
    await page.setViewportSize({ width, height });
  },
  // Free check: the h1 font and the brand variables as rendered, before and after a theme switch.
  async fontcheck() {
    await open("網站");
    const frame = page.getByTestId("preview-frame");
    const read = () => frame.locator(".rendered-page").first().evaluate((el) => { const h = el.querySelector("h1"); const cs = getComputedStyle(el); return { theme: el.dataset.theme, adType: el.dataset.adType, art: el.dataset.art, inlineVar: el.style.getPropertyValue("--pg-heading-font"), varOnH1: h ? getComputedStyle(h).getPropertyValue("--pg-heading-font").trim().slice(0, 60) : "", h1: h ? getComputedStyle(h).fontFamily.slice(0, 80) : "", btn: getComputedStyle(el.querySelector(".page-button") ?? el).backgroundColor }; });
    console.log("now", JSON.stringify(await read()));
    for (const t of args) { if (!(await page.getByRole("button", { name: t, exact: true }).isVisible())) await page.locator(".workbench-menu > summary").filter({ hasText: "檢視" }).click(); await page.getByRole("button", { name: t, exact: true }).click(); await page.waitForTimeout(600); console.log(t, JSON.stringify(await read())); await page.getByRole("button", { name: "撤銷修改", exact: true }).click(); }
  },
  // Load a PageSpec file as the site (free; for reproducing what a candidate showed).
  async loadPage() {
    await open("網站");
    await page.getByLabel("載入頁面檔案").setInputFiles(args[0]);
    await page.getByTestId("page-save-status").filter({ hasText: "已儲存" }).waitFor();
    await page.waitForTimeout(1200);
    await shot(args[1] ?? "loaded-page");
  },
  // Undo then redo the last draft change (free), and show the canvas.
  async undoredo() {
    await open();
    await page.getByTestId("canvas").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Control+z"); await page.waitForTimeout(800);
    await page.keyboard.press("Control+Shift+z"); await page.waitForTimeout(1500);
    await page.getByTestId("canvas").screenshot({ path: `${outDir}${args[0] ?? "redo"}.png` });
  },
  // Free check: computed style of the element containing args[0] on the site.
  async styleOf() {
    await open("網站");
    const el = page.getByTestId("preview-frame").locator("[data-page-id]").filter({ hasText: args[0] }).last();
    console.log(JSON.stringify(await el.evaluate((e) => { const cs = getComputedStyle(e); return { tag: e.tagName, cls: e.className.slice(0, 120), ts: e.getAttribute("data-ts"), styleAttr: e.getAttribute("style"), color: cs.color, size: cs.fontSize, varTs: cs.getPropertyValue("--ts-color") }; })));
  },
  // Free check: which CSS rules set display/grid on the container of the section containing args[0].
  async whoGrid() {
    await open("網站");
    const sec = page.getByTestId("preview-frame").locator(".page-section").filter({ hasText: args[0] }).first();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument", { depth: -1 });
    const id = await sec.evaluate((e) => { const c = e.querySelector(":scope > .page-container"); c.setAttribute("data-who", "1"); return getComputedStyle(c).display + " " + getComputedStyle(c).gridTemplateColumns; });
    console.log("container:", id);
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "[data-who]" });
    const m = await cdp.send("CSS.getMatchedStylesForNode", { nodeId });
    for (const r of m.matchedCSSRules ?? []) { const props = r.rule.style.cssProperties.filter((p) => /grid-template-columns|display/.test(p.name) && p.value).map((p) => p.name + ":" + p.value); if (props.length) console.log(r.rule.selectorList.text.slice(0, 160), "=>", props.join("; ")); }
  },
  // Free: list each rendered section's size and what hides its children.
  async probe() {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open("預覽"); await page.waitForTimeout(1500);
    const rows = await page.getByTestId("preview-frame").evaluate((f) => [...f.querySelectorAll("section, .page-section, [data-section-id]")].slice(0, 12).map((el) => { const r = el.getBoundingClientRect(); const kids = [...el.querySelectorAll("*")].slice(0, 200); const hidden = kids.filter((k) => { const c = getComputedStyle(k); return c.opacity === "0" || c.visibility === "hidden"; }); return { tag: el.tagName, cls: String(el.className).slice(0, 60), id: el.getAttribute("data-section-id"), h: Math.round(r.height), top: Math.round(r.top), kids: kids.length, hidden: hidden.length, sample: hidden.slice(0, 2).map((k) => String(k.className).slice(0, 50) + "|" + getComputedStyle(k).animationName + "|" + getComputedStyle(k).transform) }; }));
    console.log(JSON.stringify(rows, null, 1));
  },
  // Free: computed box and grid placement of every image in one section.
  async imgs() {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open("預覽"); await page.waitForTimeout(1500);
    const sel = args[0] ?? ".role-gallery";
    console.log(JSON.stringify(await page.getByTestId("preview-frame").evaluate((f, sel) => { const sec = f.querySelector(sel); const grid = sec?.querySelector("[style*=grid], .page-draft-layout, .draft-layout") ; return { grid: grid ? { cls: String(grid.className), rows: getComputedStyle(grid).gridTemplateRows, cols: getComputedStyle(grid).gridTemplateColumns } : null, imgs: [...(sec?.querySelectorAll("img") ?? [])].map((im) => { let w = im; const chain = []; for (let i = 0; i < 4 && w; i++, w = w.parentElement) { const c = getComputedStyle(w); chain.push(String(w.className).slice(0, 40) + " ga=" + c.gridArea + " ar=" + c.aspectRatio + " h=" + Math.round(w.getBoundingClientRect().height)); } return chain; }) }; }, sel), null, 1));
  },
  // Free: download the React export, install, build, serve, and screenshot every page at three widths.
  async export() {
    await open("網站");
    const dl = page.waitForEvent("download", { timeout: 60000 });
    if (!(await page.getByRole("button", { name: "匯出 React 專案", exact: true }).isVisible())) await page.locator(".workbench-menu > summary").filter({ hasText: "頁面" }).click();
    await page.getByRole("button", { name: "匯出 React 專案", exact: true }).click();
    const anyway = page.getByRole("dialog", { name: "上線前檢查" });
    if (await anyway.isVisible({ timeout: 2500 }).catch(() => false)) { await anyway.screenshot({ path: `${outDir}20-prelaunch-check.png` }); await anyway.getByRole("button", { name: "仍要匯出" }).click(); }
    const file = await dl;
    console.log("download", file.suggestedFilename(), await file.failure());
    const dir = `/tmp/sketch-accept-export/${site}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    await file.saveAs(`${dir}/site.zip`);
    execFileSync("python3", ["-c", "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])", `${dir}/site.zip`, `${dir}/site`]);
    const pkg = readFileSync(`${dir}/site/package.json`, "utf8"); console.log("openai in package:", pkg.includes("openai"));
    execFileSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: `${dir}/site`, stdio: "ignore", timeout: 240000 });
    execFileSync("npm", ["run", "build"], { cwd: `${dir}/site`, stdio: "ignore", timeout: 180000 });
    const port = 4917 + "ABC".indexOf(site);
    const srv = spawn("npm", ["run", "preview", "--", "--port", String(port), "--strictPort"], { cwd: `${dir}/site`, stdio: "ignore", detached: true });
    try {
      for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
      const sp = await ctx.newPage();
      for (const [w, h, label] of [[1440, 900, "desktop"], [834, 1112, "tablet"], [390, 844, "phone"]]) {
        await sp.setViewportSize({ width: w, height: h });
        await sp.goto(`http://127.0.0.1:${port}/`); await sp.waitForTimeout(1200);
        const nav = sp.getByRole("navigation", { name: "網站頁面" });
        const n = Math.max(1, await nav.getByRole("link").count().catch(() => 0));
        for (let i = 0; i < n; i++) {
          if (i > 0) { if (!(await nav.isVisible())) await sp.getByRole("button", { name: /選單/ }).first().click().catch(() => {}); await nav.getByRole("link").nth(i).click(); await sp.waitForTimeout(1000); }
          await sp.evaluate(async () => { for (let y = 0; y <= document.documentElement.scrollHeight; y += 300) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); } scrollTo(0, 0); });
          await sp.waitForTimeout(600);
          await sp.screenshot({ path: `${outDir}21-export-${label}-p${i + 1}.png`, fullPage: true });
          const over = await sp.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); if (over) console.log("EXPORT SIDEWAYS", label, i + 1);
          console.log("export", label, i + 1, await sp.evaluate(() => [...document.querySelectorAll(".page-section")].map((e) => (e.querySelector("h1,h2,h3")?.textContent ?? "").trim().slice(0, 12)).join(" | ")));
        }
      }
    } finally { try { process.kill(-srv.pid); } catch {} }
  },
  async refsLook() {
    await open();
    await page.getByRole("button", { name: /^描述網站/ }).click();
    await page.getByRole("dialog", { name: "描述你的網站" }).getByRole("region", { name: "參考圖片" }).screenshot({ path: outDir + (args[0] ?? "02-references") + ".png" });
  },
  async evalFrame() {
    await open("預覽"); await page.waitForTimeout(1200);
    console.log(JSON.stringify(await page.getByTestId("preview-frame").evaluate(new Function("f", args[0]))));
  },
  // Free: on the 網站 tab's local refresh after a draft change, take the selected direction.
  async useVersion() {
    await open("網站");
    await page.waitForTimeout(1500);
    await shot(args[0] ?? "refresh-candidates");
    const cand = page.getByRole("main", { name: "生成候選預覽" });
    await cand.getByRole("button", { name: "使用此版本", exact: true }).click();
    const replace = cand.getByRole("button", { name: "取代網站" });
    if (await replace.isVisible({ timeout: 1500 }).catch(() => false)) await replace.click();
    await cand.waitFor({ state: "detached", timeout: 30000 });
    await page.waitForTimeout(1200);
    await shot((args[0] ?? "refresh") + "-used");
  },
  // Free: the version timeline; with an index, restore that version.
  async versions() {
    await open("網站");
    if (!(await page.getByRole("button", { name: "版本紀錄", exact: true }).isVisible())) await page.locator(".workbench-menu > summary").filter({ hasText: "頁面" }).click();
    await page.getByRole("button", { name: "版本紀錄", exact: true }).click();
    const items = page.getByRole("list", { name: "版本時間軸" }).getByRole("listitem");
    await items.first().waitFor();
    const n = await items.count();
    for (let i = 0; i < n; i++) console.log(i, (await items.nth(i).innerText()).replace(/\s+/g, " ").slice(-60));
    await page.waitForTimeout(800);
    await shot(args[1] ?? "versions");
    if (args[0] !== undefined && args[0] !== "") {
      await items.nth(Number(args[0])).getByRole("button", { name: "預覽", exact: true }).click();
      await page.waitForTimeout(800);
      await page.getByRole("button", { name: "還原這一版" }).click();
      await page.waitForTimeout(1500);
      await shot((args[1] ?? "versions") + "-restored");
      console.log("status:", await page.getByRole("status").filter({ hasText: "還原" }).first().textContent().catch(() => ""));
    }
  },
  // The 網站 tab's "更新網站" bar (after a draft change), then take the first direction.
  async updateSite() {
    await open("網站");
    await page.waitForTimeout(800);
    await shot((args[0] ?? "update") + "-bar");
    await page.locator(".site-update-bar").getByRole("button").first().click();
    const cand = page.getByRole("main", { name: "生成候選預覽" });
    await cand.waitFor({ timeout: 240000 });
    await page.waitForTimeout(2000);
    await shot((args[0] ?? "update") + "-candidates");
    await cand.getByRole("button", { name: "使用此版本", exact: true }).click();
    const replace = cand.getByRole("button", { name: "取代網站" });
    if (await replace.isVisible({ timeout: 1500 }).catch(() => false)) await replace.click();
    await cand.waitFor({ state: "detached", timeout: 30000 });
    await page.waitForTimeout(1500);
    await shot((args[0] ?? "update") + "-used");
  },
  async evalPage() {
    await open(args[1] ?? "網站"); await page.waitForTimeout(1200);
    console.log(JSON.stringify(await page.evaluate(new Function("return (async () => {" + args[0] + "})()"))));
  },
  // Free: accept the first AI-proposed section (自由創作), then show the draft.
  async proposal() {
    await open("網站");
    await page.waitForTimeout(1200);
    const box = page.getByRole("dialog", { name: /AI 提議新增的區塊/ });
    if (!(await box.isVisible().catch(() => false))) { console.log("no proposals shown"); await shot("18-no-proposals"); return; }
    await box.screenshot({ path: `${outDir}18-proposals.png` });
    await box.getByRole("button", { name: "加入草稿" }).first().click();
    await page.waitForTimeout(1500);
    await shot("18-proposal-added");
    console.log("status:", await page.getByRole("status").first().textContent().catch(() => ""));
  },
  // Free: the first page (or args[1]) of the site in 預覽 at desktop width, whole page, quickly.
  async quick() {
    await page.setViewportSize({ width: Number(args[2] ?? 1440), height: 900 });
    await open("預覽"); await page.waitForTimeout(1200);
    const frame = page.getByTestId("preview-frame");
    if (args[1] && args[1] !== "1") { const nav = frame.locator('nav[aria-label="網站頁面"] a').nth(Number(args[1]) - 1); await nav.click({ force: true }).catch(() => {}); await page.waitForTimeout(900); }
    await page.evaluate(async () => { const s = document.querySelector(".preview-scroll"); for (const el of [s, document.scrollingElement].filter(Boolean)) { for (let y = 0; y <= el.scrollHeight; y += 400) { el.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } el.scrollTo(0, 0); } });
    await page.waitForTimeout(700);
    const tall = await frame.evaluate((f) => Math.ceil(f.scrollHeight + f.getBoundingClientRect().top + 40));
    await page.setViewportSize({ width: Number(args[2] ?? 1440), height: Math.min(Math.max(900, tall), 12000) }); await page.waitForTimeout(600);
    await frame.screenshot({ path: `${outDir}${args[0] ?? "quick"}.png` });
  },
  async look() { await open(args[0]); await shot(args[1] ?? "look"); },
};
try {
  if (!S[step]) throw new Error("unknown step " + step);
  await S[step]();
} catch (e) {
  console.log("STEP FAILED", e.message.split("\n")[0]);
  await page.screenshot({ path: outDir + `fail-${step}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (requests.length) writeFileSync(`${outDir}requests-${step}-${Date.now()}.json`, JSON.stringify({ requests, responses }, null, 1));
  if (log.length) console.log(log.slice(0, 8).join("\n"));
  await ctx.close();
}
