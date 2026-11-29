import { aiPost } from "./aiRequest";
import { importImage } from "./assets";
import { GenerationError } from "./generation";
import { post, token, type FoundPicture } from "./pictureSearch";
import type { AssetCredit } from "./smartFill";

// The browser side of the picture sources (server/imageRoutes.ts). Every request goes through the
// owner's session and CSRF token; keys never reach the browser except Logo.dev's publishable key,
// which is part of the logo address by design.

export type Providers = {
  openverse: { access: "registered" | "anonymous" };
  unsplash: boolean;
  logos: { show: boolean; search: boolean };
  images: { model: string; estimates: Record<string, number> } | null;
};
export type UnsplashPhoto = { id: string; width: number; height: number; alt: string; color: string | null; thumbUrl: string; imageUrl: string; photographer: string; photographerUrl: string; photoUrl: string };
export type Brand = { name: string; domain: string; imageUrl: string };

export const providers = async (signal?: AbortSignal) => post<Providers>("/api/generation/assets/providers", {}, await token(signal), signal);
export const searchUnsplash = async (query: string, orientation: "landscape" | "portrait" | "squarish" | null, page = 1, signal?: AbortSignal) =>
  (await post<{ photos: UnsplashPhoto[] }>("/api/generation/assets/unsplash/search", { query, orientation, page }, await token(signal), signal)).photos;
/** The owner chose this photo: the server reports the download and returns the hotlink and credit. */
export async function useUnsplash(id: string, signal?: AbortSignal): Promise<{ ref: string; credit: AssetCredit }> {
  const { photo: p } = await post<{ photo: UnsplashPhoto }>("/api/generation/assets/unsplash/use", { id }, await token(signal), signal);
  return { ref: "unsplash:" + p.id, credit: { source: "unsplash", id: p.id, title: (p.alt || "Unsplash photo").slice(0, 120), creator: p.photographer.slice(0, 80), creatorUrl: p.photographerUrl, landingUrl: p.photoUrl, imageUrl: p.imageUrl, license: "unsplash" } };
}
export const searchBrands = async (query: string, signal?: AbortSignal) => (await post<{ brands: Brand[] }>("/api/generation/assets/logo/search", { query }, await token(signal), signal)).brands;
export const logoFor = async (domain: string, signal?: AbortSignal) => post<{ domain: string; imageUrl: string }>("/api/generation/assets/logo/use", { domain }, await token(signal), signal);
export const logoCredit = (b: { name?: string; domain: string; imageUrl: string }): { ref: string; credit: AssetCredit } =>
  ({ ref: "logo:" + b.domain, credit: { source: "logodev", domain: b.domain, title: (b.name || b.domain).slice(0, 60), imageUrl: b.imageUrl, license: "trademark" } });
/** Loads a logo address in the browser; false when Logo.dev has no real logo (404 instead of a monogram). */
export const logoExists = (url: string) => new Promise<boolean>((resolve) => { const i = new Image(); i.referrerPolicy = "no-referrer"; i.onload = () => resolve(i.naturalWidth > 1); i.onerror = () => resolve(false); i.src = url; });

/** Openverse's small preview for a result (shown in the picker only, never on the site). */
export const openverseThumb = (p: FoundPicture) => `https://api.openverse.org/v1/images/${p.id}/thumb/`;

/** The size that fits a frame best among the three OpenAI offers. */
export function imageSizeFor(width: number, height: number): "1024x1024" | "1536x1024" | "1024x1536" {
  const r = width / Math.max(1, height);
  return r > 1.2 ? "1536x1024" : r < 0.83 ? "1024x1536" : "1024x1024";
}
/** One generated picture, after the owner confirmed the estimate; stored like an upload. */
export async function generatePicture(input: { prompt: string; size: ReturnType<typeof imageSizeFor>; quality: "low" | "medium"; background: "opaque" | "transparent"; confirmedUsd: number }, signal?: AbortSignal): Promise<{ ref: string; credit: AssetCredit; costUsd: number }> {
  const requestId = crypto.randomUUID();
  const got = await aiPost<{ image: string; type: string; model: string; usage?: { estimatedCostUsd?: number } }>("/api/generation/assets/image", { requestId, ...input }, signal);
  if (!["image/jpeg", "image/png"].includes(got.type) || typeof got.image !== "string") throw new GenerationError("INVALID_OUTPUT");
  const bytes = Uint8Array.from(atob(got.image), (c) => c.charCodeAt(0));
  const asset = await importImage(new File([bytes], "generated." + (got.type === "image/png" ? "png" : "jpg"), { type: got.type }));
  return { ref: asset.ref, credit: { source: "openai", title: input.prompt.slice(0, 120), model: String(got.model).slice(0, 40), createdAt: new Date().toISOString(), license: "generated" }, costUsd: got.usage?.estimatedCostUsd ?? input.confirmedUsd };
}

/** Ranks photos for a frame: closest shape first, then enough pixels for its drawn size. */
export function rankForFrame<T extends { width: number; height: number }>(list: readonly T[], frame: { w: number; h: number }): T[] {
  const want = frame.w / Math.max(1, frame.h);
  const score = (p: T) => -Math.abs(Math.log((p.width / p.height) / want)) * 3 + Math.min(1, p.width / (frame.w * 2));
  return [...list].sort((a, b) => score(b) - score(a));
}
