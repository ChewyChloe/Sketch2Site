import { z } from "zod";

// Licensed picture search through Openverse (api.openverse.org), anonymous: no API key.
// Only CC0 and Public Domain Mark pictures are offered, so the site needs no attribution and
// may crop, recolour and export them; the creator, source page and licence are still kept.
// Search results and picture bytes are untrusted data: every field is checked, the picture is
// downloaded only from known image hosts over HTTPS (redirects re-checked), by id looked up again
// on Openverse (never a URL from the browser), with size, type and time limits.

export const OPENVERSE = "https://api.openverse.org/v1";
/** Hosts Openverse serves CC0 / public-domain pictures from that are allowed to be downloaded. */
export const imageHosts = new Set(["live.staticflickr.com", "upload.wikimedia.org", "cdn.stocksnap.io", "images.rawpixel.com"]);
const licences = new Set(["cc0", "pdm"]);
const userAgent = "Sketch2Site/1.0 (licensed picture search)";

export const PictureQuerySchema = z.object({
  // English search words written with the picture brief (smartFill ModelBrief.query).
  query: z.string().trim().min(2).max(80).regex(/^[\p{L}\p{N} ,'-]+$/u),
  ratio: z.enum(["21:9", "16:9", "3:2", "4:3", "1:1", "4:5", "3:4", "9:16"]),
  style: z.enum(["photo", "illustration", "graphic"]),
  // Colour / mood words (English) that raise pictures tagged with them.
  look: z.array(z.string().trim().min(2).max(20).regex(/^[\p{L} -]+$/u)).max(6).default([]),
  // How many already shown (for 重新推薦); results are a stable order.
  skip: z.number().int().min(0).max(18).default(0),
}).strict();
export type PictureQuery = z.infer<typeof PictureQuerySchema>;

export type Picture = {
  id: string; title: string; width: number; height: number;
  creator: string | null; creatorUrl: string | null; license: "cc0" | "pdm"; licenseVersion: string | null; licenseUrl: string | null;
  landingUrl: string; provider: string; score: number;
};
export class PictureError extends Error {
  constructor(public code: "THROTTLED" | "UNAVAILABLE" | "NOT_FOUND" | "INVALID") { super(code); }
}

const Result = z.object({
  id: z.string().uuid(),
  title: z.string().nullable().optional(),
  url: z.string().url(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  creator: z.string().nullable().optional(),
  creator_url: z.string().nullable().optional(),
  license: z.string(),
  license_version: z.string().nullable().optional(),
  license_url: z.string().nullable().optional(),
  foreign_landing_url: z.string().url().nullable().optional(),
  provider: z.string().nullable().optional(),
  filetype: z.string().nullable().optional(),
  mature: z.boolean().nullable().optional(),
  tags: z.array(z.object({ name: z.string() }).passthrough()).nullable().optional(),
}).passthrough();
type Result = z.infer<typeof Result>;

const ratioOf = (r: PictureQuery["ratio"]) => { const [a, b] = r.split(":").map(Number); return a / b; };
const clean = (s: string | null | undefined, n: number) => (s ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const safeHttps = (u: string | null | undefined) => { try { const x = new URL(u ?? ""); return x.protocol === "https:" ? x.href : null; } catch { return null; } };
const hostOf = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" ? x.hostname : ""; } catch { return ""; } };
// Sources whose pictures are usually made as photographs for reuse rank a little higher.
const sourceWeight: Record<string, number> = { stocksnap: 1.5, rawpixel: 1, wikimedia: 0.5, flickr: 0 };

/** Why a result cannot be used, or "" when it can. */
// Words that say how a picture was made or looks, not what it shows.
const notSubject = new Set(["photo", "photography", "photograph", "image", "picture", "natural", "light", "warm", "cool", "soft", "bright", "dark", "minimal", "calm", "moody", "sunlight", "window", "morning", "evening", "style", "still", "life", "the", "and", "with", "of", "on", "in", "a"]);
/**
 * Does the picture show what was searched for? Its title must name one of the subject words; tags
 * alone are not enough (2026-12-01: 「camera contact」 found a macro photo of a wasp, and an archival
 * group photo of real people, whose tags only named the camera and the print type). A frame with no
 * fitting picture keeps its sample and is reported, never filled with something unrelated.
 */
export function relevant(r: Pick<Result, "title" | "tags">, query: string): boolean {
  const words = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !notSubject.has(w)))];
  if (!words.length) return true;
  const title = (r.title ?? "").toLowerCase();
  const named = (text: string) => words.some((w) => new RegExp(`\\b${w}`).test(text));
  if (!named(title)) return false;
  // Tags say what is in the picture (many are machine labels). When a picture has a real set of
  // them and none names the subject either, the title is about something else (a place, a series).
  const tags = (r.tags ?? []).map((t) => t.name.toLowerCase());
  return tags.length < 4 || named(tags.join(" "));
}
export function rejectReason(r: Result, q: Pick<PictureQuery, "ratio"> & { query?: string }): string {
  if (!licences.has(r.license)) return "licence";
  if (r.mature) return "mature";
  if (!imageHosts.has(hostOf(r.url))) return "host";
  if (r.filetype && !["jpg", "jpeg", "png"].includes(r.filetype.toLowerCase())) return "type";
  const w = r.width ?? 0, h = r.height ?? 0;
  // Low resolution looks poor in a website frame.
  if (w < 1000 || h < 650) return "small";
  // Far from the frame's shape means cropping away most of the picture.
  const gap = Math.abs(Math.log((w / h) / ratioOf(q.ratio)));
  if (gap > 0.55) return "shape";
  if (q.query && !relevant(r, q.query)) return "off-topic";
  return "";
}

/** Higher is better: shape fit, resolution, source, and tags matching the wanted look. */
export function scoreOf(r: Result, q: Pick<PictureQuery, "ratio" | "look">) {
  const w = r.width ?? 0, h = r.height ?? 0;
  const shape = 1 - Math.min(1, Math.abs(Math.log((w / h) / ratioOf(q.ratio))) / 0.55);
  const size = Math.min(1, (w * h) / (2400 * 1600));
  const tags = new Set((r.tags ?? []).map((t) => t.name.toLowerCase()));
  const look = q.look.filter((l) => tags.has(l.toLowerCase()) || (r.title ?? "").toLowerCase().includes(l.toLowerCase())).length;
  return Math.round((shape * 3 + size * 2 + (sourceWeight[r.provider ?? ""] ?? 0) + look) * 100) / 100;
}

const toPicture = (r: Result, score: number): Picture => ({
  id: r.id, title: clean(r.title, 120) || "Untitled", width: r.width ?? 0, height: r.height ?? 0,
  creator: clean(r.creator, 80) || null, creatorUrl: safeHttps(r.creator_url), license: r.license as "cc0" | "pdm",
  licenseVersion: clean(r.license_version, 10) || null, licenseUrl: safeHttps(r.license_url),
  landingUrl: safeHttps(r.foreign_landing_url) ?? `https://openverse.org/image/${r.id}`, provider: clean(r.provider, 30), score,
});

// ---- Registered access (2026-11-29): OAuth2 client credentials, as documented by Openverse ----
// OPENVERSE_CLIENT_ID / OPENVERSE_CLIENT_SECRET stay on the server. A token lasts about 10 hours;
// it is kept in this process until a minute before it ends. When the credentials are missing or
// refused, requests go out anonymously (with the anonymous limits) instead of failing.
export type OpenverseAuth = { clientId?: string; clientSecret?: string };
let token: { value: string; until: number; for: string } | null = null;
let tokenRefusedUntil = 0;
async function bearer(auth: OpenverseAuth | undefined, fetcher: typeof fetch, signal?: AbortSignal): Promise<string | null> {
  if (!auth?.clientId || !auth.clientSecret) return null;
  if (token && token.for === auth.clientId && Date.now() < token.until) return token.value;
  if (Date.now() < tokenRefusedUntil) return null;
  try {
    const res = await fetcher(OPENVERSE + "/auth_tokens/token/", {
      method: "POST", redirect: "error", signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": userAgent },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: auth.clientId, client_secret: auth.clientSecret }).toString(),
    });
    const body = z.object({ access_token: z.string().min(10).max(400), expires_in: z.number().int().positive().max(86400 * 7) }).passthrough().safeParse(await res.json().catch(() => null));
    if (!res.ok || !body.success) { tokenRefusedUntil = Date.now() + 10 * 60_000; return null; }
    token = { value: body.data.access_token, until: Date.now() + (body.data.expires_in - 60) * 1000, for: auth.clientId };
    return token.value;
  } catch { tokenRefusedUntil = Date.now() + 60_000; return null; }
}
/** Which access the last request used, for the status line (never the token). */
export let openverseAccess: "registered" | "anonymous" = "anonymous";

// Pacing: at most one request to Openverse every 700 ms from this process, so a burst of frames
// never hits the per-minute limit; the rate-limit headers can stop requests for a while.
let lastRequestAt = 0;
const pace = async () => { const wait = lastRequestAt + 700 - Date.now(); lastRequestAt = Math.max(Date.now(), lastRequestAt + 700); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); };
/** Reads Openverse's x-ratelimit-available-* headers: none left in a window means wait that window out. */
export function limitWaitMs(headers: Headers): number {
  let wait = 0;
  headers.forEach((value, name) => {
    const m = name.toLowerCase().match(/^x-ratelimit-available-(.+)$/);
    if (!m || Number(value) > 0 || !Number.isFinite(Number(value))) return;
    wait = Math.max(wait, /sustained|day/.test(m[1]) ? 60 * 60_000 : 60_000);
  });
  return wait;
}

let currentAuth: OpenverseAuth | undefined;
/** The server's Openverse credentials (from its environment). */
export function useOpenverseAuth(auth: OpenverseAuth | undefined) { currentAuth = auth; }

async function openverseJson(path: string, fetcher: typeof fetch, signal?: AbortSignal) {
  await pace();
  const key = await bearer(currentAuth, fetcher, signal);
  openverseAccess = key ? "registered" : "anonymous";
  let res = await fetcher(OPENVERSE + path, { headers: { Accept: "application/json", "User-Agent": userAgent, ...(key ? { Authorization: `Bearer ${key}` } : {}) }, redirect: "error", signal });
  // A token the service no longer accepts: forget it and ask once without it.
  if (key && res.status === 401) { token = null; tokenRefusedUntil = Date.now() + 10 * 60_000; openverseAccess = "anonymous"; res = await fetcher(OPENVERSE + path, { headers: { Accept: "application/json", "User-Agent": userAgent }, redirect: "error", signal }); }
  const wait = limitWaitMs(res.headers);
  if (wait) throttledUntil = Math.max(throttledUntil, Date.now() + wait);
  if (res.status === 429) { throttledUntil = Math.max(throttledUntil, Date.now() + retryAfterMs(res.headers.get("retry-after"))); throw new PictureError("THROTTLED"); }
  if (res.status === 404) throw new PictureError("NOT_FOUND");
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) throw new PictureError("UNAVAILABLE");
  const text = await res.text();
  if (text.length > 400000) throw new PictureError("UNAVAILABLE");
  return JSON.parse(text) as unknown;
}

// Anonymous Openverse use is rate limited. Two free measures keep a site's searches within it:
// - results are kept for a while, so 重新推薦 (skip) and repeated briefs reuse one search;
// - after a 429 nothing is sent until the wait it asked for has passed (asking again while
//   throttled only extends the limit). Both live in this process (a Worker isolate or the
//   local server), never in shared storage.
const cacheMs = 6 * 60 * 60 * 1000, cacheMax = 200;
const searches = new Map<string, { at: number; ranked: Picture[]; rejected: Record<string, number> }>();
let throttledUntil = 0;
/** Seconds to wait from a Retry-After header (seconds or a date); 60 s when missing. */
export function retryAfterMs(header: string | null, now = Date.now()) {
  const n = Number(header);
  if (header && Number.isFinite(n) && n >= 0) return Math.min(3600, n) * 1000;
  const at = header ? Date.parse(header) : NaN;
  return Number.isFinite(at) ? Math.min(3600_000, Math.max(0, at - now)) : 60_000;
}
/** For tests: forget kept searches and any wait. */
export function resetPictureSearch() { searches.clear(); throttledUntil = 0; token = null; tokenRefusedUntil = 0; lastRequestAt = 0; }

/** Up to three pictures that fit the brief, best first; [] when nothing is good enough. */
export async function searchPictures(input: PictureQuery, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<{ pictures: Picture[]; rejected: Record<string, number> }> {
  const q = PictureQuerySchema.parse(input);
  const key = JSON.stringify([q.query.toLowerCase(), q.ratio, q.style, [...q.look].map((l) => l.toLowerCase()).sort()]);
  const kept = searches.get(key);
  if (kept && Date.now() - kept.at < cacheMs) return { pictures: kept.ranked.slice(q.skip, q.skip + 3), rejected: kept.rejected };
  if (Date.now() < throttledUntil) throw new PictureError("THROTTLED");
  const all = await rankedSearch(q, fetcher, signal);
  if (searches.size >= cacheMax) searches.delete(searches.keys().next().value!);
  searches.set(key, { at: Date.now(), ...all });
  return { pictures: all.ranked.slice(q.skip, q.skip + 3), rejected: all.rejected };
}

async function rankedSearch(q: PictureQuery, fetcher: typeof fetch, signal?: AbortSignal): Promise<{ ranked: Picture[]; rejected: Record<string, number> }> {
  const params = new URLSearchParams({ q: q.query, license: "cc0,pdm", mature: "false", page_size: "20", category: q.style === "photo" ? "photograph" : "illustration,digitized_artwork" });
  const body = z.object({ results: z.array(z.unknown()).max(60) }).passthrough().safeParse(await openverseJson("/images/?" + params, fetcher, signal));
  if (!body.success) throw new PictureError("UNAVAILABLE");
  const rejected: Record<string, number> = {};
  const ok: Picture[] = [];
  for (const raw of body.data.results) {
    const r = Result.safeParse(raw);
    if (!r.success) { rejected.format = (rejected.format ?? 0) + 1; continue; }
    const why = rejectReason(r.data, q);
    if (why) { rejected[why] = (rejected[why] ?? 0) + 1; continue; }
    ok.push(toPicture(r.data, scoreOf(r.data, q)));
  }
  ok.sort((a, b) => b.score - a.score);
  return { ranked: ok, rejected };
}

/** A download address no larger than needed: Wikimedia serves a 1600 px version of big files. */
export function downloadUrl(url: string, width: number) {
  const m = url.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)$/);
  if (m && width > 1600 && /\.(jpe?g|png)$/i.test(m[3])) return `https://upload.wikimedia.org/wikipedia/commons/thumb/${m[1]}/${m[2]}/${m[3]}/1600px-${m[3]}`;
  return url;
}

export const maxPictureBytes = 6 * 1024 * 1024;
/**
 * The picture's bytes and credit, by Openverse id. The id is looked up again so the licence and
 * address come from Openverse, never from the browser; redirects stay on the known image hosts.
 */
export async function fetchPicture(id: string, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<{ bytes: Uint8Array; type: string; picture: Picture }> {
  if (!z.string().uuid().safeParse(id).success) throw new PictureError("INVALID");
  const r = Result.safeParse(await openverseJson(`/images/${id}/`, fetcher, signal));
  if (!r.success || !licences.has(r.data.license) || r.data.mature || !imageHosts.has(hostOf(r.data.url))) throw new PictureError("NOT_FOUND");
  let url = downloadUrl(r.data.url, r.data.width ?? 0);
  let res: Response | undefined;
  for (let hop = 0; hop < 4; hop++) {
    if (!imageHosts.has(hostOf(url))) throw new PictureError("NOT_FOUND");
    res = await fetcher(url, { headers: { Accept: "image/jpeg,image/png", "User-Agent": userAgent }, redirect: "manual", signal });
    if (res.status >= 300 && res.status < 400) { url = new URL(res.headers.get("location") ?? "", url).href; res = undefined; continue; }
    break;
  }
  if (!res || !res.ok || !res.body) throw new PictureError("UNAVAILABLE");
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!["image/jpeg", "image/png"].includes(type)) throw new PictureError("UNAVAILABLE");
  if (Number(res.headers.get("content-length") ?? 0) > maxPictureBytes) throw new PictureError("UNAVAILABLE");
  const reader = res.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxPictureBytes) { await reader.cancel(); throw new PictureError("UNAVAILABLE"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  return { bytes, type, picture: toPicture(r.data, scoreOf(r.data, { ratio: "3:2", look: [] })) };
}
