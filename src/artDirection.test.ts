import { describe, expect, it } from "vitest";
import { applyArt, type ArtDirection } from "./artDirection";
import { composeDistance, distinctCompositions, planPresets } from "./compositionPlan";
import { PageSchema, type PageNode } from "./pageSpec";
import { criticOutline, criticResultFrom } from "./visualCriticAi";

import { starterDrafts } from "./starters";
import { createSiteCandidate } from "./siteGeneration";

// The café starter laid out locally (the same page the live run sent to the AI).
const sample = () => PageSchema.parse(createSiteCandidate(starterDrafts().find((d) => /咖啡/.test(d.metadata.name))!).page);
const art: ArtDirection = { thesis: "安靜的手沖", typeSystem: "editorial-serif", space: "generous", imagery: "framed", signature: "rule-lines", accent: "one-accent", motion: { hero: "blur-in", headings: "fade-in", actions: "hover-lift", images: "image-reveal" } };
const flat = (ns: PageNode[]): PageNode[] => ns.flatMap((n) => [n, ...flat(n.children ?? [])]);

describe("composable composition", () => {
  it("presets differ enough; repeated compositions fall back to the presets", () => {
    expect(composeDistance(planPresets.focus, planPresets.headline)).toBeGreaterThanOrEqual(2);
    const same = { hero: "focus", gallery: "lead", features: "cards" } as const;
    expect(distinctCompositions([same, same, undefined], ["focus", "headline", "column"])).toEqual([planPresets.focus, planPresets.headline, planPresets.column]);
    const free = [{ hero: "split-left", gallery: "grid", features: "rows" }, { hero: "headline", gallery: "strip", features: "cards" }, { hero: "column", gallery: "mosaic", features: "stagger" }] as const;
    expect(distinctCompositions([...free], ["focus", "headline", "column"])).toEqual(free);
  });
});

describe("art direction", () => {
  const page = sample();
  it("adds fonts and motions only where the author chose none, never in locked sections", () => {
    const p = page!;
    const locked = { ...p, sections: p.sections.map((s, i) => (i === 1 ? { ...s, lock: { layout: true } } : s)), brand: { colors: [], headingFont: "sans" as const } };
    const out = applyArt(locked as typeof p, art);
    expect(out.artDirection).toEqual(art);
    expect(out.brand?.headingFont).toBe("sans");
    expect(flat([out.sections[1]]).every((n, i) => JSON.stringify(n.effects) === JSON.stringify(flat([locked.sections[1]])[i].effects))).toBe(true);
    // Elements that already move keep their own motion.
    const before = new Map(flat(locked.sections).map((n) => [n.id, n.effects]));
    expect(flat(out.sections).filter((n) => before.get(n.id)?.length).every((n) => JSON.stringify(n.effects) === JSON.stringify(before.get(n.id)))).toBe(true);
    // Without any motion, the direction's own narrative is added where compatible.
    const strip = (n: PageNode): PageNode => ({ ...n, effects: [], ...(n.children ? { children: n.children.map(strip) } : {}) });
    const bare = applyArt({ ...p, sections: p.sections.map(strip) }, art);
    const ids = (id: string) => flat(bare.sections).some((n) => n.effects.some((e) => "presetId" in e && e.presetId === id));
    expect(ids("hover-lift") && ids("image-reveal") && ids("fade-in")).toBe(true);
    expect(applyArt(out, undefined).artDirection).toBeUndefined();
  });
});

describe("AI visual critic", () => {
  const page = sample();
  it("only known parts, only listed fixes, never locked sections", () => {
    const p = page!;
    const [hero, second] = p.sections;
    const lockedPage = { ...p, sections: p.sections.map((s) => (s.id === second.id ? { ...s, lock: { layout: true } } : s)) };
    expect(criticOutline(p).length).toBeLessThanOrEqual(80);
    const sc = { score: 3, note: "測試用說明" };
    const r = criticResultFrom(lockedPage as typeof p, { overall: "照片好，節奏平", scores: { artDirection: sc, composition: sc, typography: sc, imagery: sc, rhythm: sc, genericAI: sc, referenceFidelity: sc }, advice: [{ kind: "photo-treatment", change: "保留咖啡照片原色" }], findings: [
      { issue: "flat-rhythm", targetId: hero.id, fix: "change-tone", why: "換底色" },
      { issue: "crowded", targetId: second.id, fix: "more-padding", why: "太擠" },
      { issue: "weak-focus", targetId: "not-on-page", fix: "more-gap", why: "假" },
      { issue: "flat-rhythm", targetId: hero.id, fix: "change-tone", why: "重複" },
    ] });
    expect(r.findings.map((f) => f.targetId)).toEqual([hero.id, second.id]);
    expect(r.patches).toEqual([{ operation: "set-style", targetId: hero.id, payload: { tone: hero.style.tone === "soft" ? "plain" : "soft" } }]);
    expect(r.findings[1].fixed).toBe(false);
    // Advice no patch can express is kept as advice, never marked as applied.
    expect(r.advice).toEqual([{ kind: "photo-treatment", change: "保留咖啡照片原色", applied: false, reason: expect.stringContaining("要你自己調整") }]);
  });
});

import { detailOf, phraseLength } from "./artDirectionSchema";
import { refineJSONSchema } from "./outline";
describe("art direction detail", () => {
  it("is derived from the seven lines when an earlier answer has none, and kept when given", () => {
    expect(detailOf(art)).toMatchObject({ scale: "editorial", photo: "warm", mobile: "image-first", ornament: "hairline", rhythm: "quiet", mark: "footer-wordmark" });
    expect(detailOf({ ...art, typeSystem: "grotesk", imagery: "full-bleed", space: "tight", signature: "oversized-numbers" })).toMatchObject({ scale: "poster", photo: "duotone", mobile: "poster", ornament: "numbers", rhythm: "band" });
    expect(detailOf({ ...art, accent: "monochrome", imagery: "contained" })).toMatchObject({ photo: "mono", mobile: "column", mark: "none" });
    const own = { scale: "quiet", crop: "square", photo: "natural", mobile: "overlay", ornament: "none", rhythm: "quiet", mark: "none" } as const;
    expect(detailOf({ ...art, detail: own })).toEqual(own);
  });
  it("since stage 3 the AI is asked for a strategy and tokens, not the older fixed looks", () => {
    const schema = refineJSONSchema as unknown as { properties: Record<string, unknown> & { directions: { items: { properties: Record<string, unknown>; required: string[] } } } };
    const dir = schema.properties.directions.items;
    expect(dir.required).toEqual(expect.arrayContaining(["strategy", "tokens", "sections", "compose"]));
    for (const old of ["art", "theme", "concept", "composition"]) expect(dir.properties[old]).toBeUndefined();
    expect(schema.properties.theme).toBeUndefined();
    expect(schema.properties.concept).toBeUndefined();
  });
  it("measures the longest phrase of a heading", () => {
    expect(phraseLength("每天一杯，剛剛好的手沖咖啡")).toBe(8);
    expect(phraseLength("我們的堅持")).toBe(5);
    expect(phraseLength("短")).toBe(4);
    expect(phraseLength("一二三四五六七八九十一二三四五")).toBe(12);
  });
});
