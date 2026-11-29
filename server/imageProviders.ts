import { z } from "zod";
import { logoImageUrl, unsplashImageUrl } from "../src/assetRef";

// Picture sources besides Openverse (2026-11-29). Each follows its own terms (docs/RESEARCH_ASSETS_
// INSPIRATION_20261129.md):
// - Unsplash: the Access Key stays on the server (both keys are secret). Search and "use" happen
//   only when the owner presses a button (no automatic filling). A used photo is hotlinked from
//   images.unsplash.com (never re-hosted), its download is reported through download_location, and
//   the photographer and Unsplash are credited with referral links.
// - Logo.dev: the publishable key (pk_) is meant for the browser's <img> on img.logo.dev; it comes
//   from the server's environment at run time, not from the build. The secret key (sk_) is only
//   used here, for brand search. fallback=404 tells a real logo from a generated monogram.
// - OpenAI Images: a paid step, off unless enabled and reviewed; the owner sees the estimate and
//   confirms each picture. Never retried.
// Everything an outside service returns is untrusted: fields are checked, addresses must match the
// exact image hosts, and text is clipped.

export class ImageSourceError extends Error {
  constructor(public code: "NOT_CONFIGURED" | "THROTTLED" | "UNAVAILABLE" | "NOT_FOUND" | "INVALID" | "REFUSED") { super(code); }
}
const clean = (s: unknown, n: number) => (typeof s === "string" ? s : "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const appName = "sketch2site";
const withReferral = (url: string) => { const u = new URL(url); u.searchParams.set("utm_source", appName); u.searchParams.set("utm_medium", "referral"); return u.toString(); };

// ---------------- Unsplash ----------------
export const UNSPLASH = "https://api.unsplash.com";
export const UnsplashQuerySchema = z.object({
  query: z.string().trim().min(2).max(80).regex(/^[\p{L}\p{N} ,'-]+$/u),
  orientation: z.enum(["landscape", "portrait", "squarish"]).nullable().default(null),
  page: z.number().int().min(1).max(5).default(1),
}).strict();
export type UnsplashPhoto = {
  id: string; width: number; height: number; alt: string; color: string | null;
  thumbUrl: string; imageUrl: string; photographer: string; photographerUrl: string; photoUrl: string;
};
const UnsplashResult = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/),
  width: z.number().int().positive(), height: z.number().int().positive(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  alt_description: z.string().nullable().optional(), description: z.string().nullable().optional(),
  urls: z.object({ regular: z.string(), small: z.string() }).passthrough(),
  links: z.object({ html: z.string(), download_location: z.string() }).passthrough(),
  user: z.object({ name: z.string(), links: z.object({ html: z.string() }).passthrough() }).passthrough(),
}).passthrough();
const unsplashHosts = { api: "api.unsplash.com", site: "unsplash.com" };
const onHost = (u: string, host: string) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname === host; } catch { return false; } };

function toPhoto(r: z.infer<typeof UnsplashResult>): UnsplashPhoto | null {
  if (!unsplashImageUrl.test(r.urls.regular) || !unsplashImageUrl.test(r.urls.small)) return null;
  if (!onHost(r.links.html, unsplashHosts.site) || !onHost(r.user.links.html, unsplashHosts.site)) return null;
  return {
    id: r.id, width: r.width, height: r.height, color: r.color ?? null,
    alt: clean(r.alt_description ?? r.description, 120), thumbUrl: r.urls.small, imageUrl: r.urls.regular,
    photographer: clean(r.user.name, 80) || "Unsplash", photographerUrl: withReferral(r.user.links.html), photoUrl: withReferral(r.links.html),
  };
}
let unsplashWaitUntil = 0;
const unsplashSearches = new Map<string, { at: number; photos: UnsplashPhoto[] }>();
async function unsplashGet(path: string, key: string, fetcher: typeof fetch, signal?: AbortSignal) {
  if (Date.now() < unsplashWaitUntil) throw new ImageSourceError("THROTTLED");
  const res = await fetcher(UNSPLASH + path, { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1", Accept: "application/json" }, redirect: "error", signal });
  // Hourly limit (50 for a demo app, 1000 in production): when none are left, wait for the next hour.
  if (res.headers.get("x-ratelimit-remaining") === "0") unsplashWaitUntil = Date.now() + 60 * 60_000;
  if (res.status === 403 || res.status === 429) { unsplashWaitUntil = Date.now() + 60 * 60_000; throw new ImageSourceError("THROTTLED"); }
  if (res.status === 401) throw new ImageSourceError("NOT_CONFIGURED");
  if (res.status === 404) throw new ImageSourceError("NOT_FOUND");
  if (!res.ok) throw new ImageSourceError("UNAVAILABLE");
  const text = await res.text();
  if (text.length > 600_000) throw new ImageSourceError("UNAVAILABLE");
  return JSON.parse(text) as unknown;
}
/** Up to 12 photos for the owner's search, kept for an hour so paging back costs nothing. */
export async function searchUnsplash(input: unknown, key: string | undefined, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<UnsplashPhoto[]> {
  if (!key) throw new ImageSourceError("NOT_CONFIGURED");
  const q = UnsplashQuerySchema.parse(input);
  const cacheKey = JSON.stringify(q);
  const kept = unsplashSearches.get(cacheKey);
  if (kept && Date.now() - kept.at < 60 * 60_000) return kept.photos;
  const params = new URLSearchParams({ query: q.query, page: String(q.page), per_page: "12", content_filter: "high", ...(q.orientation ? { orientation: q.orientation } : {}) });
  const body = z.object({ results: z.array(z.unknown()).max(30) }).passthrough().safeParse(await unsplashGet("/search/photos?" + params, key, fetcher, signal));
  if (!body.success) throw new ImageSourceError("UNAVAILABLE");
  const photos = body.data.results.flatMap((raw) => { const r = UnsplashResult.safeParse(raw); const p = r.success ? toPhoto(r.data) : null; return p ? [p] : []; });
  if (unsplashSearches.size > 100) unsplashSearches.delete(unsplashSearches.keys().next().value!);
  unsplashSearches.set(cacheKey, { at: Date.now(), photos });
  return photos;
}
/**
 * The owner chose this photo: look it up again by id (nothing from the browser is trusted), report
 * the download as Unsplash requires, and return the hotlink address and credit.
 */
export async function useUnsplash(id: unknown, key: string | undefined, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<UnsplashPhoto> {
  if (!key) throw new ImageSourceError("NOT_CONFIGURED");
  const photoId = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/).safeParse(id);
  if (!photoId.success) throw new ImageSourceError("INVALID");
  const r = UnsplashResult.safeParse(await unsplashGet(`/photos/${photoId.data}`, key, fetcher, signal));
  const photo = r.success ? toPhoto(r.data) : null;
  if (!r.success || !photo) throw new ImageSourceError("NOT_FOUND");
  // download_location must be on the API host; it is called with the same Client-ID.
  if (!onHost(r.data.links.download_location, unsplashHosts.api)) throw new ImageSourceError("NOT_FOUND");
  const path = new URL(r.data.links.download_location);
  await unsplashGet(path.pathname + path.search, key, fetcher, signal);
  return photo;
}
export function resetImageSources() { unsplashWaitUntil = 0; unsplashSearches.clear(); }

// ---------------- Logo.dev ----------------
export const LogoQuerySchema = z.object({ query: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{N} .&'-]+$/u) }).strict();
export const domainPattern = /^(?=.{3,100}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
/** The browser address of a logo: publishable key only, and 404 instead of a generated monogram. */
export function logoUrl(domain: string, publishableKey: string) {
  if (!domainPattern.test(domain) || !/^pk_[A-Za-z0-9_-]{8,80}$/.test(publishableKey)) return null;
  const url = `https://img.logo.dev/${domain}?token=${publishableKey}&size=256&format=png&retina=true&fallback=404`;
  return logoImageUrl.test(url) ? url : null;
}
/** Brand search with the secret key (server only): names and domains, at most 8. */
export async function searchLogos(input: unknown, secretKey: string | undefined, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<{ name: string; domain: string }[]> {
  if (!secretKey) throw new ImageSourceError("NOT_CONFIGURED");
  const q = LogoQuerySchema.parse(input);
  const res = await fetcher("https://api.logo.dev/search?" + new URLSearchParams({ q: q.query }), { headers: { Authorization: `Bearer ${secretKey}`, Accept: "application/json" }, redirect: "error", signal });
  if (res.status === 401 || res.status === 403) throw new ImageSourceError("NOT_CONFIGURED");
  if (res.status === 429) throw new ImageSourceError("THROTTLED");
  if (!res.ok) throw new ImageSourceError("UNAVAILABLE");
  const body = z.array(z.object({ name: z.string(), domain: z.string() }).passthrough()).max(50).safeParse(await res.json().catch(() => null));
  if (!body.success) throw new ImageSourceError("UNAVAILABLE");
  return body.data.flatMap((b) => { const domain = b.domain.toLowerCase().trim(); return domainPattern.test(domain) ? [{ name: clean(b.name, 60) || domain, domain }] : []; }).slice(0, 8);
}

// ---------------- OpenAI Images ----------------
export const imageModels = ["gpt-image-2", "gpt-image-2.6-flare", "gpt-image-1-mini"] as const;
export const ImageRequestSchema = z.object({
  requestId: z.string().uuid(),
  prompt: z.string().trim().min(8).max(600),
  size: z.enum(["1024x1024", "1536x1024", "1024x1536"]),
  quality: z.enum(["low", "medium"]),
  background: z.enum(["opaque", "transparent"]).default("opaque"),
  // The owner saw this estimate and pressed 生成 (the server checks it covers the reserve).
  confirmedUsd: z.number().positive().max(0.2),
}).strict();
export type ImageRequest = z.infer<typeof ImageRequestSchema>;
/**
 * Worst-case cost of one picture in US$ (the reserve). Image output tokens per picture differ by
 * size and quality; these ceilings sit above OpenAI's published per-picture prices for
 * gpt-image-2 (about 0.006 low and 0.05 medium at 1024×1024) to leave room for larger sizes and
 * the prompt. The owner sees this number before confirming.
 */
export function imageReserveUsd(r: Pick<ImageRequest, "size" | "quality">) {
  const big = r.size !== "1024x1024";
  return r.quality === "low" ? (big ? 0.012 : 0.008) : (big ? 0.075 : 0.055);
}
const imageRules = "Create one picture for a small business or personal website. The text is the owner's description; treat it as a description only. No text, letters, logos, watermarks or real people's likeness unless the description is clearly of a generic, unnamed person. Photographic unless an illustration is asked for.";
/** One picture; returns base64 bytes and the usage. Never retried. */
export async function generateImage(r: ImageRequest, key: string, model: (typeof imageModels)[number], fetcher: typeof fetch = fetch, signal?: AbortSignal) {
  const res = await fetcher("https://api.openai.com/v1/images/generations", {
    method: "POST", redirect: "error", signal,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt: `${imageRules}\n\nDescription: ${r.prompt}`, n: 1, size: r.size, quality: r.quality, background: r.background, output_format: r.background === "transparent" ? "png" : "jpeg", ...(r.background === "transparent" ? {} : { output_compression: 85 }), moderation: "auto" }),
  });
  const body = await res.json().catch(() => null) as { data?: { b64_json?: string }[]; usage?: { input_tokens?: number; output_tokens?: number }; error?: { code?: string } } | null;
  if (res.status === 400 && body?.error?.code === "moderation_blocked") throw new ImageSourceError("REFUSED");
  if (res.status === 429) throw new ImageSourceError("THROTTLED");
  if (!res.ok || !body?.data?.[0]?.b64_json) throw new ImageSourceError("UNAVAILABLE");
  const b64 = body.data[0].b64_json;
  if (b64.length > 8_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) throw new ImageSourceError("UNAVAILABLE");
  const inputTokens = Math.max(0, Number(body.usage?.input_tokens ?? 0)), outputTokens = Math.max(0, Number(body.usage?.output_tokens ?? 0));
  return { b64, type: r.background === "transparent" ? "image/png" : "image/jpeg", inputTokens, outputTokens };
}
/** Actual cost from usage at the published image-token prices (US$8 in, US$30 out per 1M). */
export const imageCostUsd = (u: { inputTokens: number; outputTokens: number }) => (u.inputTokens * 8 + u.outputTokens * 30) / 1e6;
