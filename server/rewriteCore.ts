import { designSystemLines } from "../src/designSystem";
import { GenerationError } from "../src/generation";
import { applyEditOps, EditAnswerSchema, unmetRequirements, type Refused, type Requirement } from "../src/editOps";
import { compactSite, fromCompact, normalizeRewriteAnswer, RewriteError, RewriteOutputSchema, RewriteRequestSchema, sectionOf, type RewriteRequest } from "../src/sectionRewrite";
import type { RewriteInput } from "./provider";
import { PageSchema, type PageNode, type PageSpec } from "../src/pageSpec";

// AI edits (notes, box selections, draft AI edit): the parts shared by the local server (api.ts)
// and the Cloudflare Worker (sitesWorker.ts), so both check the request and the answer the same way.

export type RewriteJob = { input: RewriteRequest; page: PageSpec; site: ReturnType<typeof compactSite>; targets: PageNode[]; ask: RewriteInput };

/** Parses the request and builds what the model reads. Throws INVALID_INPUT, or LIMIT for too many sections. */
export function prepareRewrite(body: unknown): RewriteJob {
  const parsed = RewriteRequestSchema.safeParse(body);
  const pageParsed = parsed.success ? PageSchema.safeParse(parsed.data.page) : null;
  if (!parsed.success || !pageParsed?.success) throw new GenerationError("INVALID_INPUT");
  const input = parsed.data, page = pageParsed.data;
  const site = compactSite(page);
  const targets: PageNode[] = [];
  for (const note of input.notes) {
    const section = sectionOf(page, note.nodeId);
    if (!section) throw new GenerationError("INVALID_INPUT");
    if (!targets.includes(section)) targets.push(section);
  }
  if (targets.length > 4) throw new GenerationError("INVALID_INPUT");
  const ask: RewriteInput = {
    site: site.sections, pictures: site.pictures, links: site.links,
    targets: targets.map((t) => site.refOf(t.id)),
    notes: input.notes.map((x) => ({ n: x.n, element: site.refOf(x.nodeId), note: x.note, ...(x.scope?.length ? { selected: x.scope.map((id) => site.refOf(id)) } : {}) })),
    ...(input.audience ? { audience: input.audience } : {}), ...(input.purpose ? { purpose: input.purpose } : {}), ...(input.mood ? { mood: input.mood } : {}),
    // The owner's references as already read (fixed choices, no picture): edits keep to them.
    ...(input.aesthetic ? { aesthetic: input.aesthetic } : {}),
    // The site's design system in words (designSystem.ts), so an open choice stays inside it.
    ...(page.design ? { designSystem: designSystemLines(page.design) } : {}),
    // The owner's brand (hex colours and font ids only, already checked by PageSchema), so
    // 「用品牌的綠色」 can mean the brand's colour.
    ...(page.brand ? { brand: Object.fromEntries(Object.entries({ primary: page.brand.primary, secondary: page.brand.secondary, accent: page.brand.accent, neutral: page.brand.neutral, headingFont: page.brand.headingFont, bodyFont: page.brand.bodyFont }).filter(([, v]) => v)) } : {}),
  };
  return { input, page, site, targets, ask };
}

export type RewriteResult = { sections: PageNode[]; notes: { n: number; summary: string; question?: string; options?: string[] }[]; requirements: Requirement[]; refused: Refused[]; dropped: string[] };

/** Checks and applies the model's answer. Throws INVALID_OUTPUT (with a short reason in `why`). */
export function finishRewrite(job: RewriteJob, answer: unknown, note: (why: string) => void = () => {}): RewriteResult {
  const { input, page, site, targets } = job;
  const sections: PageNode[] = [], dropped: string[] = [];
  let requirements: Requirement[] = [], refused: Refused[] = [];
  let answerNotes: RewriteResult["notes"] = [];
  if (answer && typeof answer === "object" && "ops" in (answer as object)) {
    // Explicit operations (strict schema): applied by trusted code within each note's scope.
    const edit = EditAnswerSchema.safeParse(answer);
    if (!edit.success) { note("schema:" + edit.error.issues.slice(0, 3).map((i) => i.path.join(".") + " " + i.message.slice(0, 60)).join(" | ")); throw new GenerationError("INVALID_OUTPUT"); }
    const scopes = input.notes.map((x) => ({ n: x.n, sectionId: sectionOf(page, x.nodeId)!.id, ...(x.scope?.length ? { nodeIds: [x.nodeId, ...x.scope] } : {}) }));
    const instructions = Object.fromEntries(input.notes.map((x) => [x.n, x.note]));
    const out = applyEditOps(page, scopes, edit.data, instructions);
    sections.push(...out.sections);
    // A requirement the model listed but did nothing about is said, never silently dropped.
    refused = [...out.refused, ...unmetRequirements(edit.data, out.applied, { instructions, idOf: (ref) => site.idOf(ref) }).map((r) => ({ n: r.n, op: "requirement", reason: r.kind === "other" ? `目前做不到「${r.detail.slice(0, 30)}」` : `沒有處理「${r.detail.slice(0, 30)}」` }))];
    requirements = edit.data.requirements;
    answerNotes = edit.data.notes.map((x) => ({ n: x.n, summary: x.summary, ...(x.question && x.options.length >= 2 ? { question: x.question, options: x.options } : {}) }));
    for (const r of refused) dropped.push(`${r.op}: ${r.reason}`.slice(0, 60));
    if (!edit.data.ops.length) dropped.push("no operations");
  } else {
    // Older answer shape (a whole section tree): parsed and checked as before.
    const parsed = RewriteOutputSchema.safeParse(normalizeRewriteAnswer(answer));
    if (!parsed.success) { note("schema:" + parsed.error.issues.slice(0, 3).map((i) => i.path.join(".") + " " + i.message.slice(0, 60)).join(" | ")); throw new GenerationError("INVALID_OUTPUT"); }
    const wanted = new Set(targets.map((t) => site.refOf(t.id)));
    for (const s of parsed.data.sections) {
      if (!wanted.has(s.ref) || sections.some((x) => site.refOf(x.id) === s.ref)) { dropped.push("unasked " + String(s.ref).slice(0, 12)); continue; }
      try {
        sections.push(fromCompact(page, site.idOf(s.ref)!, s.node));
      } catch (e) {
        if (!(e instanceof RewriteError)) throw e; // a section that breaks the rules is dropped
        dropped.push(e.message.slice(0, 60)); // the rule it broke and a short ref, never content
      }
    }
    answerNotes = parsed.data.notes;
    if (!parsed.data.sections.length) dropped.push("no sections");
  }
  const asked = new Set(input.notes.map((x) => x.n));
  const notes = answerNotes.filter((x, i, all) => asked.has(x.n) && all.findIndex((y) => y.n === x.n) === i);
  return { sections, notes, requirements, refused, dropped };
}
