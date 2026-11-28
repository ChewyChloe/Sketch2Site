import { describe, expect, it } from "vitest";
import { createAiSiteCandidate } from "./siteGeneration";
import { createDemoCandidate } from "./demo";
import { GenerationError } from "./generation";
import { createBlock } from "./blockTemplates";
import { CanvasSchema, type CanvasSpec } from "./spec";

const twoPages = (): CanvasSpec => {
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  let c = CanvasSchema.parse({ schemaVersion: 1, metadata: { name: "山腰咖啡", width: 1440, height: 1200, pages: [{ id: ids[0], name: "首頁" }, { id: ids[1], name: "菜單" }] }, nodes: [], constraints: [] });
  const a = createBlock(c, "hero")!.nodes.map((n) => ({ ...n, pageId: ids[0] }));
  c = { ...c, nodes: a };
  const b = createBlock({ ...c, nodes: [] }, "faq")!.nodes.map((n) => ({ ...n, pageId: ids[1] }));
  return CanvasSchema.parse({ ...c, nodes: [...a, ...b] });
};

describe("multi-page sites with the AI", () => {
  it("a page the AI fails keeps the other pages and is laid out locally", async () => {
    const spec = twoPages();
    let n = 0;
    const site = await createAiSiteCandidate(spec, async (page) => {
      if (n++ === 1) throw new GenerationError("INVALID_OUTPUT");
      const r = createDemoCandidate(page);
      return { ...r, mode: "live" as const };
    });
    expect(site.localPages).toEqual(["菜單"]);
    expect(site.mode).toBe("live");
    expect(site.page.subpages?.map((p) => p.title)).toEqual(["菜單"]);
  });
  it("a page that is not ready stops everything before any request", async () => {
    const spec = twoPages();
    const second = spec.metadata.pages![1].id;
    const broken = { ...spec, nodes: spec.nodes.map((n) => (n.pageId === second && n.type === "heading" ? { ...n, content: "" } : n)) };
    let asked = 0;
    await expect(createAiSiteCandidate(broken as CanvasSpec, async (p) => { asked++; return createDemoCandidate(p); })).rejects.toThrow();
    expect(asked).toBe(0);
  });
  it("asks once per page, combines pages, and brings every page's AI copy back together", async () => {
    const spec = twoPages();
    const asked: number[] = [];
    const site = await createAiSiteCandidate(spec, async (page) => {
      asked.push(page.nodes.length);
      const r = createDemoCandidate(page);
      const first = page.nodes.find((n) => n.type === "heading")!;
      // A stand-in fill: the page's first heading gets AI copy.
      const filledDraft = { ...page, nodes: page.nodes.map((n) => (n.id === first.id ? { ...n, content: "AI " + page.metadata.name } : n)), metadata: { ...page.metadata, aiContent: { [first.id]: { kind: "text" as const } } } };
      return { ...r, mode: "live" as const, usage: { ...r.usage, inputTokens: 100, outputTokens: 50, estimatedCostUsd: 0.001 }, filledDraft };
    });
    expect(asked).toHaveLength(2);
    expect(site.page.subpages?.map((p) => p.title)).toEqual(["菜單"]);
    expect(site.usage.inputTokens).toBe(200);
    const headings = site.filledDraft!.nodes.filter((n) => n.content.startsWith("AI "));
    expect(headings).toHaveLength(2);
    expect(site.filledDraft!.metadata.pages).toHaveLength(2);
  });
});
