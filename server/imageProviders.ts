import { z } from "zod";
import { logoImageUrl } from "../src/assetRef";

// Picture sources besides Openverse (2026-11-29). Each follows its own terms (docs/RESEARCH_ASSETS_
// INSPIRATION_20261129.md). Unsplash was removed from the product (2026-11-30); projects that
// already show an Unsplash photo keep rendering it with its credit (assetRef.ts, PageRuntime).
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
 * Worst-case cost of one picture in US$ (the reserve), from OpenAI's image guide (read 2026-11-30):
 * gpt-image-2 output tokens are 272 (low) / 1056 (medium) for 1024×1024 and up to 408 / 1584 for
 * the other two sizes, at US$30 per million; the prompt (≤ 600 characters, about 300 tokens) is
 * reserved at the image-input rate (US$8). Rounded up. The owner sees this number before confirming.
 */
export function imageReserveUsd(r: Pick<ImageRequest, "size" | "quality">) {
  const big = r.size !== "1024x1024";
  return r.quality === "low" ? (big ? 0.015 : 0.011) : (big ? 0.05 : 0.035);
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
