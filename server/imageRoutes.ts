import { z } from "zod";
import { ImageSourceError, imageModels, imageReserveUsd, logoUrl, searchLogos, searchUnsplash, useUnsplash } from "./imageProviders";
import { openverseAccess } from "./openverse";

// The free picture-source routes, shared by the local server (api.ts) and the Worker
// (sitesWorker.ts). Both call this only after the owner, origin and CSRF checks.

export type ImageSourceConfig = {
  unsplashKey?: string;
  logoPublishableKey?: string;
  logoSecretKey?: string;
  /** OpenAI Images: on only when enabled and its pricing reviewed (the key is the AI key). */
  images?: { model: (typeof imageModels)[number] };
};
/** Reads the configuration from an environment (Node process.env or Worker env). Values are never returned. */
export function imageSourceConfig(env: Record<string, unknown>): ImageSourceConfig {
  const str = (k: string) => (typeof env[k] === "string" && (env[k] as string).trim() ? (env[k] as string).trim() : undefined);
  const model = str("SKETCH_IMAGE_MODEL") ?? "gpt-image-2";
  const images = env.SKETCH_AI_IMAGES_ENABLED === "true" && env.SKETCH_IMAGE_PRICING_REVIEWED === "true" && (imageModels as readonly string[]).includes(model) ? { model: model as (typeof imageModels)[number] } : undefined;
  const pk = str("LOGO_DEV_PUBLISHABLE_KEY");
  return { unsplashKey: str("UNSPLASH_ACCESS_KEY"), logoPublishableKey: pk && /^pk_[A-Za-z0-9_-]{8,80}$/.test(pk) ? pk : undefined, logoSecretKey: str("LOGO_DEV_SECRET_KEY"), images };
}
export const imageRoutePaths = ["/api/generation/assets/providers", "/api/generation/assets/unsplash/search", "/api/generation/assets/unsplash/use", "/api/generation/assets/logo/search", "/api/generation/assets/logo/use"] as const;

const codeOf = (e: unknown) => {
  const c = e instanceof ImageSourceError ? e.code : e instanceof z.ZodError ? "INVALID" : "UNAVAILABLE";
  return c === "THROTTLED" ? { status: 429, code: "LIMIT" } : c === "INVALID" ? { status: 400, code: "INVALID_INPUT" } : c === "NOT_CONFIGURED" ? { status: 503, code: "NOT_CONFIGURED" } : c === "NOT_FOUND" ? { status: 404, code: "UNAVAILABLE" } : { status: 502, code: "UNAVAILABLE" };
};

/** Handles one free picture-source request. */
export async function imageSourceRoute(path: string, body: unknown, cfg: ImageSourceConfig, fetcher: typeof fetch = fetch): Promise<{ status: number; body: unknown }> {
  try {
    if (path === "/api/generation/assets/providers") {
      // What is set up, never a secret: the logo key is publishable (meant for the browser's <img>).
      return { status: 200, body: {
        openverse: { access: openverseAccess },
        unsplash: !!cfg.unsplashKey,
        logos: { show: !!cfg.logoPublishableKey, search: !!cfg.logoSecretKey && !!cfg.logoPublishableKey },
        images: cfg.images ? { model: cfg.images.model, estimates: Object.fromEntries((["1024x1024", "1536x1024", "1024x1536"] as const).flatMap((size) => (["low", "medium"] as const).map((quality) => [`${size}:${quality}`, imageReserveUsd({ size, quality })]))) } : null,
      } };
    }
    if (path === "/api/generation/assets/unsplash/search") return { status: 200, body: { photos: await searchUnsplash(body, cfg.unsplashKey, fetcher) } };
    if (path === "/api/generation/assets/unsplash/use") {
      const id = z.object({ id: z.string() }).strict().parse(body).id;
      return { status: 200, body: { photo: await useUnsplash(id, cfg.unsplashKey, fetcher) } };
    }
    if (path === "/api/generation/assets/logo/search") {
      if (!cfg.logoPublishableKey) throw new ImageSourceError("NOT_CONFIGURED");
      const brands = await searchLogos(body, cfg.logoSecretKey, fetcher);
      return { status: 200, body: { brands: brands.flatMap((b) => { const imageUrl = logoUrl(b.domain, cfg.logoPublishableKey!); return imageUrl ? [{ ...b, imageUrl }] : []; }) } };
    }
    if (path === "/api/generation/assets/logo/use") {
      // A domain the owner typed (their own brand, or a partner's): the browser address for it.
      const domain = z.object({ domain: z.string().trim().toLowerCase().max(100) }).strict().parse(body).domain;
      if (!cfg.logoPublishableKey) throw new ImageSourceError("NOT_CONFIGURED");
      const imageUrl = logoUrl(domain, cfg.logoPublishableKey);
      if (!imageUrl) throw new ImageSourceError("INVALID");
      return { status: 200, body: { domain, imageUrl } };
    }
    return { status: 404, body: { code: "UNAVAILABLE" } };
  } catch (e) {
    const { status, code } = codeOf(e);
    return { status, body: { code } };
  }
}
