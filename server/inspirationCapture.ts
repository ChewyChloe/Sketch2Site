import { cleanStyle, robotsAllows, safeUrl, type StyleObserved } from "../src/inspiration";
import { classifyEvidence, resolveWorkUrl, type EvidenceType } from "../src/designSources";

// Screenshots of the found pages (MengTo/Skills stitched-full-page-capture, MIT, adapted): warm
// the page by scrolling once so lazy media and reveals mount, go back to the top, then take settled
// viewport shots (about 2 s after each scroll) and stitch them; at desktop width and at phone width.
// Before any capture the site's robots.txt is read (groups for OpenAI's agents first, since the
// pictures go to OpenAI for analysis). A gallery entry or case study is followed to the real site
// it shows, through the page's own "visit site" link; when that fails the gallery page itself is
// captured and labelled as such. Nothing is stored on the server.

/** What moved while the page was scrolled and hovered (observed in the browser, not guessed). */
export type MotionObserved = { stickyHeader: boolean; revealOnScroll: number; loops: number; parallax: boolean; hoverZoom: boolean; carousel: boolean };
export type Capture =
  | { url: string; jpeg: string; phone?: string; evidence: EvidenceType; capturedUrl: string; motion?: MotionObserved; style?: StyleObserved }
  | { url: string; skipped: "robots" | "unreachable" | "blank" | "unsafe" | "timeout" | "limit" };

/** true / false from robots.txt; null when it could not be read (the site is not reached then). */
async function robotsOf(url: URL, fetchImpl: typeof fetch): Promise<boolean | null> {
  try {
    const r = await fetchImpl(new URL("/robots.txt", url.origin), { signal: AbortSignal.timeout(8000), redirect: "follow" });
    if (r.status === 404 || r.status === 410) return true; // no robots.txt: nothing disallowed
    if (!r.ok) return null;
    return robotsAllows((await r.text()).slice(0, 100000), url.pathname);
  } catch {
    return null; // unreadable robots.txt: skip rather than guess
  }
}
async function allowed(url: URL, fetchImpl: typeof fetch) { return (await robotsOf(url, fetchImpl)) === true; }
/** Why a capture cannot go ahead, or "" when it can. */
async function robotsSkip(url: URL, fetchImpl: typeof fetch): Promise<"" | "robots" | "unreachable"> {
  const r = await robotsOf(url, fetchImpl);
  return r === true ? "" : r === false ? "robots" : "unreachable";
}

/**
 * The real site a gallery entry or case study points at, read from the page's own links (the
 * page is fetched only when its robots.txt allows it). Undefined when it names none.
 */
export async function resolveWork(url: URL, fetchImpl: typeof fetch = fetch): Promise<URL | undefined> {
  const kind = classifyEvidence(url.toString());
  if (kind !== "gallery-entry" && kind !== "case-study") return undefined;
  if (!(await allowed(url, fetchImpl))) return undefined;
  try {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(12000), redirect: "follow" });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("html")) return undefined;
    const html = (await r.text()).slice(0, 1_500_000);
    const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,300}?)<\/a>/gi)].map((m) => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() }));
    const work = resolveWorkUrl(url.toString(), links);
    return work ? safeUrl(new URL(work, url).toString()) ?? undefined : undefined;
  } catch {
    return undefined;
  }
}

/** Which page to capture: the real site when the address is a gallery entry or case study. */
async function target(raw: string, fetchImpl: typeof fetch) {
  const url = safeUrl(raw);
  if (!url) return null;
  const work = await resolveWork(url, fetchImpl);
  return work ? { url: work, evidence: "work-site" as EvidenceType } : { url, evidence: classifyEvidence(url.toString()) };
}

/** A public name that resolves to a private or local address is refused (no reaching the local network). */
export function privateAddress(ip: string) {
  const v4 = ip.replace(/^::ffff:/, "");
  return /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(v4) || /^(::1?$|f[cd]|fe80)/i.test(ip);
}
async function publicHost(host: string) {
  try {
    const { lookup } = await import("node:dns/promises");
    const all = await lookup(host, { all: true });
    return all.length > 0 && all.every((a) => !privateAddress(a.address));
  } catch {
    return false;
  }
}

// Runs in the captured page (as plain source, so no bundler helpers leak into it).
const MOTION_PROBE = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const els = Array.from(document.querySelectorAll("body *")).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 80 && r.height > 40 && r.top > innerHeight; }).slice(0, 400);
  const before = els.map((e) => { const c = getComputedStyle(e); return { o: Number(c.opacity), t: c.transform }; });
  for (let y = 0; y < Math.min(document.body.scrollHeight, 6000); y += 600) { window.scrollTo(0, y); await wait(260); }
  await wait(600);
  let reveal = 0;
  els.forEach((e, i) => { const c = getComputedStyle(e), b = before[i], o = Number(c.opacity); if ((b.o < 0.5 && o > 0.9) || (b.t !== "none" && c.transform === "none" && b.o < 1)) reveal++; });
  const probe = els.slice(0, 150);
  window.scrollTo(0, 900); await wait(250);
  const t1 = probe.map((e) => getComputedStyle(e).transform);
  window.scrollTo(0, 1300); await wait(250);
  const parallax = probe.some((e, i) => { const t2 = getComputedStyle(e).transform; return t1[i] !== t2 && t1[i] !== "none" && t2 !== "none" && !e.getAnimations().length; });
  const sticky = Array.from(document.querySelectorAll("body *")).some((e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return (c.position === "fixed" || c.position === "sticky") && r.top <= 2 && r.width > innerWidth * 0.6 && r.height > 30 && r.height < 200; });
  const loops = document.getAnimations().filter((a) => a.playState === "running" && a.effect && a.effect.getTiming().iterations === Infinity).length;
  const carousel = !!document.querySelector('[aria-roledescription="carousel"], .swiper, .slick-slider, .splide, .glide, [class*="carousel"]');
  window.scrollTo(0, 0); await wait(300);
  return { stickyHeader: sticky, revealOnScroll: reveal, loops, parallax, carousel, hoverZoom: false };
})()`;

// Reads the design the page actually shows, from computed styles (plain source, like MOTION_PROBE).
// Colours go through a canvas so any CSS colour form becomes #rrggbb; nothing but colours, font
// kinds and numbers is returned, and the caller checks even those (cleanStyle).
export const STYLE_PROBE = `(() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const hex = (c) => { if (!cx || !c) return null; cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return d[3] < 200 ? null : "#" + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join(""); };
  const own = (e) => hex(getComputedStyle(e).backgroundColor);
  const ground = (e) => { for (let n = e; n; n = n.parentElement) { const h = own(n); if (h) return h; } return "#ffffff"; };
  const kind = (f) => { const s = String(f).toLowerCase().split(",")[0]; return /mono|courier|consol/.test(s) ? "mono" : /round|nunito|quicksand|huninn/.test(s) ? "rounded" : /sans|gothic|hei|黑/.test(s) ? "sans" : /serif|garamond|times|georgia|playfair|mincho|ming|song|宋|明/.test(s) ? "serif" : "sans"; };
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 8 && r.top < innerHeight * 2 && r.bottom > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const sat = (h) => { const n = parseInt(h.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(mx + mn - 1)); };
  const out = {};
  const paper = ground(document.body); out.paper = paper;
  const texts = Array.from(document.querySelectorAll("h1, h2, h3, p, li, span, a, div")).filter((e) => seen(e) && Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)).slice(0, 600);
  const size = (e) => parseFloat(getComputedStyle(e).fontSize) || 0;
  const head = texts.slice().sort((a, b) => size(b) - size(a))[0];
  const body = texts.find((e) => e.textContent.trim().length > 40 && size(e) <= 22) || texts.find((e) => e.tagName === "P");
  if (head) { const c = getComputedStyle(head); out.headingFont = kind(c.fontFamily); const w = parseInt(c.fontWeight, 10); if (w >= 100 && w <= 900) out.headingWeight = w; }
  if (body) { const c = getComputedStyle(body); out.bodyFont = kind(c.fontFamily); const ink = hex(c.color); if (ink) out.ink = ink; }
  const acts = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="submit"]')).filter(seen);
  const filled = acts.find((e) => { const h = own(e); return h && h !== paper && sat(h) > 0.25 && e.getBoundingClientRect().height < 90; }) || acts.find((e) => { const h = own(e); return h && h !== paper && e.getBoundingClientRect().height < 90; });
  if (filled) { out.accent = own(filled); const r = parseFloat(getComputedStyle(filled).borderTopLeftRadius); if (r >= 0) out.radius = Math.min(999, Math.round(r)); }
  else { const link = acts.map((e) => hex(getComputedStyle(e).color)).find((h) => h && sat(h) > 0.35); if (link) out.accent = link; }
  return out;
})()`;

/** Local development: Playwright Chromium in this environment. */
export async function captureWithPlaywright(raw: string, fetchImpl: typeof fetch = fetch): Promise<Capture> {
  const t = await target(raw, fetchImpl);
  if (!t) return { url: raw, skipped: "unsafe" };
  const url = t.url;
  if (!process.env.HTTPS_PROXY && !(await publicHost(url.hostname))) return { url: raw, skipped: "unsafe" };
  { const why = await robotsSkip(url, fetchImpl); if (why) return { url: raw, skipped: why }; }
  // Local Node server only. A computed name keeps the Cloudflare bundle from pulling Playwright in.
  const name = "playwright";
  const { chromium } = (await import(/* @vite-ignore */ name)) as typeof import("playwright");
  // Use the environment's outbound proxy when there is one (the browser does not read HTTPS_PROXY itself).
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}) });
  try {
    const shoot = async (width: number, height: number, mobile: boolean) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
      const page = await ctx.newPage();
      try {
        try { await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 25000 }); } catch { return null; }
        await page.waitForTimeout(2500);
        // Warm: scroll through once so lazy content and reveals mount, then back to the top.
        // Observe motion while warming: which elements change as they scroll into view, what keeps
        // moving, whether a header stays, whether something moves against the scroll (parallax).
        // The design the page shows, read before anything is scrolled or hidden.
        let style: StyleObserved | undefined;
        if (!mobile) { try { style = cleanStyle(await page.evaluate(STYLE_PROBE)); } catch { /* a page that blocks script evaluation teaches nothing here */ } }
        const motion = mobile ? undefined : (await page.evaluate(MOTION_PROBE)) as MotionObserved;
        // Hover the first large picture: does it zoom?
        if (motion) {
          const img = page.locator("img").filter({ visible: true }).first();
          try {
            const box = await img.boundingBox();
            if (box && box.width > 200) {
              const before = await img.evaluate((e) => e.getBoundingClientRect().width);
              await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(800);
              const after = await img.evaluate((e) => e.getBoundingClientRect().width);
              motion.hoverZoom = after > before * 1.02;
              await page.mouse.move(0, 0);
            }
          } catch { /* no picture to hover */ }
        }
        const shots: Buffer[] = [];
        for (const [i, y] of [0, height - 50].entries()) {
          await page.evaluate((top) => window.scrollTo(0, top), y);
          await page.waitForTimeout(2000);
          // Fixed bars only once, on the first screen.
          if (i === 1) await page.evaluate(() => { for (const e of document.querySelectorAll<HTMLElement>("body *")) { const p = getComputedStyle(e).position; if (p === "fixed" || p === "sticky") e.style.setProperty("visibility", "hidden", "important"); } });
          shots.push(await page.screenshot({ type: "png" }));
        }
        // Stitch and shrink in the browser (no image library); reject a nearly blank result.
        return await page.evaluate(async ([pngs, outW]) => {
          const imgs = await Promise.all((pngs as string[]).map((b64) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = "data:image/png;base64," + b64; })));
          const w = outW as number, scale = w / imgs[0].width, h = Math.round(imgs.reduce((n, i) => n + i.height, 0) * scale);
          const c = document.createElement("canvas"); c.width = w; c.height = h;
          const ctx2 = c.getContext("2d")!; let y = 0;
          for (const i of imgs) { ctx2.drawImage(i, 0, y, w, i.height * scale); y += i.height * scale; }
          const d = ctx2.getImageData(0, 0, w, h).data; let sum = 0, sq = 0, n = 0;
          for (let k = 0; k < d.length; k += 64) { const v = (d[k] + d[k + 1] + d[k + 2]) / 3; sum += v; sq += v * v; n++; }
          return { jpeg: c.toDataURL("image/jpeg", 0.72), sd: Math.sqrt(sq / n - (sum / n) ** 2) };
        }, [shots.map((b) => b.toString("base64")), mobile ? 360 : 768] as const).then((r) => ({ ...r, motion, style }));
      } finally {
        await ctx.close();
      }
    };
    const desktop = await shoot(1440, 900, false);
    if (!desktop) return { url: raw, skipped: "unreachable" };
    if (desktop.sd < 6) return { url: raw, skipped: "blank" };
    const phone = await shoot(390, 844, true);
    return { url: raw, capturedUrl: url.toString(), evidence: t.evidence, jpeg: desktop.jpeg, ...(phone && phone.sd >= 6 ? { phone: phone.jpeg } : {}), ...(desktop.motion ? { motion: desktop.motion } : {}), ...(desktop.style ? { style: desktop.style } : {}) };
  } finally {
    await browser.close();
  }
}

/** Cloudflare Browser Run's Workers binding (wrangler: browser = { binding = "BROWSER" }). */
export type BrowserBinding = { quickAction(action: "screenshot", options: Record<string, unknown>): Promise<Response> };
/**
 * Production (Cloudflare has no local browser): Cloudflare Browser Run (formerly Browser Rendering).
 * With a BROWSER binding no token is needed; otherwise the REST endpoint with CF_ACCOUNT_ID and a
 * token with "Browser Run - Edit" (CF_BROWSER_TOKEN). The documented path is /browser-run/screenshot;
 * the older /browser-rendering/screenshot is tried once when the new one is not found.
 */
export async function captureWithBrowserRendering(raw: string, env: { CF_ACCOUNT_ID?: string; CF_BROWSER_TOKEN?: string; BROWSER?: BrowserBinding }, fetchImpl: typeof fetch = fetch): Promise<Capture> {
  const t = await target(raw, fetchImpl);
  if (!t) return { url: raw, skipped: "unsafe" };
  const binding = env.BROWSER && typeof env.BROWSER.quickAction === "function" ? env.BROWSER : undefined;
  if (!binding && (!env.CF_ACCOUNT_ID || !env.CF_BROWSER_TOKEN)) return { url: raw, skipped: "unreachable" };
  const url = t.url;
  { const why = await robotsSkip(url, fetchImpl); if (why) return { url: raw, skipped: why }; }
  const shot = async (width: number, height: number, mobile: boolean) => {
    const options = { url: url.toString(), viewport: { width, height, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }, gotoOptions: { waitUntil: "networkidle2", timeout: 25000 }, screenshotOptions: { type: "jpeg", quality: 60 } };
    let r: Response;
    if (binding) r = await binding.quickAction("screenshot", options);
    else {
      const call = (path: string) => fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CF_ACCOUNT_ID!)}/${path}/screenshot`, {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: { Authorization: `Bearer ${env.CF_BROWSER_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify(options),
      });
      r = await call("browser-run");
      if (r.status === 404) r = await call("browser-rendering");
    }
    if (r.status === 429) return "limit" as const;
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("image")) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length < 4000) return null;
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return "data:image/jpeg;base64," + btoa(bin);
  };
  const desktop = await shot(1440, 1750, false);
  if (desktop === "limit") return { url: raw, skipped: "limit" };
  if (!desktop) return { url: raw, skipped: "unreachable" };
  const phone = await shot(390, 1688, true);
  return { url: raw, capturedUrl: url.toString(), evidence: t.evidence, jpeg: desktop, ...(phone && phone !== "limit" ? { phone } : {}) };
}

/**
 * Captures several pages, two at a time, each within its own time limit and all within a total
 * one. A page that is slow or fails is reported as skipped; the others still come back, so one
 * site that never answers cannot keep the whole inspiration board from appearing.
 */
export async function captureAll(urls: string[], capture: (url: string) => Promise<Capture>, limits: { perUrlMs?: number; totalMs?: number; concurrency?: number } = {}): Promise<Capture[]> {
  const perUrl = limits.perUrlMs ?? 60_000, deadline = Date.now() + (limits.totalMs ?? 110_000);
  const out: Capture[] = new Array(urls.length);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const i = next++, url = urls[i];
      const left = deadline - Date.now();
      if (left <= 0) { out[i] = { url, skipped: "timeout" }; continue; }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<Capture>((res) => { timer = setTimeout(() => res({ url, skipped: "timeout" }), Math.min(perUrl, left)); });
      out[i] = await Promise.race([capture(url).catch((): Capture => ({ url, skipped: "unreachable" })), timeout]);
      clearTimeout(timer);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limits.concurrency ?? 2, urls.length) }, worker));
  return out;
}
