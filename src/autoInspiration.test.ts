import { describe, expect, it } from "vitest";
import { gatherInspiration, onlyInspirationChanged, ownerSources, type InspirationSteps } from "./autoInspiration";
import { InspirationBoardSchema, InspirationHintsSchema, type CaseAnalysis } from "./inspiration";

const analysis = (n: number): CaseAnalysis => ({
  n, relevance: 3, composition: "split-image-right", focal: "photo", typeFamily: "serif", typeScale: "large", space: "airy",
  colorMode: "duo", lightness: "light", imageRatio: "landscape", interaction: ["reveal-on-scroll"], pattern: "書架照片配大字標題",
} as CaseAnalysis);
const steps = (over: Partial<InspirationSteps> = {}): InspirationSteps & { asked: unknown[] } => {
  const asked: unknown[] = [];
  return {
    asked,
    search: async (q) => { asked.push(q); return { keywords: ["二手書", "圖書館"], cases: [{ url: "https://bookshop.example/", title: "Bookshop", why: "書店", host: "bookshop.example" }, { url: "https://library.example/", title: "Library", why: "圖書館", host: "library.example" }] }; },
    capture: async (urls) => ({ shots: urls.map((url, i) => ({ url, jpeg: "data:image/jpeg;base64,AAAA", ...(i === 0 ? { motion: { stickyHeader: true, revealOnScroll: 4, loops: 0, parallax: true, hoverZoom: false, carousel: false } } : {}) })) }),
    analyse: async () => ({ cases: [analysis(1), analysis(2)] }),
    ...over,
  };
};

describe("生成前自動找參考", () => {
  it("searches the owner's platforms, studies the sites and returns what they teach with their names", async () => {
    const s = steps();
    const r = await gatherInspiration({ purpose: "二手書交換活動", audience: "學生", mood: "溫暖" }, s, "2026-12-01T00:00:00Z");
    expect((s.asked[0] as { sources: string[] }).sources).toEqual(ownerSources);
    expect(r!.studied).toEqual(["bookshop.example", "library.example"]);
    expect(InspirationHintsSchema.safeParse(r!.hints).success).toBe(true);
    expect(r!.hints.sources).toEqual(["bookshop.example", "library.example"]);
    // Motion seen while scrolling the captured site joins what the analysis saw.
    expect(r!.hints.interaction).toEqual(expect.arrayContaining(["reveal-on-scroll", "sticky-nav", "parallax"]));
    expect(InspirationBoardSchema.safeParse(r!.board).success).toBe(true);
  });
  it("keeps the author's own preferred sources", async () => {
    const s = steps();
    await gatherInspiration({ purpose: "p", audience: "a", mood: "m", sources: ["godly"] }, s);
    expect((s.asked[0] as { sources: string[] }).sources).toEqual(["godly"]);
  });
  it("returns nothing when no site was found or none could be captured", async () => {
    expect(await gatherInspiration({ purpose: "p", audience: "a", mood: "m" }, steps({ search: async () => ({ keywords: [], cases: [] }) }))).toBeNull();
    // No screenshot: the sites the search found still go along, marked as not seen.
    const unseen = await gatherInspiration({ purpose: "p", audience: "a", mood: "m" }, steps({ capture: async (urls) => ({ shots: urls.map((url) => ({ url, skipped: "unreachable" })) }) }));
    expect(unseen!.seen).toBe(false);
    expect(unseen!.hints.sources).toEqual(["bookshop.example", "library.example"]);
    expect(unseen!.hints.patterns).toEqual(["書店", "圖書館"]);
    expect(InspirationBoardSchema.safeParse(unseen!.board).success).toBe(true);
  });
});

it("saving what references taught is not a draft change; anything else is", () => {
  const nodes = [{ id: "a" }], brief = { purpose: "p", mood: "m" };
  const a = { nodes, metadata: { name: "x", brief } };
  expect(onlyInspirationChanged(a, { nodes, metadata: { name: "x", brief: { ...brief, inspiration: { sources: ["s"] } }, inspirationBoard: {} } })).toBe(true);
  expect(onlyInspirationChanged(a, { nodes, metadata: { name: "y", brief } })).toBe(false);
  expect(onlyInspirationChanged(a, { nodes, metadata: { name: "x", brief: { ...brief, mood: "n" } } })).toBe(false);
  expect(onlyInspirationChanged(a, { nodes: [...nodes], metadata: a.metadata })).toBe(false);
});
