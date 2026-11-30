import { z } from "zod";
import { TasteSchema } from "./taste";
import { allSections, type PageNode, type PageSpec } from "./pageSpec";
import type { CriticFinding, CriticResult } from "./visualCritic";
import { InspirationHintsSchema } from "./inspiration";
import { designChoices, designParamKinds, designParamValues, paramPayload, type DesignParamKind } from "./designPatch";
import type { Patch } from "./patch";
import type { FixProbe } from "./visualCritic";

// Visual Critic, AI pass. The free local critic (visualCritic.ts) measures proportions; this one
// lets a vision model look at a picture of the page as drawn and judge it like an art director.
// The model may only name problems from a fixed list and pick a target from the page's own
// parts; trusted code turns each choice into an ordinary set-style patch. Locked sections are
// never touched, nothing is rewritten, and the fixes are applied once, in one undo step.

// What an art director judges, not only technical problems (each scored 1 to 5 with a note).
export const criticDimensions = ["artDirection", "composition", "typography", "imagery", "rhythm", "genericAI", "referenceFidelity"] as const;
export const criticDimensionLabels: Record<(typeof criticDimensions)[number], string> = {
  artDirection: "藝術方向與品牌個性", composition: "構圖原創性與視覺重心", typography: "中文字體與排版",
  imagery: "圖片、配色與材質一致", rhythm: "留白與跨區節奏", genericAI: "避開制式 AI 網站感", referenceFidelity: "忠於選定的參考案例",
};
export const criticIssues = ["crowded", "too-sparse", "line-too-long", "flat-rhythm", "weak-contrast", "misaligned", "weak-focus", "action-hidden", "weak-brand", "generic-ai-look", "photo-texture-lost", "type-quality", "reference-drift"] as const;
export const criticFixes = ["more-gap", "less-gap", "more-padding", "less-padding", "narrow-text", "change-tone", "accent-tone", "align-start", "align-center", "none"] as const;
// Kinds of change the AI may recommend that no patch can express today (recorded, never faked).
export const adviceKinds = ["photo-treatment", "type-system", "composition", "color-palette", "brand-mark", "mobile-layout", "content", "other"] as const;

// Page-level kinds change the art direction or composition; node-level kinds change one part.
export const designFixKinds = ["photo", "crop", "scale", "mobile", "ornament", "rhythm", "mark", "typeSystem", "hero", "gallery", "features", "section-space", "inner-space"] as const;
const pageKinds = Object.fromEntries(designParamKinds.map((k) => [k, designChoices[k]])) as { [K in DesignParamKind]: (typeof designChoices)[K] };
export const designFixValues = [...new Set<string>([...designParamValues, "tighter", "looser"])] as [string, ...string[]];
const score = z.object({ score: z.number().int().min(1).max(5), note: z.string().trim().min(2).max(80) }).strict();
export const CriticAnswerSchema = z.object({
  overall: z.string().trim().min(2).max(120),
  scores: z.object(Object.fromEntries(criticDimensions.map((d) => [d, score])) as Record<(typeof criticDimensions)[number], typeof score>).strict(),
  findings: z.array(z.object({
    issue: z.enum(criticIssues),
    targetId: z.string().max(80),
    fix: z.enum(criticFixes),
    why: z.string().trim().min(2).max(80),
  }).strict()).max(6),
  advice: z.array(z.object({
    kind: z.enum(adviceKinds),
    change: z.string().trim().min(2).max(100),
  }).strict()).max(6),
  // Design changes from a fixed vocabulary, each tied to a problem; trusted code turns them into
  // semantic patches (designPatch.ts). Optional for answers saved before it existed.
  designFixes: z.array(z.object({
    issue: z.enum(criticIssues),
    kind: z.enum(designFixKinds),
    targetId: z.string().max(80),
    value: z.enum(designFixValues),
    why: z.string().trim().min(2).max(80),
  }).strict()).max(6).optional(),
}).strict();
export type CriticAnswer = z.infer<typeof CriticAnswerSchema>;
/** What the model is asked for: strict structured output needs every key, so designFixes is required there (it may be empty). */
export const criticRequestJSONSchema = z.toJSONSchema(CriticAnswerSchema.extend({ designFixes: CriticAnswerSchema.shape.designFixes.unwrap() }), { target: "draft-7" });

const jpegUrl = z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).max(1_200_000);
export const CriticRequestSchema = z.object({
  requestId: z.string().uuid(),
  // The page as drawn at the width on screen; a phone picture may be added.
  image: jpegUrl,
  mobile: jpegUrl.optional(),
  page: z.unknown(),
  // What the author chose from real websites (brief.inspiration), to judge fidelity.
  references: InspirationHintsSchema.optional(),
  // The owner's reference pictures as read before (taste.ts), to judge fidelity to them too.
  aesthetic: TasteSchema.optional(),
}).strict();

/** The AI pass also returns scores and advice; advice that no patch can express is kept as advice. */
export type AiCriticResult = CriticResult & {
  scores: CriticAnswer["scores"];
  advice: { kind: (typeof adviceKinds)[number]; change: string; applied: false; reason: string }[];
};
const adviceLimit: Record<(typeof adviceKinds)[number], string> = {
  "photo-treatment": "照片的色調要你自己調整",
  "type-system": "字體要在品牌設定裡自己換",
  composition: "整頁構圖要你自己調整",
  "color-palette": "配色只能整套換主題，細部要在品牌設定裡調",
  "brand-mark": "品牌字標要你自己調整",
  "mobile-layout": "手機版的排法要你自己調整",
  content: "文字內容要你自己確認，AI 不會直接改寫",
  other: "這一項要你自己調整",
};

export const issueTitle: Record<(typeof criticIssues)[number], string> = {
  crowded: "太擠", "too-sparse": "太鬆", "line-too-long": "一行太長", "flat-rhythm": "段落節奏太平",
  "weak-contrast": "對比不夠", misaligned: "沒有對齊", "weak-focus": "第一眼沒有重點", "action-hidden": "行動按鈕不明顯",
  "weak-brand": "品牌個性不足", "generic-ai-look": "像制式 AI 網站", "photo-texture-lost": "照片質感被破壞", "type-quality": "中文排版不夠精緻", "reference-drift": "和選定的風格不一致",
};

// Spacing the critic may set, in pixels (desktop; the phone scales it).
const SPACE = { section: { tighter: 56, looser: 140 }, inner: { tighter: 8, looser: 32 } } as const;
type Made = { patch: Patch; probe: FixProbe } | null;
const style = (n: PageNode, payload: Record<string, string>): Made =>
  Object.entries(payload).some(([k, v]) => (n.style as Record<string, string>)[k] !== v) ? { patch: { operation: "set-style", targetId: n.id, payload } as Patch, probe: { kind: "drawn", targetId: n.id } } : null;
const space = (n: PageNode, key: "padBlock" | "gap", px: number): Made =>
  n.space?.[key] === px ? null : { patch: { operation: "set-space", targetId: n.id, payload: { [key]: px } } as Patch, probe: { kind: "space", targetId: n.id, prop: key === "padBlock" ? "padding-block" : "row-gap", px } };
const fixPatch: Record<Exclude<(typeof criticFixes)[number], "none">, (n: PageNode) => Made> = {
  // Spacing goes through set-space (pixels in the design-patch layer), which the theme cannot override.
  "more-gap": (n) => space(n, "gap", SPACE.inner.looser),
  "less-gap": (n) => space(n, "gap", SPACE.inner.tighter),
  "more-padding": (n) => (n.type === "section" ? space(n, "padBlock", SPACE.section.looser) : null),
  "less-padding": (n) => (n.type === "section" ? space(n, "padBlock", SPACE.section.tighter) : null),
  "narrow-text": (n) => (n.type === "paragraph" || n.type === "stack" ? style(n, { width: "narrow" }) : null),
  "change-tone": (n) => style(n, { tone: n.style.tone === "soft" ? "plain" : "soft" }),
  "accent-tone": (n) => (n.type === "button" || n.type === "section" ? style(n, { tone: "accent" }) : null),
  "align-start": (n) => style(n, { align: "start" }),
  "align-center": (n) => style(n, { align: "center" }),
};
// Which fixes can address which problem, on which kind of part. Spacing between sections is the
// section's padding; a card's inner gap cannot fix it.
type Fix = (typeof criticFixes)[number];
const isSection = (n: PageNode) => n.type === "section";
const fixFits: Partial<Record<(typeof criticIssues)[number], (fix: Fix, n: PageNode) => boolean>> = {
  "flat-rhythm": (fix, n) => isSection(n) && ["change-tone", "less-padding", "more-padding"].includes(fix),
  "too-sparse": (fix, n) => (fix === "less-padding" && isSection(n)) || (fix === "less-gap" && n.type !== "paragraph"),
  crowded: (fix, n) => (fix === "more-padding" && isSection(n)) || (fix === "more-gap" && n.type !== "paragraph"),
  "line-too-long": (fix) => fix === "narrow-text",
  "weak-contrast": (fix) => fix === "accent-tone" || fix === "change-tone",
  misaligned: (fix) => fix === "align-start" || fix === "align-center",
  "action-hidden": (fix, n) => fix === "accent-tone" && n.type === "button",
  "weak-focus": (fix, n) => isSection(n) && (fix === "change-tone" || fix === "more-padding"),
};
const rootAttr: Partial<Record<(typeof designFixKinds)[number], string>> = { crop: "data-ad-crop", scale: "data-ad-scale", mobile: "data-ad-mobile", ornament: "data-ad-ornament", rhythm: "data-ad-rhythm", mark: "data-ad-mark", hero: "data-hero", gallery: "data-gallery", features: "data-features" };

/** One design fix as a semantic patch and the check that it addressed the problem. */
function designFixPatch(page: PageSpec, f: NonNullable<CriticAnswer["designFixes"]>[number], node: PageNode | undefined): Made {
  const anchor = page.sections[0];
  if (!anchor) return null;
  if (f.kind === "section-space" || f.kind === "inner-space") {
    if (!node || (f.value !== "tighter" && f.value !== "looser")) return null;
    return f.kind === "section-space" ? (node.type === "section" ? space(node, "padBlock", SPACE.section[f.value]) : null) : space(node, "gap", SPACE.inner[f.value]);
  }
  const allowed = pageKinds[f.kind] as readonly string[];
  if (!allowed.includes(f.value)) return null;
  // The author asked to keep the draft's composition: arrangements of the hero, gallery or
  // features are not the critic's to change (on a kept layout they also crop pictures on phones).
  if ((page.layoutFreedom === "keep" || page.layoutFreedom === "exact") && (f.kind === "hero" || f.kind === "gallery" || f.kind === "features")) return null;
  const payload = paramPayload(f.kind, f.value);
  if ((payload.art || payload.detail) && !page.artDirection) return null;
  const probe: FixProbe = f.kind === "photo" ? { kind: "photo", treatment: f.value } : f.kind === "typeSystem" ? { kind: "font", serif: f.value === "editorial-serif" } : { kind: "root", attr: rootAttr[f.kind]!, value: f.value };
  return { patch: { operation: "set-design", targetId: anchor.id, payload } as Patch, probe };
}

/** The parts the model may point at: sections and their direct content, by id, with a few words. */
export function criticOutline(page: PageSpec) {
  const out: { id: string; kind: string; text?: string }[] = [];
  const walk = (n: PageNode, depth: number) => {
    if (out.length >= 80) return;
    out.push({ id: n.id, kind: n.role ? `${n.type}:${n.role}` : n.type, ...(n.content ? { text: n.content.slice(0, 24) } : {}) });
    if (depth < 3) n.children?.forEach((c) => walk(c, depth + 1));
  };
  page.sections.forEach((s) => walk(s, 0));
  return out;
}

/** Turns the model's choices into findings, each with its own semantic patches and check. */
export function criticResultFrom(page: PageSpec, answer: CriticAnswer): AiCriticResult {
  const nodes = new Map<string, PageNode>(), sectionOf = new Map<string, PageNode>();
  allSections(page).forEach((s) => { const mark = (n: PageNode) => { nodes.set(n.id, n); sectionOf.set(n.id, s); n.children?.forEach(mark); }; mark(s); });
  const locked = (id: string) => !!sectionOf.get(id)?.lock;
  // Which elements sit on a page view drawn from the draft's placement.
  const keptIds = new Set([{ sections: page.sections, draftLayout: page.draftLayout }, ...(page.subpages ?? [])].filter((v) => v.draftLayout).flatMap((v) => v.sections.flatMap(function all(n: PageNode): string[] { return [n.id, ...(n.children ?? []).flatMap(all)]; })));
  const keptView = (id: string) => keptIds.has(id);
  const findings: CriticFinding[] = [];
  const seen = new Set<string>();
  const push = (id: string, title: string, why: string, targetId: string | undefined, made: Made) => {
    if (seen.has(id)) return;
    seen.add(id);
    findings.push({ id, title, why, ...(targetId ? { targetId } : {}), fixed: !!made, ...(made ? { patches: [made.patch], probe: made.probe } : {}) });
  };
  // Spacing already set on purpose (the owner's 「增加上下留白」, the spacing slider or an earlier
  // fix) is not changed again automatically: 2026-12-01 the critic tightened a gallery right after
  // the owner asked for more room. It is still reported, with how to change it by hand.
  const chosen = " （這裡的間距是指定過的，沒有自動改；要改請用「間距與寬度」）";
  const spaceKey = (fix: string) => (/padding|section-space/.test(fix) ? "padBlock" : /gap|inner-space/.test(fix) ? "gap" : null);
  const isChosen = (n: PageNode | undefined, fix: string) => { const k = spaceKey(fix); return !!n && !!k && n.space?.[k] !== undefined; };
  // A page that keeps the draft's composition places every element itself: section spacing does not
  // move anything there (2026-12-01: 「套用了，但沒有改善」 on 林小晴作品集), so it is advice, not a fix.
  const kept = (n: PageNode | undefined, fix: string) => !!spaceKey(fix) && !!n && keptView(n.id);
  const keptNote = " （這個網站保留草稿構圖，沒有自動改；可以用註解或「間距與寬度」調整這一區）";
  for (const f of answer.findings) {
    const n = nodes.get(f.targetId);
    if (!n) continue;
    // A fix is applied only when it can address the problem it is for, on that kind of part.
    const fits = f.fix !== "none" && (fixFits[f.issue]?.(f.fix, n) ?? false);
    const keep = fits && isChosen(n, f.fix), still = fits && kept(n, f.fix);
    const made = !fits || keep || still || locked(n.id) ? null : fixPatch[f.fix as Exclude<typeof f.fix, "none">](n);
    push("ai:" + f.issue + ":" + n.id, issueTitle[f.issue], f.why + (f.fix !== "none" && !fits ? "（建議的修法對不上這個問題，沒有套用）" : still ? keptNote : keep ? chosen : ""), n.id, made);
  }
  for (const f of answer.designFixes ?? []) {
    const n = nodes.get(f.targetId);
    if (n && locked(n.id)) { push(`ai:${f.issue}:${f.kind}:${n.id}`, issueTitle[f.issue], f.why, n.id, null); continue; }
    if (kept(n, f.kind)) { push(`ai:${f.issue}:${f.kind}:${f.value}`, issueTitle[f.issue], f.why + keptNote, n?.id, null); continue; }
    if (isChosen(n, f.kind)) { push(`ai:${f.issue}:${f.kind}:${f.value}`, issueTitle[f.issue], f.why + chosen, n?.id, null); continue; }
    push(`ai:${f.issue}:${f.kind}:${f.value}`, issueTitle[f.issue], f.why, n?.id, designFixPatch(page, f, n));
  }
  return {
    findings, patches: findings.flatMap((f) => f.patches ?? []), scores: answer.scores,
    advice: answer.advice.map((a) => ({ ...a, applied: false as const, reason: adviceLimit[a.kind] })),
  };
}
