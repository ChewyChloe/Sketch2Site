import { describe, expect, it } from "vitest";
import { inspirationArt, inspiredMotions } from "./inspirationArt";
import { cuesFromMotion } from "./inspiration";
import { createSiteCandidate } from "./siteGeneration";
import { CanvasSchema } from "./spec";
import { generationFixtures } from "../tests/fixtures/generation";

describe("the inspiration board takes effect without AI", () => {
  it("maps what the board agrees on to art principles and a theme", () => {
    expect(inspirationArt({ lightness: "dark", space: "airy", typeFamily: "serif" })).toEqual({ principles: ["negative-space", "serif-display"], direction: "midnight" });
    expect(inspirationArt({ colorMode: "mono", lightness: "light" })).toEqual({ principles: ["restrained-brand"], direction: "mono" });
    expect(inspirationArt(undefined)).toEqual({ principles: [] });
  });
  it("a locally built site follows the board, unless the owner chose a mood", () => {
    const base = CanvasSchema.parse(generationFixtures()[0]);
    const brief = { audience: "", purpose: "", mood: "", focus: "", note: "", inspiration: { lightness: "dark" as const, space: "airy" as const } };
    const page = createSiteCandidate({ ...base, metadata: { ...base.metadata, brief } }).page;
    expect(page.theme).toBe("midnight");
    expect(page.art?.principles).toContain("negative-space");
    const plain = createSiteCandidate(base).page;
    expect(plain.art?.principles ?? []).not.toContain("negative-space");
  });
  it("suggests motions for what the studied sites were seen doing", () => {
    const m = inspiredMotions({ interaction: ["reveal-on-scroll", "hover-zoom"] });
    expect(m.length).toBeGreaterThan(1);
    expect(m.map((x) => x.cue)).toEqual(expect.arrayContaining(["捲動時出現", "滑過時放大"]));
    expect(inspiredMotions({})).toEqual([]);
  });
  it("motion seen while capturing becomes cues (a few reveals do not count as a pattern)", () => {
    expect(cuesFromMotion({ stickyHeader: true, revealOnScroll: 29, loops: 3, parallax: false, hoverZoom: false, carousel: false })).toEqual(["reveal-on-scroll", "marquee", "sticky-nav"]);
    expect(cuesFromMotion({ stickyHeader: false, revealOnScroll: 2, loops: 0, parallax: true, hoverZoom: true, carousel: true })).toEqual(["parallax", "hover-zoom", "carousel"]);
  });
});
