import { z } from "zod";
import { DesignTokensSchema, type DesignTokens } from "./designTokens";
import { sectionRoles } from "./sectionRoles";

// Design strategy (stage 3, 2026-12-01). Before choosing any value, a direction states what the
// site should feel like, what a visitor sees first, and each decision it makes with the design
// tokens that carry it. Trusted code then checks the decisions against the tokens: a decision
// whose tokens are missing is not rendered, so it is moved to the direction's gaps instead of
// being shown under a name the page does not live up to. The strategy is kept with the site, so
// the owner, later AI edits and the Critic all work from the same intent.

export const strategyAspects = ["type", "color", "density", "shape", "images", "ornament", "arrangement", "mobile", "structure"] as const;
export type StrategyAspect = (typeof strategyAspects)[number];
const tokenKeys = Object.keys(DesignTokensSchema.shape) as (keyof DesignTokens)[];
export const strategyTokenKeys = tokenKeys as [keyof DesignTokens, ...(keyof DesignTokens)[]];
/** The tokens that carry each aspect. Trusted code, not the model, says which settings carry a
 *  decision (structure is carried by the composition). */
export const aspectTokens: Record<StrategyAspect, (keyof DesignTokens)[]> = {
  type: ["typeScale", "bodySize", "headingWeight", "bodyWeight", "headingTracking", "headingCase", "leading", "measure", "headingFont", "bodyFont"],
  color: ["paper", "ink", "accent", "accent2", "surface"],
  density: ["density"],
  shape: ["radius", "border", "borderStyle", "shadow", "shadowOffset"],
  images: ["imageFrame", "imageTilt", "imageFilter", "imageRadius"],
  ornament: ["numerals", "rules", "labels", "texture"],
  arrangement: ["align", "lastCard", "headingBreak"],
  mobile: ["mobileColumns"],
  structure: [],
};
const composedAreas: string[] = ["hero", "gallery", "features"];
const sectionOnly: StrategyAspect[] = ["color", "density", "arrangement"];
/** Tokens a section may override (a short list keeps the model's answer small). */
export const sectionTokenKeys = ["paper", "ink", "accent", "surface", "density", "typeScale", "align", "rules", "labels"] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
export const StrategyDecisionSchema = z
  .object({
    aspect: z.enum(strategyAspects),
    // Where it applies: the whole site, or one section role.
    section: z.enum(sectionRoles).nullable(),
    // The decision in words (Traditional Chinese), e.g. 「價目像菜單看板一樣密」.
    intent: text(32),
    // The tokens that carry it, filled in by the check (never by the model).
    keys: z.array(z.enum(strategyTokenKeys)).max(10).optional(),
  })
  .strict();
export const DesignStrategySchema = z
  .object({
    // Kept short: three of these come back in one answer of at most 4,096 output tokens.
    feeling: text(32),                  // what the site should feel like, its personality
    firstGlance: text(32),              // what a visitor should see first
    decisions: z.array(StrategyDecisionSchema).min(2).max(5),
    // Common devices this site deliberately does not use, and why.
    avoid: z.array(z.object({ what: text(16), why: text(32) }).strict()).max(2),
    // What the strategy wants that the renderer cannot draw (stated by the AI or found by the check).
    gaps: z.array(text(40)).max(6),
  })
  .strict();
/** What the model writes (it states at most two gaps; the check may add more). */
export const DesignStrategyAnswerSchema = DesignStrategySchema.extend({
  decisions: z.array(StrategyDecisionSchema.omit({ keys: true })).min(2).max(5),
  gaps: z.array(text(30)).max(2),
});
export type DesignStrategy = z.infer<typeof DesignStrategySchema>;
export type StrategyDecision = z.infer<typeof StrategyDecisionSchema>;

/** Section overrides a direction may set (a few tokens per role). */
export const SectionTokensSchema = z
  .object({ section: z.enum(sectionRoles), tokens: DesignTokensSchema })
  .strict();
export type SectionTokens = z.infer<typeof SectionTokensSchema>;

export type StrategyCheck = {
  strategy: DesignStrategy;
  /** Decisions that reach the page, and those that do not (with the missing tokens). */
  rendered: StrategyDecision[];
  unrendered: { decision: StrategyDecision; missing: string[] }[];
};

/**
 * Checks every decision against the tokens that would be rendered. A site-wide decision needs one
 * of its aspect's tokens on the site; a section decision needs the section's own token where a
 * section can hold one (else the site's). Structure needs a composition. Each rendered decision
 * gets the keys that carry it; one that reaches nothing goes to the gaps, in words the owner can read.
 */
export function checkStrategy(
  strategy: DesignStrategy,
  site: DesignTokens | null | undefined,
  sections: SectionTokens[] = [],
  hasCompose = false,
): StrategyCheck {
  const rendered: StrategyDecision[] = [], unrendered: StrategyCheck["unrendered"] = [];
  const set = (t: DesignTokens | undefined | null, k: keyof DesignTokens) => t?.[k] !== undefined && t?.[k] !== null;
  for (const d of strategy.decisions) {
    if (d.aspect === "structure") {
      if (hasCompose) rendered.push({ ...d, keys: [] });
      else unrendered.push({ decision: d, missing: ["compose"] });
      continue;
    }
    // Arranging the opening, the gallery or the features is what the composition does.
    if (d.aspect === "arrangement" && d.section && composedAreas.includes(d.section) && hasCompose) { rendered.push({ ...d, keys: [] }); continue; }
    const wanted = aspectTokens[d.aspect];
    const own = d.section ? sections.find((s) => s.section === d.section)?.tokens : undefined;
    // Colour and density for one section claim it differs from the rest, so they need the
    // section's own tokens (2026-12-01: 「價目更密」 with only the site's density). Type, shape,
    // pictures and ornament reach the section's elements from the site's tokens too.
    const ownOnly = d.section && sectionOnly.includes(d.aspect);
    const keys = wanted.filter((k) => set(own, k) || (!ownOnly && set(site, k)));
    if (keys.length) rendered.push({ ...d, keys });
    else unrendered.push({ decision: d, missing: wanted });
  }
  const found = unrendered.map((u) => `「${u.decision.intent}」沒有對應的設定`.slice(0, 40));
  const gaps = [...strategy.gaps, ...found].filter((g, i, all) => all.indexOf(g) === i).slice(0, 6);
  // The stored decisions carry the keys that render them (none for an unrendered one).
  const decisions = strategy.decisions.map((d) => rendered.find((r) => r.intent === d.intent && r.aspect === d.aspect && r.section === d.section) ?? { ...d, keys: [] });
  return { strategy: { ...strategy, decisions, gaps }, rendered, unrendered };
}

/** Removes nulls from a structured-output token object (every key is present there, null when unset). */
export function presentTokens(t: Record<string, unknown> | null | undefined): DesignTokens | undefined {
  if (!t) return undefined;
  const kept = Object.fromEntries(Object.entries(t).filter(([, v]) => v !== null && v !== undefined));
  const parsed = DesignTokensSchema.safeParse(kept);
  return parsed.success && Object.keys(parsed.data).length ? parsed.data : undefined;
}
