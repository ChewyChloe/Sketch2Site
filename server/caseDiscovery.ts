import { robotsAllows, safeUrl } from "../src/inspiration";

// 上網找靈感, stage 1 and 2 without AI (2026-11-29): find real cases on curated design galleries and
// read each case's original website address from the gallery's own page.
// - Only the gallery's public listing pages are read, when its robots.txt allows the path; one
//   listing per gallery per search, at most one request every 2 s per host, results kept 6 hours.
// - Nothing is logged in, no CAPTCHA or bot check is passed, no paid content is read. A gallery that
//   refuses, times out or changes its pages is reported as such; the other stages still work.
// - Page text is untrusted: only addresses (public https, re-checked) and short titles are kept.
// Stages 3 (screenshots, Browser Run) and 4 (analysis) run on what this returns.

export type DiscoverySource = "muuuuu" | "awwwards";
export type DiscoveredCase = { source: DiscoverySource; title: string; caseUrl: string; originalUrl: string | null; date?: string };
export type StageStatus = "ok" | "robots" | "unreachable" | "changed" | "empty";
export type Discovery = { cases: DiscoveredCase[]; sources: { source: DiscoverySource; status: StageStatus; listing: string; found: number }[] };

const userAgent = "Sketch2Site/1.0 (design reference discovery; low frequency)";
const clean = (s: string, n: number) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?38;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const publicHttps = (raw: string, base?: string) => { try { const u = safeUrl(new URL(raw.replace(/&#0?38;|&amp;/g, "&"), base).toString()); return u ? u.toString() : null; } catch { return null; } };

// MUUUUU industry categories (from its own category list), chosen from the owner's words.
const muuuuuIndustries: [RegExp, string][] = [
  [/咖啡|餐|食|甜點|麵包|烘焙|茶|酒|料理|cafe|coffee|restaurant|food|bakery/i, "restaurant"],
  [/社團|學校|大學|課程|教育|補習|club|school|course|education/i, "school"],
  [/作品|攝影|設計|藝術|插畫|展|portfolio|photo|design|art|illustration/i, "art"],
  [/美容|美髮|美甲|沙龍|beauty|salon/i, "beauty"],
  [/旅|民宿|飯店|住宿|hotel|travel|trip/i, "trip"],
  [/音樂|樂團|music|band/i, "music"],
  [/健身|運動|瑜伽|sport|fitness|yoga/i, "sports"],
  [/醫|診所|牙|clinic|hospital|health/i, "healthcare"],
  [/服飾|時尚|衣|fashion|apparel/i, "fashion"],
  [/建築|室內|裝潢|architect|interior|building/i, "building"],
  [/科技|軟體|app|saas|tech|software/i, "technology"],
  [/婚|wedding/i, "wedding"],
  [/兒童|親子|kids|child/i, "kids"],
];
export function muuuuuCategory(words: string) {
  return muuuuuIndustries.find(([re]) => re.test(words))?.[1] ?? "company";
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

const listings: Record<DiscoverySource, (words: string) => string> = {
  muuuuu: (words) => `https://muuuuu.org/category/industry/${muuuuuCategory(words)}`,
  awwwards: () => "https://www.awwwards.com/websites/",
};
const parsers: Record<DiscoverySource, (html: string) => DiscoveredCase[]> = { muuuuu: parseMuuuuuListing, awwwards: parseAwwwardsListing };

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
