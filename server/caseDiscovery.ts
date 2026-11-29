import { robotsAllows, safeUrl } from "../src/inspiration";

// 上網找靈感, stage 1 and 2 without AI (2026-11-29): find real cases on curated design galleries and
// read each case's original website address from the gallery's own page.
// - Only the gallery's public listing pages are read, when its robots.txt allows the path; one
//   listing per gallery per search, at most one request every 2 s per host, results kept 6 hours.
// - Nothing is logged in, no CAPTCHA or bot check is passed, no paid content is read. A gallery that
//   refuses, times out or changes its pages is reported as such; the other stages still work.
// - Page text is untrusted: only addresses (public https, re-checked) and short titles are kept.
// Stages 3 (screenshots, Browser Run) and 4 (analysis) run on what this returns.

export type DiscoverySource = "muuuuu" | "awwwards" | "io3000" | "responsive-jp";
export type DiscoveredCase = { source: DiscoverySource; title: string; caseUrl: string; originalUrl: string | null; date?: string };
export type StageStatus = "ok" | "robots" | "unreachable" | "changed" | "empty";
export type Discovery = { cases: DiscoveredCase[]; sources: { source: DiscoverySource; status: StageStatus; listing: string; found: number }[] };

const userAgent = "Sketch2Site/1.0 (design reference discovery; low frequency)";
const clean = (s: string, n: number) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?38;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const publicHttps = (raw: string, base?: string) => { try { const u = safeUrl(new URL(raw.replace(/&#0?38;|&amp;/g, "&"), base).toString()); return u ? u.toString() : null; } catch { return null; } };

// MUUUUU categories (from its own category list), chosen from the owner's words: a site type when
// the need is about what the site is (portfolio, recruiting), else the industry.
const muuuuuCategories: [RegExp, string][] = [
  [/作品集|個人作品|portfolio|履歷|個人介紹|自我介紹/i, "sitetype/portfolio"],
  [/招募|徵才|recruit|採用/i, "sitetype/recruit"],
  [/招生|社團|學校|大學|課程|教育|補習|club|school|course|education/i, "industry/school"],
  [/活動|展覽|音樂祭|市集|演出|event|festival|exhibition/i, "industry/entertainment"],
  [/咖啡|餐|食|甜點|麵包|烘焙|茶|酒|料理|cafe|coffee|restaurant|food|bakery/i, "industry/restaurant"],
  [/攝影|設計|藝術|插畫|展|photo|design|art|illustration/i, "industry/art"],
  [/美容|美髮|美甲|沙龍|beauty|salon/i, "industry/beauty"],
  [/旅|民宿|飯店|住宿|hotel|travel|trip/i, "industry/trip"],
  [/音樂|樂團|music|band/i, "industry/music"],
  [/健身|運動|瑜伽|sport|fitness|yoga/i, "industry/sports"],
  [/醫|診所|牙|clinic|hospital|health/i, "industry/healthcare"],
  [/服飾|時尚|衣|fashion|apparel/i, "industry/fashionall"],
  [/建築|室內|裝潢|architect|interior|building/i, "industry/building"],
  [/科技|軟體|app|saas|tech|software/i, "industry/technology"],
  [/婚|wedding/i, "industry/wedding"],
  [/兒童|親子|kids|child/i, "industry/kids"],
];
export function muuuuuCategory(words: string) {
  return muuuuuCategories.find(([re]) => re.test(words))?.[1] ?? "sitetype/brand";
}

/** Reads one MUUUUU listing page: each item names its case page, its title and the original site. */
export function parseMuuuuuListing(html: string): DiscoveredCase[] {
  const out: DiscoveredCase[] = [];
  const items = html.split(/<li class="c-post-list__item[^"]*"/).slice(1, 41);
  for (const item of items) {
    const original = item.match(/<a href="([^"]+)" class="c-post-list__link"/)?.[1];
    const title = item.match(/class="c-post-list__title-link[^"]*">([\s\S]{0,300}?)<\/a>/)?.[1];
    const casePage = item.match(/<a href="(https:\/\/muuuuu\.org\/[a-z-]+\/[a-z0-9-]+\/\d+\.html)"/)?.[1];
    const date = item.match(/<time datetime="(\d{4}-\d{2}-\d{2})"/)?.[1];
    if (!casePage || !title) continue;
    const originalUrl = original ? publicHttps(original) : null;
    out.push({ source: "muuuuu", title: clean(title, 80) || "MUUUUU", caseUrl: casePage, originalUrl: originalUrl && !originalUrl.startsWith("https://muuuuu.org/") ? originalUrl : null, ...(date ? { date } : {}) });
  }
  return out;
}

/**
 * Reads an Awwwards listing by its entry addresses (/sites/<name>); the original site is read later
 * from each entry's own "visit site" link (resolveWork). Not verified from the development
 * environment (Awwwards reset the connection there); it reports "unreachable" when that happens.
 */
export function parseAwwwardsListing(html: string): DiscoveredCase[] {
  const seen = new Set<string>(), out: DiscoveredCase[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href="((?:https:\/\/www\.awwwards\.com)?\/sites\/[a-z0-9-]{2,80}\/?)"[^>]*>([\s\S]{0,400}?)<\/a>/gi)) {
    const caseUrl = publicHttps(m[1], "https://www.awwwards.com/");
    if (!caseUrl || seen.has(caseUrl)) continue;
    seen.add(caseUrl);
    const title = clean(m[2], 80) || caseUrl.split("/sites/")[1].replace(/[-/]+/g, " ").trim();
    out.push({ source: "awwwards", title, caseUrl, originalUrl: null });
    if (out.length >= 24) break;
  }
  return out;
}

/** I/O 3000: each list item links the original site and its own detail page. */
export function parseIo3000Listing(html: string): DiscoveredCase[] {
  const out: DiscoveredCase[] = [];
  for (const item of html.split(/<li class="list-index__item"/).slice(1, 41)) {
    const original = item.match(/<a href="([^"]+)"[^>]*class="list-index__target"/)?.[1];
    const title = item.match(/class="list-index__title"[^>]*>([\s\S]{0,200}?)<\/div>/)?.[1];
    const casePage = item.match(/<a href="(https:\/\/io3000\.com\/bm\/[a-z0-9-]+\/?)"/)?.[1];
    const date = item.match(/<time datetime="(\d{4}-\d{2}-\d{2})/)?.[1];
    if (!casePage || !title) continue;
    const originalUrl = original ? publicHttps(original) : null;
    out.push({ source: "io3000", title: clean(title, 80), caseUrl: casePage, originalUrl: originalUrl && !originalUrl.startsWith("https://io3000.com/") ? originalUrl : null, ...(date ? { date } : {}) });
  }
  return out;
}
/** Responsive Web Design JP: each entry names the original site and its own page (desktop and phone). */
export function parseResponsiveJpListing(html: string): DiscoveredCase[] {
  const out: DiscoveredCase[] = [];
  for (const item of html.split(/<section class="indexSection">/).slice(1, 41)) {
    const m = item.match(/<h2><a href="([^"]+)"[^>]*>([\s\S]{0,200}?)<\/a><\/h2>/);
    const casePage = item.match(/<p class="permalink"><a href="(https:\/\/responsive-jp\.com\/\d+\.html)"/)?.[1];
    if (!m || !casePage) continue;
    const originalUrl = publicHttps(m[1]);
    out.push({ source: "responsive-jp", title: clean(m[2], 80), caseUrl: casePage, originalUrl: originalUrl && !originalUrl.startsWith("https://responsive-jp.com/") ? originalUrl : null });
  }
  return out;
}

// One listing per gallery per search. MUUUUU is chosen by category; I/O 3000 and Responsive Web
// Design JP show their newest entries (their category pages were not checked).
const listings: Record<DiscoverySource, (words: string) => string> = {
  muuuuu: (words) => `https://muuuuu.org/category/${muuuuuCategory(words)}`,
  awwwards: () => "https://www.awwwards.com/websites/",
  io3000: () => "https://io3000.com/",
  "responsive-jp": () => "https://responsive-jp.com/",
};
const parsers: Record<DiscoverySource, (html: string) => DiscoveredCase[]> = { muuuuu: parseMuuuuuListing, awwwards: parseAwwwardsListing, io3000: parseIo3000Listing, "responsive-jp": parseResponsiveJpListing };

const kept = new Map<string, { at: number; value: { status: StageStatus; cases: DiscoveredCase[] } }>();
const lastAt = new Map<string, number>();
const robotsKept = new Map<string, { at: number; text: string | null }>();
export function resetDiscovery() { kept.clear(); lastAt.clear(); robotsKept.clear(); }
async function politeFetch(url: string, fetcher: typeof fetch, timeoutMs: number) {
  const host = new URL(url).host;
  const wait = (lastAt.get(host) ?? 0) + 2000 - Date.now();
  lastAt.set(host, Math.max(Date.now(), (lastAt.get(host) ?? 0) + 2000));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  return fetcher(url, { headers: { "User-Agent": userAgent, Accept: "text/html,text/plain" }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
}
async function allowedByRobots(url: string, fetcher: typeof fetch): Promise<boolean | null> {
  const origin = new URL(url).origin;
  let entry = robotsKept.get(origin);
  if (!entry || Date.now() - entry.at > 6 * 3600_000) {
    try {
      const r = await politeFetch(origin + "/robots.txt", fetcher, 10_000);
      entry = { at: Date.now(), text: r.status === 404 || r.status === 410 ? "" : r.ok ? (await r.text()).slice(0, 100_000) : null };
    } catch { entry = { at: Date.now(), text: null }; }
    robotsKept.set(origin, entry);
  }
  if (entry.text === null) return null; // unreadable: do not guess
  return robotsAllows(entry.text, new URL(url).pathname);
}

/** Finds cases on the chosen galleries; every gallery reports how it went. */
export async function discoverCases(words: string, sources: readonly DiscoverySource[], fetcher: typeof fetch = fetch): Promise<Discovery> {
  const result: Discovery = { cases: [], sources: [] };
  for (const source of sources) {
    const listing = listings[source](words);
    const key = source + " " + listing;
    let got = kept.get(key);
    if (!got || Date.now() - got.at > 6 * 3600_000) {
      let value: { status: StageStatus; cases: DiscoveredCase[] };
      const robots = await allowedByRobots(listing, fetcher);
      if (robots === null) value = { status: "unreachable", cases: [] };
      else if (!robots) value = { status: "robots", cases: [] };
      else {
        try {
          const r = await politeFetch(listing, fetcher, 15_000);
          const type = r.headers.get("content-type") ?? "";
          if (!r.ok || !type.includes("html")) value = { status: r.status === 403 || r.status === 429 ? "unreachable" : "changed", cases: [] };
          else {
            const cases = parsers[source]((await r.text()).slice(0, 3_000_000));
            value = { status: cases.length ? "ok" : "changed", cases };
          }
        } catch { value = { status: "unreachable", cases: [] }; }
      }
      got = { at: Date.now(), value };
      if (value.status === "ok") kept.set(key, got);
    }
    result.sources.push({ source, status: got.value.status, listing, found: got.value.cases.length });
    result.cases.push(...got.value.cases.slice(0, 12));
  }
  return result;
}
