import { z } from "zod";
import { InspirationHintsSchema } from "./inspiration";
import { ReferenceStyleSchema, referencePurposeIds } from "./referenceStyle";
import type { CanvasSpec } from "./spec";

// The owner's aesthetic references in one small, fixed-choice summary (2026-11-29), sent with AI
// edits and the Visual Critic so they follow the same taste as the generation. It is built from
// what was already read: the cached reading of the enabled reference pictures (or the style saved
// in the brief) and what the inspiration board taught. It never triggers a new AI call and never
// carries a picture, a screenshot or an address.

export const TasteSchema = z.object({
  style: ReferenceStyleSchema.optional(),
  // What the enabled pictures are for (only the listed dimensions should be followed).
  purposes: z.array(z.enum(referencePurposeIds)).max(referencePurposeIds.length).optional(),
  inspiration: InspirationHintsSchema.optional(),
}).strict();
export type Taste = z.infer<typeof TasteSchema>;

export function tasteOf(meta: CanvasSpec["metadata"]): Taste | undefined {
  const enabled = (meta.references ?? []).filter((r) => r.enabled);
  const style = meta.referenceAnalysis?.style ?? meta.brief?.style;
  const purposes = [...new Set(enabled.flatMap((r) => r.purposes))].filter((p) => p !== "overall");
  const inspiration = meta.brief?.inspiration;
  if (!style && !inspiration) return undefined;
  return {
    ...(style ? { style } : {}),
    ...(style && purposes.length && !enabled.some((r) => r.purposes.includes("overall")) ? { purposes: purposes as Taste["purposes"] } : {}),
    ...(inspiration ? { inspiration } : {}),
  };
}

/** Plain words for the panel: what the AI will keep to. */
export const tasteWords = (t?: Taste) => !t ? "" : [t.style ? "參考圖" : "", t.inspiration ? "靈感板" : ""].filter(Boolean).join("與");
