import { lookCue } from "./styleBook";
import { retrieveDesignCases } from "./designRetrieval";
import { designCases } from "./designCases";
import type { KnownRef } from "./directionMotion";
import { ArtPlanSchema } from "./artPlan";
import { referenceHints } from "./referenceStyle";
import { requestedSectionLayout } from "./sectionLayout";
import { cleanDirections, DirectionSchema, TokenDirectionAnswerSchema, tokenDirections } from "./directions";
import { toJSONSchema, z } from "zod";
import { ArtDetailSchema, ArtDirectionSchema } from "./artDirectionSchema";
import type { CanvasSpec } from "./spec";
import { conceptIds, pickableThemes, sectionRoles } from "./pageSpec";
import { LayoutV2Schema, type LayoutV2 } from "./generation";
import { freedomOf, responsiveLayout } from "./layoutIntent";
import { smartLayout } from "./smartLayout";
import { blanksOf } from "./smartFill";
import { proposalSlots } from "./proposals";
import { FillAnswerSchema } from "./smartFillSchema";

// Outline-based AI: instead of sending the whole draft, the local planner lays the
// page out first and the model only sees a short outline (one line per section).
// It answers with a small refinement (theme, order, per-section role / layout /
// tone), which trusted code checks and applies to the local plan. The request
// stays small however large the draft is, and the model never handles page text.

export const RefineSchema = z
  .object({
    // Older answers only (fixed looks); since stage 3 the directions carry the design.
    theme: z.enum(pickableThemes).optional(),
    // One design concept the whole site follows (docs/REFERENCE_STUDY.md), or none. Older answers only.
    concept: z.enum([...conceptIds, "none"]).optional(),
    // Three clearly different directions for the author to compare (docs/WORKFLOW_STUDY.md):
    // since stage 3 (2026-12-01) each with a design strategy and tokens; older answers (fixed
    // looks) are still read.
    directions: z.union([z.array(TokenDirectionAnswerSchema).length(3), z.array(DirectionSchema).length(3)]),
    nav: z.boolean(),
    // No longer asked for (the author's order is kept); older answers may still carry it.
    order: z.array(z.number().int().min(0).max(19)).max(20).optional(),
    sections: z
      .array(
        z
          .object({
            artPlan: ArtPlanSchema.nullable().optional(),
            i: z.number().int().min(0).max(19),
            role: z.enum(sectionRoles),
            layout: z.enum(["stack", "grid"]),
            columns: z.union([z.literal(1), z.literal(2), z.literal(3)]),
            tone: z.enum(["plain", "soft"]),
          })
          .strict(),
      )
      .max(20),
    // 智慧補全 / 自由創作 only: copy for blank elements and briefs for empty picture frames,
    // checked and applied by trusted code (smartFill.ts). null in 忠實還原.
    fill: FillAnswerSchema.nullable().optional(),
  })
  .strict();
export type Refine = z.infer<typeof RefineSchema>;
const refineShape = {
  sections: RefineSchema.shape.sections.element.required().array().max(20),
  // Strict structured output: every key present; detail inside art is required there (nullable).
  // The model answers with strategies and tokens; the older fixed looks are no longer asked for.
  directions: TokenDirectionAnswerSchema.array().length(3),
};
/**
 * The same JSON schema in fewer bytes (the request has a 16 KB limit): no $schema line, nullable
 * strings as type ["string","null"], and number choices as one integer enum. maxLength stays so the
 * model sees every length limit (without it, long answers were refused); RefineSchema enforces it. Strict structured
 * output accepts these forms; the answer is still checked with RefineSchema.
 */
export function compactSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(compactSchema);
  if (!node || typeof node !== "object") return node;
  // "default" is not a structured-output keyword: a field with one is still required.
  const { $schema: _s, default: _d, ...o } = node as Record<string, unknown>;
  if (o.type === "string") delete o.minLength;
  const any = o.anyOf as Record<string, unknown>[] | undefined;
  if (any?.length === 2 && any[1].type === "null" && typeof any[0].type === "string" && any[0].type !== "object" && any[0].type !== "array") {
    const { anyOf: _a, ...rest } = o;
    const base = any[0];
    return compactSchema({ ...rest, ...base, type: [base.type, "null"], ...(base.enum ? { enum: [...(base.enum as unknown[]), null] } : {}) });
  }
  if (any?.length && any.every((x) => "const" in x && typeof x.const === "number")) {
    const { anyOf: _a, ...rest } = o;
    return { ...rest, type: "integer", enum: any.map((x) => x.const) };
  }
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, compactSchema(v)]));
}
/** Enum lists that appear more than once (concepts, fact kinds) are written once under $defs. */
export function withDefs(schema: unknown) {
  const seen = new Map<string, number>();
  const walk = (n: unknown, f: (o: Record<string, unknown>) => unknown): unknown => Array.isArray(n) ? n.map((x) => walk(x, f)) : n && typeof n === "object" ? f(Object.fromEntries(Object.entries(n).map(([k, v]) => [k, walk(v, f)]))) : n;
  // A leaf (no nested objects: an enum, a number range, a colour pattern) written at least twice.
  const leaf = (o: Record<string, unknown>) => !("properties" in o) && !("items" in o) && !("anyOf" in o) && !("$ref" in o) && Object.values(o).every((v) => v === null || typeof v !== "object" || (Array.isArray(v) && v.every((x) => x === null || typeof x !== "object")));
  const key = (o: Record<string, unknown>) => (leaf(o) && "type" in o ? JSON.stringify(o) : "");
  walk(schema, (o) => { const k = key(o); if (k.length > 40) seen.set(k, (seen.get(k) ?? 0) + 1); return o; });
  const names = new Map([...seen].filter(([, n]) => n > 1).map(([k], i) => [k, "e" + i]));
  if (!names.size) return schema;
  const out = walk(schema, (o) => { const n = names.get(key(o)); return n ? { $ref: "#/$defs/" + n } : o; }) as Record<string, unknown>;
  return { ...out, $defs: Object.fromEntries([...names].map(([k, n]) => [n, JSON.parse(k)])) };
}
// 忠實還原 sends no fill key; 智慧補全 adds fill.
export const refineJSONSchema = withDefs(compactSchema(toJSONSchema(RefineSchema.omit({ fill: true, order: true, theme: true, concept: true }).extend(refineShape), { target: "draft-7" }))) as Record<string, unknown>;
export const refineFillJSONSchema = withDefs(compactSchema(toJSONSchema(RefineSchema.omit({ order: true, theme: true, concept: true }).extend({ ...refineShape, fill: FillAnswerSchema.omit({ proposals: true }) }), { target: "draft-7" }))) as Record<string, unknown>;
// 自由創作 adds proposals.
export const refineCreateJSONSchema = withDefs(compactSchema(toJSONSchema(RefineSchema.omit({ order: true, theme: true, concept: true }).extend({ ...refineShape, fill: FillAnswerSchema }), { target: "draft-7" }))) as Record<string, unknown>;

const textLength = (all: CanvasSpec["nodes"]) => all.filter(n => n.type === "text" || n.type === "heading").reduce((sum, n) => sum + n.content.length, 0);
const preview = (s: string, n = 24) => (s.length > n ? s.slice(0, n) + "…" : s);

/** One short line of facts per planned section (no full text, no ids, no positions). */
export function outlineOf(canvas: CanvasSpec, plan: LayoutV2 = smartLayout(canvas)) {
  const byId = new Map(canvas.nodes.map((n) => [n.id, n]));
  const brief = canvas.metadata.brief;
  const mode = brief?.mode ?? "faithful";
  const sectionOf = new Map(plan.sections.flatMap((s, i) => [...s.intro, ...s.items, ...s.outro, ...s.aside].map((item) => [item.sourceId, i] as const)));
  return {
    // Blanks the model may fill (the first 24, to stay inside the output limit): short handles, the section, the box size and a length budget.
    ...(mode !== "faithful" ? { fill: { mode, ...(mode === "create" ? { proposals: Object.fromEntries(Object.entries(proposalSlots()).filter(([id]) => !plan.sections.some((x) => x.role === id))) } : {}), // One string per blank: "ref type budget section", pictures "ref image WxH section".
    blanks: blanksOf(canvas).slice(0, 24).map((b) => [b.ref, b.type, b.type === "image" ? b.size.join("x") : b.budget, "s" + (sectionOf.get(b.id) ?? "?")].join(" ")) } } : {}),
    name: preview(canvas.metadata.name, 40),
    ...(brief ? { brief: { ...Object.fromEntries(Object.entries(brief).filter(([k, v]) => v !== "" && k !== "mode")), style: referenceHints(brief.style, brief.referencePurposes), look: lookCue(brief.look), moodLinks: brief.moodLinks?.map(({ note, likes }) => ({ note, likes })) } } : {}),
    ...(canvas.constraints.length ? { constraints: canvas.constraints } : {}),
    reflow: freedomOf(canvas) === "recompose",
    designEvidence: retrieveDesignCases({
      purpose: brief?.purpose,
      prefer: Object.keys(brief?.caseFeedback ?? {}).filter(id => brief?.caseFeedback?.[id] === "prefer"),
      avoid: Object.keys(brief?.caseFeedback ?? {}).filter(id => brief?.caseFeedback?.[id] === "avoid"),
      images: canvas.nodes.filter(node => node.type === "image").length,
      hasVideo: canvas.nodes.some(node => node.type === "media"),
    // With the site's name, so a direction can say which one it learned from (directionMotion.ts).
    }).slice(0, 3).map(({ name, guidance }) => ({ name, guidance })),
    sections: plan.sections.map((s, i) => {
      const ids = [...s.intro, ...s.items, ...s.outro, ...s.aside].map(item => item.sourceId);
      const all = ids.map(id => byId.get(id)).filter(Boolean) as CanvasSpec["nodes"];
      const userLayout = responsiveLayout(canvas) ? requestedSectionLayout(canvas.metadata.siteOverrides?.items, ids) : undefined;
      const counts: Record<string, number> = {};
      for (const n of all) counts[n.type] = (counts[n.type] ?? 0) + 1;
      const heading = all.find((n) => n.type === "heading");
      const prices = all.filter((n) => n.type === "card" && /\d/.test(n.content)).length;
      const questions = all.filter((n) => n.type === "card" && /[?？]/.test(n.content.split("\n")[0])).length;
      return {
        i,
        role: s.role,
        heading: heading ? preview(heading.content) : "",
        // First line of up to three cards, so the model knows what the section is about.
        ...(all.some((n) => n.type === "card") ? { cards: all.filter((n) => n.type === "card").slice(0, 3).map((n) => preview(n.content.split("\n")[0], 12)) } : {}),
        counts,
        // Picture frames as "width x height" of the draft.
        ...(all.some(n => n.type === "image") ? { media: all.filter(n => n.type === "image").map(n => `${Math.round(n.width)}x${Math.round(n.height)}`) } : {}),
        ...(textLength(all) ? { textLength: textLength(all) } : {}),
        ...(all.some(n => n.locked) ? { geometryLocked: true } : {}),

        ...(prices ? { cardsWithNumbers: prices } : {}),
        ...(questions ? { questionCards: questions } : {}),
        layout: s.layout,
        ...(userLayout ? { userLayout } : {}),
        columns: s.columns,
        effects: [...new Set(all.flatMap((n) => n.effects.map((e) => e.presetId)))].slice(0, 6),
      };
    }),
  };
}

/** Applies a checked refinement to the local plan; anything that does not fit is ignored. */
/** The sites a direction may cite: the design cases and the hosts the inspiration board studied. */
export function knownRefs(canvas?: CanvasSpec): KnownRef[] {
  const hosts = canvas?.metadata.brief?.inspiration?.sources ?? [];
  return [...designCases.map((c) => ({ name: c.name, url: c.url })), ...hosts.map((h) => ({ name: h, url: "https://" + h.replace(/^https?:\/\//, "") }))];
}
export function applyRefine(plan: LayoutV2, refine: Refine, canvas?: CanvasSpec): LayoutV2 {
  const sections = plan.sections.map((s) => ({ ...s }));
  for (const r of refine.sections) {
    const s = sections[r.i];
    if (!s) continue;
    // Hero stays the opening section; other roles may be renamed (affects styling only).
    // The footer is decided by the author's © line, never by the model.
    if (r.role !== "hero" && s.role !== "hero" && !["footer", "menu"].includes(s.role) && !["footer", "menu"].includes(r.role)) s.role = r.role;
    s.tone = s.role === "hero" ? s.tone : r.tone;
    const ids = [...s.intro, ...s.items, ...s.outro, ...s.aside].map(item => item.sourceId);
    // The section's art (measure, focus, rhythm, headline) is the AI's in every mode; in
    // 保留構圖 the picture's side still comes from the draft (generation.ts).
    if (r.artPlan && !(canvas?.metadata.layoutMode === "reflow" && requestedSectionLayout(canvas.metadata.siteOverrides?.items, ids)?.arrangement)) s.artPlan = r.artPlan;
    // 保留構圖 / 保留位置: the model may name, colour and style sections, never rearrange them.
    if (canvas && freedomOf(canvas) !== "recompose") continue;
    if (canvas?.metadata.layoutMode === "reflow" && requestedSectionLayout(canvas.metadata.siteOverrides?.items, ids)?.arrangement) continue;
    // A grid needs repeated items; FAQs and contact forms always read as a list (paid test finding).
    if (r.layout === "grid" && s.items.length >= 2 && s.role !== "faq" && s.role !== "contact") {
      s.layout = "grid";
      s.columns = Math.min(r.columns, s.items.length) as 1 | 2 | 3;
    } else if (r.layout === "stack" || s.role === "faq" || s.role === "contact") {
      s.layout = "stack";
      s.columns = 1;
    }
  }
  // Section order is the author's: the draft's reading order (plus the brief's focus, which the
  // local planner already applied). The model's order is not used (paid test finding).
  const ordered = sections;
  const directions = tokenDirections(refine.directions, knownRefs(canvas)) ?? cleanDirections(refine.directions);
  // A design concept brings its own arrangement: only when the author lets the AI recompose.
  const recompose = !canvas || freedomOf(canvas) === "recompose";
  const next = { ...plan, theme: refine.theme ?? plan.theme, nav: refine.nav, sections: ordered, ...(recompose && refine.concept && refine.concept !== "none" ? { concept: refine.concept } : {}), ...(directions ? { directions } : {}) };
  const parsed = LayoutV2Schema.safeParse(next);
  return parsed.success ? (parsed.data as LayoutV2) : plan;
}
