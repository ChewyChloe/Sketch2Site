// Free design research: full-page captures of real work sites at desktop (1440) and phone (390).
// Method adapted from MengTo/Skills stitched-full-page-capture (MIT): read robots.txt first, warm the
// page by scrolling once so lazy media and reveals mount, then capture viewport by viewport (hiding
// fixed and sticky elements after the first screen) and stitch. Blocked asset hosts are recorded so a
// missing picture is never mistaken for the design. No AI call; nothing is sent anywhere.
// Usage: node scripts/design-research-capture.cjs <cases.json> <out-dir>
//   cases.json: [{ "slug": "afuri", "url": "https://afuribrewing.com/" }, ...]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const [casesFile, outDir] = process.argv.slice(2);
const cases = JSON.parse(fs.readFileSync(casesFile, "utf8"));
const MAX = { d: 9000, m: 12000 }; // stop after this many CSS pixels of height

// Which rules apply to this research session: a group naming Claude-User (user-requested fetches)
// wins; otherwise groups naming other Anthropic agents are honoured (a site that bars them is
// skipped even when its general rules allow everything); otherwise the general (*) group.
const TIERS = [["claude-user"], ["claudebot", "claude-web", "anthropic-ai"], ["*"]];
async function robotsAllow(url) {
  // Needs NODE_USE_ENV_PROXY=1 where outbound traffic goes through a proxy. An unreadable robots.txt
  // (network error) skips the site; a missing one (404) allows it.
  let text;
  try {
    const r = await fetch(new URL("/robots.txt", url), { signal: AbortSignal.timeout(15000) });
    if (r.status === 404 || r.status === 410) return { ok: true, note: "no robots.txt" };
    if (!r.ok) return { ok: false, note: `robots.txt ${r.status}` };
    text = await r.text();
  } catch (e) { return { ok: false, note: "robots.txt unreachable: skipped" }; }
  const groups = []; let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim(); if (!line) continue;
    const [k, ...rest] = line.split(":"); const key = k.trim().toLowerCase(), v = rest.join(":").trim();
    if (key === "user-agent") { if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); }
    else if ((key === "allow" || key === "disallow") && cur) cur.rules.push({ allow: key === "allow", path: v });
  }
  const p = new URL(url).pathname;
  for (const tier of TIERS) {
    const hit = groups.filter((g) => g.agents.some((a) => tier.includes(a)));
    if (!hit.length) continue;
    // Longest matching rule decides; Allow wins a tie.
    let best = null;
    for (const r of hit.flatMap((g) => g.rules)) {
      if (!r.path) continue;
      const pat = r.path.replace(/\*$/, "");
      if (p.startsWith(pat) && (!best || pat.length > best.len || (pat.length === best.len && r.allow))) best = { len: pat.length, ...r };
    }
    return best && !best.allow ? { ok: false, note: `${tier[0]}${tier.length > 1 ? "…" : ""} Disallow ${best.path}` } : { ok: true, note: `allowed (${tier[0]})` };
  }
  return { ok: true, note: "allowed" };
}

(async () => {
  const b = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}) });
  const report = [];
  for (const c of cases) {
    const dir = path.join(outDir, c.slug); fs.mkdirSync(dir, { recursive: true });
    const robots = await robotsAllow(c.url);
    const entry = { ...c, robots: robots.note, captures: {}, blockedHosts: [] };
    if (!robots.ok) { entry.skipped = "robots"; report.push(entry); console.log(c.slug, "skipped (robots)"); continue; }
    for (const [w, h, tag] of [[1440, 900, "d"], [390, 844, "m"]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: tag === "m", hasTouch: tag === "m", locale: "ja-JP",
        userAgent: tag === "m" ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" : undefined });
      const p = await ctx.newPage();
      const blocked = new Set();
      p.on("requestfailed", (r) => { try { blocked.add(new URL(r.url()).host); } catch {} });
      try {
        await p.goto(c.url, { waitUntil: "domcontentloaded", timeout: 45000 });
        await p.waitForTimeout(3500); // intro animations / loaders
        // Warm: scroll through so lazy media and reveals mount.
        const total = await p.evaluate(async (max) => {
          const el = document.scrollingElement || document.documentElement;
          for (let y = 0; y < Math.min(el.scrollHeight, max); y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 220)); }
          window.scrollTo(0, 0);
          return Math.min(el.scrollHeight, max);
        }, MAX[tag]);
        await p.waitForTimeout(1500);
        const shots = [];
        let y = 0, i = 0;
        while (y < total && i < 30) {
          await p.evaluate((top) => window.scrollTo(0, top), y);
          await p.waitForTimeout(900);
          if (i === 1) await p.evaluate(() => { for (const e of document.querySelectorAll("body *")) { const s = getComputedStyle(e).position; if (s === "fixed" || s === "sticky") e.style.setProperty("visibility", "hidden", "important"); } });
          const actual = await p.evaluate(() => window.scrollY);
          const f = path.join(dir, `${tag}-${String(i).padStart(2, "0")}.png`);
          await p.screenshot({ path: f });
          shots.push({ file: f, y: actual });
          if (actual + h >= total || (i > 0 && actual === shots[i - 1].y)) break; // end, or the page scrolls itself (scroll-jacking)
          y += h; i++;
        }
        entry.captures[tag] = { total, segments: shots.map((s) => ({ file: path.basename(s.file), y: s.y })), viewport: [w, h] };
      } catch (e) {
        entry.captures[tag] = { error: String(e).slice(0, 160) };
      }
      entry.blockedHosts = [...new Set([...entry.blockedHosts, ...blocked])];
      await ctx.close();
    }
    report.push(entry);
    console.log(c.slug, JSON.stringify({ d: entry.captures.d?.segments?.length ?? entry.captures.d?.error, m: entry.captures.m?.segments?.length ?? entry.captures.m?.error, blocked: entry.blockedHosts.length }));
  }
  fs.writeFileSync(path.join(outDir, "capture-report.json"), JSON.stringify(report, null, 2));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
