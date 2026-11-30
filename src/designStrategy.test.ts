import { describe, expect, it } from "vitest";
import { checkStrategy, presentTokens, type DesignStrategy } from "./designStrategy";

const base: DesignStrategy = {
  feeling: "像街角唱片行一樣熱鬧", firstGlance: "今天的招牌飲品",
  decisions: [
    { aspect: "density", section: "pricing", intent: "價目像菜單看板一樣密" },
    { aspect: "shape", section: null, intent: "粗黑框與硬陰影" },
    { aspect: "structure", section: null, intent: "大字壓在照片上方" },
  ],
  avoid: [{ what: "大量留白", why: "會像高級餐廳，不像街邊小店" }],
  gaps: [],
};

describe("design strategy check", () => {
  it("keeps decisions whose tokens are set (a section's own or the site's)", () => {
    const out = checkStrategy(base, { border: 4, shadow: "hard" }, [{ section: "pricing", tokens: { density: 0.8 } }], true);
    expect(out.unrendered).toEqual([]);
    expect(out.rendered.map((d) => d.keys)).toEqual([["density"], ["border", "shadow"], []]);
    expect(out.strategy.gaps).toEqual([]);
  });
  it("moves a decision without its tokens to the gaps, in words", () => {
    // The site's density does not make the price list denser than the rest: the section needs its own.
    const out = checkStrategy(base, { density: 0.8 }, [], false);
    expect(out.unrendered.map((u) => u.missing)).toEqual([["density"], ["radius", "border", "borderStyle", "shadow", "shadowOffset"], ["compose"]]);
    expect(out.strategy.gaps[0]).toContain("價目像菜單看板一樣密");
    expect(out.strategy.gaps.length).toBeLessThanOrEqual(6);
  });
  it("arranging the opening is carried by the composition; type on the opening by the site's type", () => {
    const s: DesignStrategy = { ...base, decisions: [
      { aspect: "arrangement", section: "hero", intent: "文字與照片並列" },
      { aspect: "type", section: "hero", intent: "展示字放大店名" },
      { aspect: "arrangement", section: "pricing", intent: "價目置中" },
    ] };
    const out = checkStrategy(s, { headingFont: "display" }, [], true);
    expect(out.rendered.map((d) => d.intent)).toEqual(["文字與照片並列", "展示字放大店名"]);
    expect(out.unrendered.map((u) => u.decision.intent)).toEqual(["價目置中"]);
  });
  it("structured-output nulls are not tokens", () => {
    expect(presentTokens({ radius: null, border: 3, shadow: null })).toEqual({ border: 3 });
    expect(presentTokens({ radius: null })).toBeUndefined();
    expect(presentTokens({ radius: 999 })).toBeUndefined(); // out of range: rejected
  });
});
