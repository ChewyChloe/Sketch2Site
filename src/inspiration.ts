import { z } from "zod";
import { classifyEvidence, evidenceTypes, evidenceWeight, sourceOf, type EvidenceType } from "./designSources";
import { LookSchema } from "./screenshotLook";
import { designParamKinds, designParamValues, validParam, type DesignParamKind } from "./designPatch";

// Web inspiration: real search, real screenshots, real analysis. Shared by the server (which
// talks to the AI and the capture service) and the browser (which shows the moodboard).
// Method adapted from MengTo/Skills (MIT): daily-ui-inspiration-capture (dedupe by normalized
// title and URL, pattern / why / interaction notes per reference) and stitched-full-page-capture
// (warm the page, settle each viewport ~2 s, stitch, reject blank captures).
// Nothing here is a fixed or invented result: a case is kept only when its address was cited by
// the search tool, and its analysis comes from a screenshot actually taken of that page.

export const inspirationDimensions = ["artDirection", "composition", "type", "color", "space", "imageRatio", "rhythm", "ornament", "components", "interaction"] as const;
export type InspirationDimension = (typeof inspirationDimensions)[number];
export const inspirationDimensionLabels: Record<InspirationDimension, string> = {
  artDirection: "整體藝術方向", composition: "構圖", type: "字體", color: "配色", space: "留白", imageRatio: "圖片處理",
  rhythm: "視覺節奏", ornament: "裝飾語言", components: "元件", interaction: "動畫與互動",
};

export const qualityDimensions = ["composition", "focal", "typography", "imagery", "whitespace", "colorMaterial", "brand", "rhythm", "interaction", "mobile"] as const;
export const qualityLabels: Record<(typeof qualityDimensions)[number], string> = {
  composition: "構圖原創", focal: "視覺重心", typography: "字體排版", imagery: "圖片運用", whitespace: "留白", colorMaterial: "色彩材質",
  brand: "品牌辨識", rhythm: "跨區節奏", interaction: "互動服務概念", mobile: "手機版設計",
};

/** What the author asks for (no page text, no pictures): becomes the search keywords. */
export const InspirationQuerySchema = z.object({
  purpose: z.string().trim().max(20),
  audience: z.string().trim().max(20),
  mood: z.string().trim().max(20),
  note: z.string().trim().max(100).optional(),
  // Words the author wants avoided in the results (e.g. a style they dislike).
  avoid: z.array(z.string().trim().min(1).max(20)).max(5).optional(),
  // What the draft already holds, in a few words (no page text), and the brand's character.
  content: z.string().trim().max(120).optional(),
  personality: z.string().trim().max(40).optional(),
  // The composition problem to solve, e.g. "only one photo, long text".
  problem: z.string().trim().max(80).optional(),
  // Learned preferences (preferences.ts) and the dimensions the author wants to learn about.
  taste: z.array(z.string().trim().max(40)).max(4).optional(),
  focus: z.array(z.enum(inspirationDimensions)).max(4).optional(),
  // Design sources the author prefers (designSources.ts ids).
  sources: z.array(z.string().max(20)).max(6).optional(),
}).strict();
export type InspirationQuery = z.infer<typeof InspirationQuerySchema>;

/** The model's answer to the search step. Every url must also be cited by the search tool. */
export const SearchAnswerSchema = z.object({
  keywords: z.array(z.string().min(2).max(60)).min(1).max(8),
  cases: z.array(z.object({
    url: z.string().max(300),
    title: z.string().max(80),
    why: z.string().max(80),
    // What the cited page is, and the real site it shows when it is a gallery entry or case study.
    evidence: z.enum(evidenceTypes),
    workUrl: z.string().max(300).nullable(),
    angle: z.enum(["same-industry", "cross-industry"]),
  }).strict()).max(10),
}).strict();
export type FoundCase = { url: string; title: string; why: string; host: string; evidence?: EvidenceType; workUrl?: string; angle?: "same-industry" | "cross-industry"; sourceId?: string; stages?: { discovered: boolean; original: boolean; captured: boolean; analysed: boolean } };

const normTitle = (t: string) => t.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "").slice(0, 40);
/** https only, no credentials, no private or local hosts, no fragments. */
export function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    const h = u.hostname.toLowerCase();
    if (!h.includes(".") || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(h) || /\.(local|internal|lan|test|invalid)$/.test(h) || /^\[|^\d+\.\d+\.\d+\.\d+$/.test(h)) return null;
    u.hash = "";
    return u;
  } catch {
    return null;
  }
}
const key = (u: URL) => (u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "")).toLowerCase();

/**
 * Keeps only cases whose address the search tool actually cited, removes duplicates (same
 * normalized title, same page, or same site) and anything seen before (earlier boards).
 */
export function verifiedCases(answer: z.infer<typeof SearchAnswerSchema>, citedUrls: readonly string[], seen: readonly string[] = []): FoundCase[] {
  const cited = new Set(citedUrls.map((c) => safeUrl(c)).filter((u): u is URL => !!u).map(key));
  const citedHosts = new Set(citedUrls.map((c) => safeUrl(c)?.hostname.replace(/^www\./, "")).filter(Boolean));
  const seenKeys = new Set(seen.map((s) => { const u = safeUrl(s); return u ? key(u) : s; }));
  const out: FoundCase[] = [], titles = new Set<string>(), hosts = new Set<string>();
  for (const c of answer.cases) {
    const u = safeUrl(c.url);
    if (!u) continue;
    const host = u.hostname.replace(/^www\./, "");
    // The page itself was cited, or (for a site's home page) the site was cited.
    if (!cited.has(key(u)) && !(u.pathname === "/" && citedHosts.has(host))) continue;
    if (seenKeys.has(key(u)) || hosts.has(host) || titles.has(normTitle(c.title))) continue;
    hosts.add(host); titles.add(normTitle(c.title));
    // The evidence type is checked against the address; the work address only counts when the
    // search tool cited it as well (otherwise the server resolves it from the cited page).
    const evidence = classifyEvidence(u.toString()) === "work-site" ? (c.evidence === "studio-site" ? "studio-site" : "work-site") : classifyEvidence(u.toString());
    const work = c.workUrl ? safeUrl(c.workUrl) : null;
    const workOk = work && cited.has(key(work)) && work.hostname !== u.hostname ? work.toString() : undefined;
    out.push({ url: u.toString(), title: c.title.trim(), why: c.why.trim(), host, evidence, angle: c.angle, sourceId: sourceOf(u.toString())?.id, ...(workOk ? { workUrl: workOk } : {}) });
  }
  return out.slice(0, 10);
}

/**
 * Order for capture and review: stronger evidence first (a real site beats a case study), then
 * the source's own rank, the author's preferred sources, and a mix of same- and cross-industry.
 */
export function rankCases(cases: readonly FoundCase[], preferred: readonly string[] = []): FoundCase[] {
  const score = (c: FoundCase) => evidenceWeight[c.workUrl ? "work-site" : c.evidence ?? "article"] * 10
    + (c.sourceId && preferred.includes(c.sourceId) ? 8 : 0) + (sourceOf(c.url)?.weight ?? 5);
  const sorted = [...cases].filter((c) => (c.evidence ?? "work-site") !== "article" || c.workUrl).sort((a, b) => score(b) - score(a));
  // Keep at least one cross-industry case near the top when there is one.
  const cross = sorted.findIndex((c) => c.angle === "cross-industry");
  if (cross > 2) sorted.splice(2, 0, ...sorted.splice(cross, 1));
  return sorted;
}

/** robots.txt: capture only when the page is not disallowed for every agent. */
export function robotsAllows(robots: string, path: string, tiers: readonly (readonly string[])[] = AGENT_TIERS) {
  // Groups (one or more User-agent lines, then rules). The most specific tier present decides;
  // within it the longest matching rule wins, Allow on a tie.
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim(); if (!line) continue;
    const [k, ...rest] = line.split(":"); const key = k.trim().toLowerCase(), v = rest.join(":").trim();
    if (key === "user-agent") { if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); }
    else if ((key === "allow" || key === "disallow") && cur) cur.rules.push({ allow: key === "allow", path: v });
  }
  for (const tier of tiers) {
    const hit = groups.filter((g) => g.agents.some((a) => tier.includes(a)));
    if (!hit.length) continue;
    let best: { len: number; allow: boolean } | null = null;
    for (const r of hit.flatMap((g) => g.rules)) {
      if (!r.path) continue;
      const pat = r.path.replace(/\*$/, "");
      if (path.startsWith(pat) && (!best || pat.length > best.len || (pat.length === best.len && r.allow))) best = { len: pat.length, allow: r.allow };
    }
    return !best || best.allow;
  }
  return true;
}
/**
 * Which robots.txt groups apply to Sketch2Site's capture: screenshots go to OpenAI for analysis
 * the author asked for, so a group for OpenAI's user agent (ChatGPT-User) decides first, then
 * OpenAI's crawlers (a site that bars them is skipped), then the general group.
 */
export const AGENT_TIERS = [["chatgpt-user"], ["gptbot", "oai-searchbot"], ["*"]] as const;

/** What the AI reads from one screenshot: fixed choices only (no text, logos or people). */
export const CaseAnalysisSchema = z.object({
  n: z.number().int().min(1).max(8),
  relevance: z.number().int().min(0).max(3),
  composition: z.enum(["split-image-right", "split-image-left", "full-bleed-hero", "type-led", "grid-index", "editorial-column", "centered-stack"]),
  focal: z.enum(["photo", "headline", "product", "pattern", "number"]),
  typeFamily: z.enum(["serif", "sans", "mono", "mixed"]),
  typeScale: z.enum(["modest", "large", "huge"]),
  space: z.enum(["airy", "balanced", "dense"]),
  colorMode: z.enum(["mono", "duo", "multi"]),
  lightness: z.enum(["light", "dark"]),
  imageRatio: z.enum(["wide", "landscape", "square", "portrait", "none"]),
  interaction: z.array(z.enum(["sticky-nav", "reveal-on-scroll", "marquee", "hover-zoom", "carousel", "parallax", "none-visible"])).max(4),
  pattern: z.string().max(60),
  // Design quality, judged on its own (not relevance). Subjective: a filter, never a fact.
  quality: z.object(Object.fromEntries(qualityDimensions.map((d) => [d, z.number().int().min(1).max(5)])) as Record<(typeof qualityDimensions)[number], z.ZodNumber>).strict().optional(),
  // Why it works, when to use it and when not, and the renderer setting that expresses it (or null: a gap).
  principles: z.array(z.object({
    text: z.string().trim().min(2).max(60),
    why: z.string().trim().max(80),
    when: z.string().trim().max(50),
    whenNot: z.string().trim().max(50),
    dimension: z.enum(inspirationDimensions),
    param: z.object({ kind: z.enum(designParamKinds), value: z.enum(designParamValues) }).strict().nullable(),
  }).strict()).max(3).optional(),
}).strict();
export type CaseAnalysis = z.infer<typeof CaseAnalysisSchema>;
export const AnalysisAnswerSchema = z.object({ cases: z.array(CaseAnalysisSchema).max(8) }).strict();

/** The author's say over each case: like, exclude, and which dimensions to take from it. */
export type CaseChoice = { like?: boolean; exclude?: boolean; dims?: InspirationDimension[] };

/** The 3 to 5 most relevant analysed cases (relevance, then liked first). */
export function pickBoard(analyses: readonly CaseAnalysis[], choices: Record<number, CaseChoice> = {}) {
  return [...analyses]
    .filter((a) => !choices[a.n]?.exclude && a.relevance > 0)
    .sort((a, b) => (choices[b.n]?.like ? 1 : 0) - (choices[a.n]?.like ? 1 : 0) || b.relevance - a.relevance)
    .slice(0, 5);
}

/**
 * What the board teaches the generation, per dimension: each value is the one most cases
 * share, weighted by relevance (a liked case counts double). A case only votes in the
 * dimensions the author kept for it; excluded cases never vote.
 */
export const InspirationHintsSchema = z.object({
  composition: CaseAnalysisSchema.shape.composition.optional(),
  focal: CaseAnalysisSchema.shape.focal.optional(),
  typeFamily: CaseAnalysisSchema.shape.typeFamily.optional(),
  typeScale: CaseAnalysisSchema.shape.typeScale.optional(),
  space: CaseAnalysisSchema.shape.space.optional(),
  colorMode: CaseAnalysisSchema.shape.colorMode.optional(),
  lightness: CaseAnalysisSchema.shape.lightness.optional(),
  imageRatio: CaseAnalysisSchema.shape.imageRatio.optional(),
  interaction: z.array(CaseAnalysisSchema.shape.interaction.element).max(3).optional(),
  patterns: z.array(z.string().max(60)).max(5).optional(),
  sources: z.array(z.string().max(80)).max(5).optional(),
  // Renderer settings the board agrees on (kind, value), only from dimensions the author kept.
  params: z.array(z.object({ kind: z.enum(designParamKinds), value: z.enum(designParamValues) }).strict()).max(8).optional(),
  principles: z.array(z.object({ text: z.string().max(60), when: z.string().max(50), whenNot: z.string().max(50), source: z.string().max(80) }).strict()).max(5).optional(),
  // Colours and type read from the studied sites' rendered pages (observedLines).
  observed: z.array(z.string().max(120)).max(5).optional(),
}).strict();
export type InspirationHints = z.infer<typeof InspirationHintsSchema>;
const dimsOf: Record<InspirationDimension, (keyof CaseAnalysis)[]> = {
  artDirection: ["composition", "focal", "typeFamily", "space", "colorMode", "lightness"], composition: ["composition", "focal"], type: ["typeFamily", "typeScale"],
  color: ["colorMode", "lightness"], space: ["space"], imageRatio: ["imageRatio"], rhythm: [], ornament: [], components: [], interaction: ["interaction"],
};
// Which reference dimension a renderer setting belongs to (a case teaches it only when kept).
const paramDim: Record<DesignParamKind, InspirationDimension> = {
  photo: "imageRatio", crop: "imageRatio", scale: "type", typeSystem: "type", mobile: "composition", hero: "composition",
  gallery: "components", features: "components", ornament: "ornament", mark: "ornament", rhythm: "rhythm",
};
export function hintsFrom(board: readonly CaseAnalysis[], choices: Record<number, CaseChoice> = {}, hosts: Record<number, string> = {}): InspirationHints {
  const votes = new Map<string, Map<string, number>>();
  const add = (field: string, value: string, w: number) => { const m = votes.get(field) ?? new Map(); m.set(value, (m.get(value) ?? 0) + w); votes.set(field, m); };
  for (const a of board) {
    const c = choices[a.n] ?? {};
    if (c.exclude) continue;
    const w = a.relevance * (c.like ? 2 : 1);
    const dims = c.dims?.length ? c.dims : inspirationDimensions;
    // Each field votes once per case, however many kept dimensions include it.
    for (const f of new Set(dims.flatMap((d) => dimsOf[d]))) {
      const v = a[f];
      if (Array.isArray(v)) (v as string[]).filter((x) => x !== "none-visible").forEach((x) => add(f, x, w));
      else if (v !== "none") add(f, String(v), w);
    }
  }
  const top = (f: string) => { const m = votes.get(f); return m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined; };
  const hints: Record<string, unknown> = {};
  for (const f of ["composition", "focal", "typeFamily", "typeScale", "space", "colorMode", "lightness", "imageRatio"]) { const v = top(f); if (v) hints[f] = v; }
  const inter = votes.get("interaction");
  if (inter) hints.interaction = [...inter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
  const used = board.filter((a) => !choices[a.n]?.exclude);
  if (used.length) {
    hints.patterns = used.map((a) => a.pattern).filter(Boolean).slice(0, 5);
    hints.sources = used.map((a) => hosts[a.n]).filter(Boolean).slice(0, 5);
  }
  // Settings: one value per kind, by weighted vote, only from principles in kept dimensions
  // (a case liked for its type does not decide the composition).
  const params = new Map<string, Map<string, number>>();
  const principles: { text: string; when: string; whenNot: string; source: string; w: number }[] = [];
  for (const a of used) {
    const c = choices[a.n] ?? {};
    const keep = new Set(c.dims?.length ? c.dims : inspirationDimensions);
    const w = a.relevance * (c.like ? 2 : 1);
    for (const p of a.principles ?? []) {
      if (!keep.has(p.dimension)) continue;
      principles.push({ text: p.text, when: p.when, whenNot: p.whenNot, source: hosts[a.n] ?? "", w });
      if (p.param && validParam(p.param.kind, p.param.value) && keep.has(paramDim[p.param.kind])) {
        const m = params.get(p.param.kind) ?? new Map(); m.set(p.param.value, (m.get(p.param.value) ?? 0) + w); params.set(p.param.kind, m);
      }
    }
  }
  if (params.size) hints.params = [...params.entries()].map(([kind, m]) => ({ kind, value: [...m.entries()].sort((x, y) => y[1] - x[1])[0][0] })).slice(0, 8);
  if (principles.length) hints.principles = principles.sort((x, y) => y.w - x.w).slice(0, 5).map(({ w: _w, ...p }) => p);
  return InspirationHintsSchema.parse(hints);
}

// Requests to the server (local api.ts and the Pages function check the same shapes).
export const InspirationSearchRequestSchema = z.object({
  requestId: z.string().uuid(),
  query: InspirationQuerySchema,
  seen: z.array(z.string().max(300)).max(40).default([]),
}).strict();
/** Case discovery without AI (server/caseDiscovery.ts): the owner's words and the galleries to read. */
export const DiscoverRequestSchema = z.object({ words: z.string().trim().min(1).max(60), sources: z.array(z.enum(["muuuuu", "awwwards", "io3000", "responsive-jp"])).min(1).max(4) }).strict();
export const InspirationCaptureRequestSchema = z.object({ urls: z.array(z.string().url().max(300)).min(1).max(6) }).strict();
export const InspirationAnalyseRequestSchema = z.object({
  requestId: z.string().uuid(),
  owner: InspirationQuerySchema,
  // Up to four cases, each as the desktop picture and (optionally) the phone picture.
  images: z.array(z.object({ n: z.number().int().min(1).max(8), view: z.enum(["desktop", "phone"]).default("desktop"), jpeg: z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).max(450_000) }).strict()).min(1).max(8),
  // What was seen moving while the page was scrolled and hovered (capture, not the model).
  observed: z.array(z.object({ n: z.number().int().min(1).max(8), cues: z.array(z.enum(["sticky-nav", "reveal-on-scroll", "marquee", "hover-zoom", "carousel", "parallax"])).max(6) }).strict()).max(8).optional(),
}).strict();

// ---- The board kept with the project (2026-11-29) ----
const httpsUrl = z.string().max(300).url().refine((u) => /^https:\/\//.test(u));
const studyRef = z.string().regex(/^\/study\/[0-9a-f]{64}\.jpg$/);
const clip = (n: number) => z.string().transform((v) => v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n));
export const FoundCaseSchema = z.object({
  url: httpsUrl, title: clip(120), why: clip(80), host: z.string().max(253),
  evidence: z.enum(evidenceTypes).optional(), workUrl: httpsUrl.optional(), angle: z.enum(["same-industry", "cross-industry"]).optional(), sourceId: z.string().max(40).optional(),
  // How the case was found: which stage reached it (discovery page, original site, screenshot, analysis).
  stages: z.object({ discovered: z.boolean(), original: z.boolean(), captured: z.boolean(), analysed: z.boolean() }).strict().optional(),
}).strict();
/** Motion seen while capturing (server/inspirationCapture.ts), as the board's interaction cues. */
export const MotionObservedSchema = z.object({ stickyHeader: z.boolean(), revealOnScroll: z.number().int().min(0).max(1000), loops: z.number().int().min(0).max(1000), parallax: z.boolean(), hoverZoom: z.boolean(), carousel: z.boolean() }).strict();
export type MotionObserved = z.infer<typeof MotionObservedSchema>;
export function cuesFromMotion(m?: MotionObserved): ("sticky-nav" | "reveal-on-scroll" | "marquee" | "hover-zoom" | "carousel" | "parallax")[] {
  if (!m) return [];
  return [...(m.revealOnScroll >= 3 ? ["reveal-on-scroll" as const] : []), ...(m.parallax ? ["parallax" as const] : []), ...(m.hoverZoom ? ["hover-zoom" as const] : []), ...(m.carousel ? ["carousel" as const] : []), ...(m.loops > 0 ? ["marquee" as const] : []), ...(m.stickyHeader ? ["sticky-nav" as const] : [])];
}
// What the rendered page itself says about its design (2026-12-05, after stitch-skills'
// extract-design-md): colours, fonts and corner rounding read from computed styles while the page
// is captured. Measured, never guessed: a value the page did not show is left out. Only colours,
// fixed font kinds and numbers leave the captured page; none of its text does.
const observedHex = z.string().regex(/^#[0-9a-f]{6}$/);
const observedFont = z.enum(["sans", "serif", "rounded", "mono"]);
export const StyleObservedSchema = z.object({
  paper: observedHex, ink: observedHex, accent: observedHex,
  headingFont: observedFont, bodyFont: observedFont,
  headingWeight: z.number().int().min(100).max(900), radius: z.number().int().min(0).max(999),
}).partial().strict();
export type StyleObserved = z.infer<typeof StyleObservedSchema>;
/** Keeps what a probe returned only when every value has the expected form; else nothing. */
export function cleanStyle(raw: unknown): StyleObserved | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const parsed = StyleObservedSchema.safeParse(Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== undefined)));
  return parsed.success && Object.keys(parsed.data).length ? parsed.data : undefined;
}
/** One line per studied site for the generation request, built only from checked values. */
export function observedLines(shots: readonly { style?: StyleObserved }[], hosts: Record<number, string>, excluded: (n: number) => boolean = () => false): string[] {
  return shots.flatMap((x, i) => {
    const st = x.style, host = hosts[i + 1];
    if (!st || !host || excluded(i + 1)) return [];
    const parts = [st.paper ? `paper ${st.paper}` : "", st.ink ? `ink ${st.ink}` : "", st.accent ? `accent ${st.accent}` : "", st.headingFont ? `heading ${st.headingFont}${st.headingWeight ? " " + st.headingWeight : ""}` : "", st.bodyFont ? `body ${st.bodyFont}` : "", st.radius !== undefined ? `radius ${st.radius}px` : ""].filter(Boolean);
    return parts.length ? [`${host}: ${parts.join(", ")}`.slice(0, 120)] : [];
  }).slice(0, 5);
}
export const BoardShotSchema = z.object({
  url: httpsUrl, shot: studyRef.optional(), phone: studyRef.optional(),
  skipped: z.enum(["robots", "unreachable", "blank", "unsafe", "timeout", "not-configured", "limit"]).optional(),
  evidence: z.enum(evidenceTypes).optional(), capturedUrl: httpsUrl.optional(),
  motion: MotionObservedSchema.optional(),
  style: StyleObservedSchema.optional(),
}).strict();
export const CaseChoiceSchema = z.object({ like: z.boolean().optional(), exclude: z.boolean().optional(), dims: z.array(z.enum(inspirationDimensions)).max(10).optional() }).strict();
export const InspirationBoardSchema = z.object({
  id: z.string().uuid(),
  keywords: z.array(clip(60)).max(10),
  cases: z.array(FoundCaseSchema).max(8),
  shots: z.array(BoardShotSchema).max(8),
  analyses: z.array(CaseAnalysisSchema).max(8),
  // Measured from the screenshots without AI (screenshotLook.ts).
  looks: z.array(LookSchema).max(8).optional(),
  choices: z.record(z.string().regex(/^[1-8]$/), CaseChoiceSchema),
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
}).strict();
export type InspirationBoard = z.infer<typeof InspirationBoardSchema>;
/** Choices keyed by case number, as the board stores them. */
export const choicesOf = (b: InspirationBoard): Record<number, CaseChoice> => Object.fromEntries(Object.entries(b.choices).map(([k, v]) => [Number(k), v]));
