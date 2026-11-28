import { z } from "zod";
import { ArtDetailSchema, artDetailValues, detailOf, type ArtDirection } from "./artDirectionSchema";
import { ComposeSchema, composeOf, featureLayouts, galleryLayouts, heroLayouts, planPresets, type Compose } from "./compositionPlan";

// Semantic design patches: what the Visual Critic (and the author) can change beyond the five node
// style tokens. Each is typed data applied by trusted code and shown by the trusted renderer; the
// model never writes CSS or code. Page-level art direction and composition, and per-node spacing in
// pixels that the theme cannot override (src/pageRuntime.css, layer design-patch).

/** The parts of the art direction a patch may change (thesis and motion stay as chosen). */
export const ArtLinesSchema = z.object({
  typeSystem: z.enum(["editorial-serif", "grotesk", "mono-accent", "quiet-sans"]),
  space: z.enum(["tight", "balanced", "generous"]),
  imagery: z.enum(["full-bleed", "framed", "rounded", "contained"]),
  signature: z.enum(["rule-lines", "oversized-numbers", "edge-type", "offset-captions", "none"]),
  accent: z.enum(["one-accent", "monochrome"]),
}).partial().strict();

export const DesignPayloadSchema = z.object({
  art: ArtLinesSchema.optional(),
  detail: ArtDetailSchema.partial().strict().optional(),
  compose: ComposeSchema.partial().strict().optional(),
}).strict().refine((v) => Object.values(v).some((x) => x && Object.keys(x).length > 0), "empty design patch");
export type DesignPayload = z.infer<typeof DesignPayloadSchema>;

/** Spacing in CSS pixels; the phone scales it down in the renderer. */
export const SpaceSchema = z.object({
  padBlock: z.number().int().min(0).max(240).optional(),
  gap: z.number().int().min(0).max(120).optional(),
}).strict().refine((v) => v.padBlock !== undefined || v.gap !== undefined, "empty spacing");
export type Space = z.infer<typeof SpaceSchema>;

// Brand fonts an art direction sets; used to replace only fonts the art direction put there.
export const typeFonts = {
  "editorial-serif": { headingFont: "serif", headingFontLatin: "classic" },
  grotesk: { headingFont: "sans", headingFontLatin: "geometric" },
  "mono-accent": { headingFont: "sans", headingFontLatin: "mono" },
  "quiet-sans": { headingFont: "sans", headingFontLatin: "sans" },
} as const;

type PageLike = { artDirection?: ArtDirection; compose?: Compose; plan?: Parameters<typeof composeOf>[0]["plan"]; brand?: { headingFont?: string; headingFontLatin?: string } & Record<string, unknown> };
export type DesignError = "NO_ART_DIRECTION";

/**
 * Applies a design patch to a page. Returns the new page or the reason it cannot apply.
 * Brand fonts change only where they still equal what the previous type system set
 * (fonts the author chose stay).
 */
export function applyDesign<P extends PageLike>(page: P, payload: DesignPayload): P | DesignError {
  let next: P = { ...page };
  if (payload.art || payload.detail) {
    const old = page.artDirection;
    if (!old) return "NO_ART_DIRECTION";
    const art: ArtDirection = { ...old, ...payload.art };
    // The detail in effect is written out once it is edited, so later changes to the seven
    // lines no longer re-derive it.
    if (payload.detail || old.detail) art.detail = { ...detailOf(old), ...old.detail, ...payload.detail };
    next = { ...next, artDirection: art };
    if (payload.art?.typeSystem && payload.art.typeSystem !== old.typeSystem && page.brand) {
      const was = typeFonts[old.typeSystem], now = typeFonts[payload.art.typeSystem];
      const brand = { ...page.brand };
      for (const k of ["headingFont", "headingFontLatin"] as const) if (brand[k] === undefined || brand[k] === was[k]) brand[k] = now[k];
      next = { ...next, brand };
    }
  }
  if (payload.compose) {
    const base = composeOf(page) ?? planPresets.focus;
    next = { ...next, compose: { ...base, ...payload.compose } };
  }
  return next;
}

/** Every value the critic's vocabulary may name (for the model's schema and checks). */
export const designChoices = {
  photo: artDetailValues.photo, crop: artDetailValues.crop, scale: artDetailValues.scale, mobile: artDetailValues.mobile,
  ornament: artDetailValues.ornament, rhythm: artDetailValues.rhythm, mark: artDetailValues.mark,
  typeSystem: ArtLinesSchema.shape.typeSystem.unwrap().options, hero: heroLayouts, gallery: galleryLayouts, features: featureLayouts,
} as const;

/** Design settings a reference or the critic may name: kind and value, checked by trusted code. */
export const designParamKinds = ["photo", "crop", "scale", "mobile", "ornament", "rhythm", "mark", "typeSystem", "hero", "gallery", "features"] as const;
export type DesignParamKind = (typeof designParamKinds)[number];
export const designParamValues = [...new Set<string>(designParamKinds.flatMap((k) => designChoices[k] as readonly string[]))] as [string, ...string[]];
export const validParam = (kind: DesignParamKind, value: string) => (designChoices[kind] as readonly string[]).includes(value);
/** The design patch payload that sets one setting. */
export function paramPayload(kind: DesignParamKind, value: string): DesignPayload {
  if (kind === "typeSystem") return { art: { typeSystem: value as never } };
  if (kind === "hero" || kind === "gallery" || kind === "features") return { compose: { [kind]: value } };
  return { detail: { [kind]: value } };
}
