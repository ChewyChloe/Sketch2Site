import { facetDimensions, facetsOf, type FacetValue } from "./motionFacets";
import { motionCatalog, motionIds, type MotionId } from "./motionCatalog";

// An interaction reference (a CodePen or Codrops link the author pasted, described in fixed
// choices) is matched against the existing motions first: if one already does it, that one is
// used and nothing new is added. When nothing fits well enough, the missing capability is named.
// No code from the reference is ever copied or run.

export type InteractionBrief = {
  target: FacetValue<"target">;
  trigger: FacetValue<"trigger">;
  expression: FacetValue<"expression">;
  purpose: FacetValue<"purpose">;
};
export type InteractionMatch = { id: MotionId; name: string; score: number; touch: string; reduced: string }[];

/** Existing motions ordered by how many of the four choices they share (at least two). */
export function matchInteraction(b: InteractionBrief): InteractionMatch {
  return motionIds
    .map((id) => {
      const f = facetsOf(id);
      const score = (f.target.includes(b.target) ? 2 : 0) + (f.trigger.includes(b.trigger) ? 1 : 0) + (f.expression.includes(b.expression) ? 2 : 0) + (f.purpose.includes(b.purpose) ? 1 : 0);
      const d = motionCatalog[id];
      return { id, name: d.nameZh, score, touch: d.interactionType.includes("touch") || !f.trigger.includes("hover") ? "觸控可用" : "觸控時改為直接顯示", reduced: d.reducedMotionFallback };
    })
    .filter((m) => m.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

/** In words, what the library cannot do yet for this reference (empty when a motion fits). */
export function interactionGap(b: InteractionBrief): string {
  if (matchInteraction(b).some((m) => m.score >= 5)) return "";
  const v = <D extends keyof typeof facetDimensions>(d: D, k: string) => (facetDimensions[d].values as Record<string, string>)[k];
  return `動畫庫還沒有「${v("target", b.target)}・${v("trigger", b.trigger)}・${v("expression", b.expression)}」的效果；要擴充需經過 Schema、渲染、匯出與測試`;
}
