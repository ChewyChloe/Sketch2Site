import type { InspirationHints } from "./inspiration";
import { matchInteraction, type InteractionBrief } from "./interactionMatch";
import type { PrincipleId, ThemeId } from "./pageSpec";

// What the inspiration board teaches, turned into this app's own settings (2026-11-29), so it takes
// effect without AI too: art principles and a theme for the generated site, and motions that do
// what the studied sites were seen doing. Ideas only: nothing is copied from those sites.

/** Art principles and a theme the board agrees on (the owner's own choices still come first). */
export function inspirationArt(h?: InspirationHints): { principles: PrincipleId[]; direction?: ThemeId } {
  if (!h) return { principles: [] };
  const p: PrincipleId[] = [];
  if (h.space === "airy") p.push("negative-space");
  if (h.typeScale === "huge" || h.composition === "type-led") p.push("big-type");
  if (h.typeFamily === "serif") p.push("serif-display");
  if (h.composition === "full-bleed-hero" || h.imageRatio === "wide") p.push("full-bleed-photo");
  if (h.colorMode === "mono") p.push("restrained-brand");
  if (h.composition === "grid-index") p.push("numbered-rhythm");
  const direction: ThemeId | undefined = h.lightness === "dark" ? "midnight" : h.colorMode === "mono" ? "mono" : undefined;
  return { principles: [...new Set(p)].slice(0, 5), ...(direction ? { direction } : {}) };
}

const cueBriefs: Record<string, { brief: InteractionBrief; words: string }> = {
  "reveal-on-scroll": { brief: { target: "block", trigger: "scroll", expression: "fade", purpose: "reading" }, words: "捲動時出現" },
  "parallax": { brief: { target: "image", trigger: "scroll", expression: "depth", purpose: "mood" }, words: "捲動時視差" },
  "hover-zoom": { brief: { target: "image", trigger: "hover", expression: "scale", purpose: "feedback" }, words: "滑過時放大" },
  "marquee": { brief: { target: "text", trigger: "loop", expression: "move", purpose: "attention" }, words: "跑馬燈" },
  "carousel": { brief: { target: "image", trigger: "click", expression: "move", purpose: "attention" }, words: "輪播" },
};
/** Motions in the library that do what the board's sites were seen doing, with the cue they answer. */
export function inspiredMotions(h?: InspirationHints): { id: string; name: string; cue: string }[] {
  const out: { id: string; name: string; cue: string }[] = [];
  for (const cue of h?.interaction ?? []) {
    const c = cueBriefs[cue];
    if (!c) continue;
    for (const m of matchInteraction(c.brief).slice(0, 2)) if (!out.some((x) => x.id === m.id)) out.push({ id: m.id, name: m.name, cue: c.words });
  }
  return out.slice(0, 6);
}
