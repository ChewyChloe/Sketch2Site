import { z } from "zod";
// Local photos are re-encoded in the browser: PNG keeps transparency, JPEG keeps photos small.
export const localAssetPattern = /^\/assets\/local\/[a-f0-9]{64}\.(png|jpg)$/;
export const builtInAssets=["/assets/workspace.svg","/assets/sequence/frame-01.svg","/assets/sequence/frame-02.svg","/assets/sequence/frame-03.svg","/assets/samples/cafe.jpg","/assets/samples/camera.jpg","/assets/samples/club-shadow.jpg","/assets/samples/club-camera.jpg","/assets/samples/club-exhibit.jpg","/assets/samples/course-dashboard.jpg","/assets/samples/course-result.jpg","/assets/samples/course-data.jpg","/assets/samples/course-slide.jpg","/assets/samples/coffee-flatwhite.jpg","/assets/samples/coffee-pourover.jpg","/assets/samples/coffee-tonic.jpg","/assets/samples/coffee-coldbrew.jpg"] as const;
// Pictures shown from their source, as its terms require (2026-11-29): an Unsplash photo is
// hotlinked, a Logo.dev logo loads in the visitor's browser. The page names them by a short ref;
// the address comes only from the page's credits and must match these exact hosts and shapes.
export const remoteAssetPattern = /^(unsplash:[A-Za-z0-9_-]{6,40}|logo:(?=.{3,80}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/;
export const unsplashImageUrl = /^https:\/\/images\.unsplash\.com\/photo-[A-Za-z0-9_-]{6,80}\?(?=[^#]*\bixid=)[A-Za-z0-9=&%._,:+-]{1,600}$/;
export const logoImageUrl = /^https:\/\/img\.logo\.dev\/[a-z0-9.-]{3,100}\?token=pk_[A-Za-z0-9_-]{8,80}(&[a-z]+=[A-Za-z0-9_-]{1,20}){0,6}$/;
export const isRemoteAsset = (value: string) => remoteAssetPattern.test(value);
/** The address to show a remote picture from, or null when its credit does not give a valid one. */
export function remoteImageUrl(ref: string, credits?: Readonly<Record<string, { source: string; imageUrl?: string }>>): string | null {
  const c = credits?.[ref];
  if (!c?.imageUrl || !isRemoteAsset(ref)) return null;
  if (ref.startsWith("unsplash:") && c.source === "unsplash" && unsplashImageUrl.test(c.imageUrl)) return c.imageUrl;
  if (ref.startsWith("logo:") && c.source === "logodev" && logoImageUrl.test(c.imageUrl) && c.imageUrl.startsWith(`https://img.logo.dev/${ref.slice(5)}?`)) return c.imageUrl;
  return null;
}
/** Remote pictures named in these credits, as ref → address (only the valid ones). */
export function remoteUrlsOf(credits?: Readonly<Record<string, { source: string; imageUrl?: string }>>): Record<string, string> {
  if (!credits) return {};
  return Object.fromEntries(Object.keys(credits).filter(isRemoteAsset).flatMap((ref) => { const u = remoteImageUrl(ref, credits); return u ? [[ref, u]] : []; }));
}
export const imageSource = z.union([
  z.enum(builtInAssets),
  z.string().max(90).regex(localAssetPattern),
  z.string().max(90).regex(remoteAssetPattern),
]);
export function isLocalAsset(value: string) {
  return localAssetPattern.test(value);
}

export function motionAssetRefs(effects: readonly {validatedControls: Record<string,unknown>}[]):string[]{return effects.flatMap(e=>[e.validatedControls.image,e.validatedControls.frames].flatMap(v=>typeof v==="string"&&imageSource.safeParse(v).success?[v]:Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"&&imageSource.safeParse(x).success):[]));}

/** Pictures kept only to study from (studyStore.ts): never a site image. */
export const studyPattern = /^\/study\/[0-9a-f]{64}\.jpg$/;
