import { createDemoCandidate, type CandidateResult } from "./demo";
import { GenerationError, prepareIntent } from "./generation";
import { PageSchema, allSections, navChrome, type PageNode, type PageSpec } from "./pageSpec";
import { pageDraft, type CanvasSpec } from "./spec";
import { mergeFill } from "./smartFill";

// Multi-page sites: every page is laid out on its own with the same trusted
// pipeline, then combined. The first page's theme and typography apply to all.
export function createSiteCandidate(canvas: CanvasSpec): CandidateResult {
  const pages = canvas.metadata.pages;
  if (!pages || pages.length < 2) return createDemoCandidate(pageDraft(canvas, pages?.[0]?.id ?? null));
  const start = performance.now();
  const built = pages.map((page) => buildPage(canvas, page, (sub) => createDemoCandidate(sub)));
  return combine(canvas, built.map((b) => ({ page: b.page, spec: b.spec })), {
    requestId: crypto.randomUUID(), mode: "demo",
    usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0, latencyMs: performance.now() - start, estimatedCostUsd: 0 },
  });
}

/**
 * The same, with the AI laying out each page (one generation request per page, smart fill
 * included). The first page's theme, concept and directions lead the whole site; AI copy and
 * proposals from every page come back together in filledDraft / proposals.
 */
export async function createAiSiteCandidate(canvas: CanvasSpec, generate: (page: CanvasSpec) => Promise<CandidateResult>): Promise<CandidateResult> {
  const pages = canvas.metadata.pages!;
  // Every page is checked locally first (free), so no paid request is spent before a later page
  // turns out not to be ready (e.g. a form without its address).
  for (const page of pages) {
    try { prepareIntent(parkLinks(canvas, page).sub); }
    catch (e) {
      if (e instanceof GenerationError && !e.message.includes(page.name)) e.message = `「${page.name}」：${e.message}`;
      throw e;
    }
  }
  const start = performance.now();
  const built: { page: (typeof pages)[number]; spec: PageSpec; result: CandidateResult }[] = [];
  const localPages: string[] = [];
  for (const page of pages) {
    let result!: CandidateResult;
    const one = await buildPageAsync(canvas, page, async (sub) => {
      try { return (result = await generate(sub)); }
      catch (e) {
        // One page the AI could not do (a refused answer, a timeout, the quota) keeps the pages
        // already made: it is laid out locally instead, and the author is told which one.
        if (!(e instanceof GenerationError) || ["NOT_CONFIGURED", "UNAVAILABLE", "STALE"].includes(e.code)) throw e;
        localPages.push(page.name);
        return (result = createDemoCandidate(sub));
      }
    });
    built.push({ ...one, result });
  }
  if (localPages.length === pages.length) throw new GenerationError("INVALID_OUTPUT");
  const usage = built.reduce((u, b) => ({
    inputTokens: u.inputTokens + b.result.usage.inputTokens, outputTokens: u.outputTokens + b.result.usage.outputTokens,
    cachedInputTokens: (u.cachedInputTokens ?? 0) + (b.result.usage.cachedInputTokens ?? 0), reasoningTokens: (u.reasoningTokens ?? 0) + (b.result.usage.reasoningTokens ?? 0),
    latencyMs: performance.now() - start, estimatedCostUsd: (u.estimatedCostUsd ?? 0) + (b.result.usage.estimatedCostUsd ?? 0),
  }), { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0, latencyMs: 0, estimatedCostUsd: 0 });
  // Smart fill: every page's filled elements, merged into one draft (ids are unique across pages).
  let filledDraft: CanvasSpec | undefined;
  for (const b of built) if (b.result.filledDraft) filledDraft = mergeFill(filledDraft ?? canvas, b.result.filledDraft);
  const proposals = built.flatMap((b) => b.result.proposals ?? []).slice(0, 2);
  const home = built.find((b) => b.result.mode === "live")?.result ?? built[0].result;
  return {
    ...combine(canvas, built, { requestId: home.requestId, mode: home.mode, usage }),
    ...(home.directions ? { directions: home.directions } : {}),
    ...(filledDraft && filledDraft !== canvas ? { filledDraft } : {}),
    ...(proposals.length ? { proposals } : {}),
    ...(localPages.length ? { localPages } : {}),
  };
}

type PageEntry = NonNullable<CanvasSpec["metadata"]["pages"]>[number];
/** One page as its own draft; links to other pages are parked (not resolvable inside one page). */
function parkLinks(canvas: CanvasSpec, page: PageEntry) {
  const sub = pageDraft(canvas, page.id);
  if (!sub.nodes.length) {
    const error = new GenerationError("INVALID_INPUT");
    error.message = `頁面「${page.name}」還沒有內容，請先放入元件或刪除這一頁`;
    throw error;
  }
  const local = new Set(sub.nodes.map((n) => n.id));
  const parked = new Map<string, string>();
  const anchor = sub.nodes[0].id;
  const nodes = sub.nodes.map((n) => {
    if (n.type === "button" && n.href?.startsWith("#") && !local.has(n.href.slice(1))) {
      parked.set(n.id, n.href);
      return { ...n, href: "#" + anchor };
    }
    return n;
  });
  const restore = (n: PageNode): PageNode => ({
    ...n,
    ...(parked.has(n.id) ? { href: parked.get(n.id)! } : {}),
    ...(n.children ? { children: n.children.map(restore) } : {}),
  });
  return { sub: { ...sub, nodes }, restore };
}
function buildPage(canvas: CanvasSpec, page: PageEntry, build: (sub: CanvasSpec) => CandidateResult) {
  const { sub, restore } = parkLinks(canvas, page);
  const result = build(sub).page;
  return { page, spec: { ...result, sections: result.sections.map(restore) } as PageSpec };
}
async function buildPageAsync(canvas: CanvasSpec, page: PageEntry, build: (sub: CanvasSpec) => Promise<CandidateResult>) {
  const { sub, restore } = parkLinks(canvas, page);
  const result = (await build(sub)).page;
  return { page, spec: { ...result, sections: result.sections.map(restore) } as PageSpec };
}
function combine(canvas: CanvasSpec, built: { page: PageEntry; spec: PageSpec }[], meta: Pick<CandidateResult, "requestId" | "mode" | "usage">): CandidateResult {
  const pages = canvas.metadata.pages!;
  const [home, ...rest] = built;
  const site = PageSchema.parse({
    ...home.spec,
    chrome: { ...navChrome(canvas.metadata.nav, true), footer: true },
    home: { id: home.page.id, title: home.page.name },
    subpages: rest.map(({ page, spec }) => ({
      id: page.id,
      title: page.name,
      sections: spec.sections,
      ...(spec.draftLayout ? { draftLayout: spec.draftLayout } : {}),
    })),
  });
  if (allSections(site).length < pages.length) throw new GenerationError("INVALID_OUTPUT");
  // AI notes (picture briefs, pending facts) and picture credits of every page, not only the first.
  const aiContent = Object.assign({}, ...built.map((b) => b.spec.aiContent ?? {}));
  const credits = Object.assign({}, ...built.map((b) => b.spec.credits ?? {}));
  return { ...meta, page: PageSchema.parse({ ...site, ...(Object.keys(aiContent).length ? { aiContent } : {}), ...(Object.keys(credits).length ? { credits } : {}) }) };
}
