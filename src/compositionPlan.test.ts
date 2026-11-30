import { describe, expect, it } from "vitest";
import { assignPlans, distinctEnough, geometryDistance, planIds } from "./compositionPlan";
import { cleanDirections, directionsFor, localDirections, applyDirection } from "./directions";
import { starterDrafts } from "./starters";
import { createSiteCandidate } from "./siteGeneration";
import { PageSchema } from "./pageSpec";

describe("independent composition for each candidate", () => {
  it("the three plans differ pairwise in at least two of focus, main picture scale and reading axis", () => {
    expect(distinctEnough([...planIds])).toBe(true);
    for (const a of planIds) for (const b of planIds) if (a !== b) expect(geometryDistance(a, b)).toBeGreaterThanOrEqual(2);
    expect(distinctEnough(["focus", "focus", "column"])).toBe(false);
  });
  it("assigns three different plans, keeping wanted ones and fitting the material", () => {
    expect(assignPlans([undefined, undefined, undefined], 3)).toEqual(["focus", "headline", "column"]);
    expect(assignPlans([undefined, undefined, undefined], 0)).toEqual(["headline", "column", "focus"]);
    expect(assignPlans(["column", "column", undefined], 2)).toEqual(["column", "focus", "headline"]);
  });
  it("重新構圖: every starter's three candidates get three different geometries, and the page keeps the chosen one", () => {
    for (const keep of starterDrafts()) {
      const draft = { ...keep, metadata: { ...keep.metadata, layoutMode: "reflow" as const } };
      const page = createSiteCandidate(draft).page;
      const ds = directionsFor(page);
      expect(ds).toHaveLength(3);
      expect(distinctEnough(ds.map((d) => d.plan!))).toBe(true);
      const chosen = applyDirection(page, ds[1], undefined);
      expect(chosen.plan).toBe(ds[1].plan);
      expect(PageSchema.safeParse(chosen).success).toBe(true);
      expect(localDirections(page).map((d) => d.plan).every(Boolean)).toBe(true);
    }
  });
  it("保留構圖: three art directions on one composition (no plan, no concept, no full-bleed)", () => {
    for (const draft of starterDrafts()) {
      expect(draft.metadata.layoutMode).toBe("keep");
      const page = createSiteCandidate(draft).page;
      expect(page.layoutFreedom).toBe("keep");
      const ds = directionsFor(page);
      expect(ds).toHaveLength(3);
      expect(ds.every((d) => !d.plan && d.concept === "none" && d.composition === "tidy" && d.art?.imagery !== "full-bleed")).toBe(true);
      // Different art, not just different colours: type systems differ.
      expect(new Set(ds.map((d) => d.art?.typeSystem ?? "page")).size).toBe(3);
      const chosen = applyDirection(page, ds[2], undefined);
      expect(chosen.plan).toBeUndefined();
      expect(chosen.sections.map((x) => JSON.stringify(x))).toEqual(page.sections.map((x) => JSON.stringify(x)));
    }
  });
  it("保留構圖 keeps the AI's own art directions, minus anything that moves the layout", async () => {
    const { keptDirections } = await import("./directions");
    const page = createSiteCandidate(starterDrafts()[0]).page;
    const art = (typeSystem: "grotesk" | "editorial-serif" | "quiet-sans") => ({ thesis: "測試", typeSystem, space: "balanced" as const, imagery: "full-bleed" as const, signature: "none" as const, accent: "one-accent" as const, motion: { hero: null, headings: null, actions: null, images: null } });
    const ai = [["poster", "ocean", "grotesk"], ["exhibition", "midnight", "editorial-serif"], ["none", "forest", "quiet-sans"]].map(([concept, theme, t], i) => ({ name: "方向" + i, why: "說明", concept, theme, composition: "editorial", plan: "focus", compose: null, art: art(t as "grotesk") })) as never;
    const ds = keptDirections(page, ai);
    expect(ds.map((d) => d.theme)).toEqual(["ocean", "midnight", "forest"]);
    // Nothing that moves the layout survives; picture treatments differ between the three (2026-12-01).
    expect(ds.every((d) => d.concept === "none" && d.composition === "tidy" && !d.plan && d.art?.imagery !== "full-bleed")).toBe(true);
    expect(new Set(ds.map((d) => d.art?.imagery)).size).toBe(3);
  });
  it("AI directions without plans, or with a repeated plan, still end up with three different ones", () => {
    const base = { why: "說明", concept: "none", composition: "tidy" } as const;
    const out = cleanDirections([{ ...base, name: "甲", theme: "classic", plan: "focus" }, { ...base, name: "乙", theme: "mono", plan: "focus" }, { ...base, name: "丙", theme: "forest" }])!;
    expect(distinctEnough(out.map((d) => d.plan!))).toBe(true);
    expect(out[0].plan).toBe("focus");
  });
});

import { preferredPlans, recordTaste, resetTaste, tasteScores, describeTaste, forgetTaste } from "./preferences";
describe("learned taste", () => {
  it("an explicit choice moves that composition first; undo and reset take it back; scores are capped", () => {
    const store: Record<string, string> = {};
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } } });
    resetTaste();
    expect(preferredPlans(["focus", "headline", "column"])).toEqual(["focus", "headline", "column"]);
    const id = recordTaste("plan:column", 3, "direction");
    expect(preferredPlans(["focus", "headline", "column"])).toEqual(["column", "focus", "headline"]);
    expect(describeTaste()[0]).toContain("窄文接寬圖");
    // The three candidates stay different with taste applied.
    expect(distinctEnough(assignPlans([undefined, undefined, undefined], 2, (o) => preferredPlans(o)))).toBe(true);
    forgetTaste(id);
    expect(preferredPlans(["focus", "headline", "column"])[0]).toBe("focus");
    for (let i = 0; i < 10; i++) recordTaste("plan:headline", 3, "direction");
    expect(tasteScores()["plan:headline"]).toBe(9);
    resetTaste();
    expect(describeTaste()).toEqual([]);
  });
});
