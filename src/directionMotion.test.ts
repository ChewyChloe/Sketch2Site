import { describe, expect, it } from "vitest";
import { applyDirectionMotion, cleanDirectionMotion, describeMotion, type DirectionMotionAnswer } from "./directionMotion";
import { createSiteCandidate } from "./siteGeneration";
import { starterDrafts } from "./starters";
import { createMotion } from "./motion";
import type { PageNode, PageSpec } from "./pageSpec";

const custom = { name: "書頁掀開", trigger: "in-view" as const, fromX: 0, fromY: 0, fromScale: 1, fromRotate: 0, fromRotateX: 0, fromRotateY: -18, fromOpacity: 0.8, fromBlur: 0, clip: "right" as const, origin: "left" as const, durationMs: 780, delayMs: 100, easing: "ease-out" as const, staggerMs: 0 };
const answer = (over: Partial<DirectionMotionAnswer> = {}): DirectionMotionAnswer => ({
  picks: [
    { slot: "hero-image", preset: null, custom, why: "像掀開舊書封面", ref: "Locomotive" },
    { slot: "buttons", preset: "press-feedback", custom: null, why: "按下有回應", ref: null },
    { slot: "headings", preset: "fade-in", custom, why: "兩個都給", ref: null },
  ],
  nav: "top-autohide", galleryViews: true,
  scene: { kind: "floating-gallery", strength: 0.7, why: "照片在空中漂浮", ref: "invented.example" },
  refs: [{ name: "locomotive.ca", learned: "捲動時圖文交替" }, { name: "invented.example", learned: "不存在" }], world: null, idea: null, copy: null,
  ...over,
});
const known = [{ name: "Locomotive", url: "https://locomotive.ca/en" }];
const all = (p: PageSpec) => { const out: PageNode[] = []; const walk = (n: PageNode) => { out.push(n); n.children?.forEach(walk); }; p.sections.forEach(walk); return out; };
// A starter with a gallery (two or more pictures) and a hero picture.
// The starters come with template motion; start from none (the owner's own is added per test).
const page = (): PageSpec => {
  const d = starterDrafts().find((s) => s.nodes.filter((n) => n.type === "image").length >= 3)!;
  const p = createSiteCandidate(d).page;
  const still = (n: PageNode): PageNode => ({ ...n, effects: [], ...(n.children ? { children: n.children.map(still) } : {}) });
  return { ...p, sections: p.sections.map(still) };
};

describe("direction motion", () => {
  it("keeps only clean picks and references to sites the request gave, with their address", () => {
    const m = cleanDirectionMotion(answer(), known)!;
    expect(m.picks.map((p) => p.slot)).toEqual(["hero-image", "buttons"]);
    expect(m.picks[0].ref).toBe("Locomotive");
    expect(m.refs).toEqual([{ name: "Locomotive", learned: "捲動時圖文交替", url: "https://locomotive.ca/en" }]);
    expect(m.scene).toEqual({ kind: "floating-gallery", strength: 0.7, why: "照片在空中漂浮" });
    expect(describeMotion(m)[0]).toContain("3D 場景：漂浮照片牆");
  });
  it("places motion only where elements accept it and the owner set none; the scene goes to its section", () => {
    const base = page();
    const btn = all(base).find((n) => n.type === "button")!;
    const owned = { ...base, sections: base.sections.map((s) => JSON.parse(JSON.stringify(s), (k, v) => (v && v.id === btn.id ? { ...v, effects: [createMotion("hover-lift", btn.id)] } : v))) } as PageSpec;
    const r = applyDirectionMotion(owned, cleanDirectionMotion(answer(), known));
    const nodes = all(r.page);
    expect(nodes.find((n) => n.id === btn.id)!.effects.map((e) => e.presetId)).toEqual(["hover-lift"]);
    expect(nodes.some((n) => n.type === "image" && n.effects.some((e) => e.presetId === "ai-motion"))).toBe(true);
    expect(r.page.chrome?.navStyle).toBe("top-autohide");
    if (base.sections.some((s) => s.role === "gallery")) {
      expect(r.page.extras?.stage).toEqual({ scene: "floating-gallery", section: "gallery", strength: 0.7 });
      expect(r.sceneMissed).toBeUndefined();
    }
  });
  it("a scene with nowhere to go is reported, not claimed", () => {
    const base = page();
    const noGallery = { ...base, sections: base.sections.filter((s) => s.role !== "gallery") };
    const r = applyDirectionMotion(noGallery, cleanDirectionMotion(answer(), known));
    expect(r.page.extras?.stage).toBeUndefined();
    expect(r.sceneMissed).toContain("3D 場景沒有地方放");
  });
  it("the rest of the page still moves: headings, card groups and pictures get a scroll entrance", () => {
    const r = applyDirectionMotion(page(), cleanDirectionMotion(answer({ picks: [answer().picks[0]] }), known));
    const rest = r.page.sections.filter((s) => s.role !== "hero").flatMap((s) => all({ ...r.page, sections: [s] }));
    // Moving on its own or as part of a section's set piece.
    const moving = new Set<string>();
    const walk = (n: PageNode, inPiece: boolean) => { if (inPiece || n.effects.length) moving.add(n.id); n.children?.forEach((c) => walk(c, inPiece || (n.effects.length > 0 && n.type !== "image"))); };
    r.page.sections.filter((s) => s.role !== "hero").forEach((s) => walk(s, false));
    const headings = rest.filter((n) => n.type === "heading");
    expect(headings.length).toBeGreaterThan(0);
    expect(headings.every((n) => moving.has(n.id))).toBe(true);
    expect(rest.filter((n) => n.type === "image").every((n) => moving.has(n.id))).toBe(true);
  });
});
