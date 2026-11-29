import { describe, expect, it } from "vitest";
import { applyDesign } from "./designPatch";
import { applyPatchBatch, createPageSession, travelPage, type Patch } from "./patch";
import { PageSchema, type PageSpec } from "./pageSpec";
import { createSiteCandidate } from "./siteGeneration";
import { starterDrafts } from "./starters";
import { applyDirection, directionsFor } from "./directions";
import { criticResultFrom, type CriticAnswer } from "./visualCriticAi";
import type { ArtDirection } from "./artDirectionSchema";

const art: ArtDirection = { thesis: "一杯手沖成為焦點", typeSystem: "grotesk", space: "tight", imagery: "full-bleed", signature: "oversized-numbers", accent: "one-accent", motion: { hero: null, headings: null, actions: null, images: null } };
const cafe = (): PageSpec => {
  const page = createSiteCandidate(starterDrafts().find((d) => /咖啡/.test(d.metadata.name))!).page;
  return PageSchema.parse(applyDirection(page, { ...directionsFor(page)[1], art }, undefined));
};
const run = (page: PageSpec, patches: Patch[]) => {
  const s = createPageSession(page);
  return { s, r: applyPatchBatch(s, { schemaVersion: 1, sessionId: s.sessionId, baseRevision: s.revision, patches }, [...new Set(patches.map((p) => p.targetId))]) };
};
const sc = { score: 3, note: "測試用說明" };
const answer = (over: Partial<CriticAnswer>): CriticAnswer => ({ overall: "測試", scores: { artDirection: sc, composition: sc, typography: sc, imagery: sc, rhythm: sc, genericAI: sc, referenceFidelity: sc }, findings: [], advice: [], ...over });

describe("semantic design patches", () => {
  it("changes art direction detail, type system and composition; author fonts stay", () => {
    const page = cafe();
    const next = applyDesign({ ...page, brand: { colors: [], headingFont: "sans", headingFontLatin: "geometric", bodyFont: "serif" } as never }, { art: { typeSystem: "editorial-serif" }, detail: { photo: "natural" }, compose: { features: "stagger" } });
    expect(typeof next).toBe("object");
    const n = next as PageSpec;
    expect(n.artDirection?.typeSystem).toBe("editorial-serif");
    expect(n.artDirection?.detail?.photo).toBe("natural");
    expect(n.compose?.features).toBe("stagger");
    expect(n.brand?.headingFont).toBe("serif");
    // A font the author picked (not what the old type system set) is kept.
    const own = applyDesign({ ...page, brand: { colors: [], headingFont: "rounded" } as never }, { art: { typeSystem: "editorial-serif" } }) as PageSpec;
    expect(own.brand?.headingFont).toBe("rounded");
    expect(applyDesign({ ...page, artDirection: undefined }, { detail: { photo: "natural" } })).toBe("NO_ART_DIRECTION");
  });

  it("goes through the patch engine: one undo step, scope checked, locks respected", () => {
    const page = cafe();
    const first = page.sections[0].id, second = page.sections[1].id;
    const { r } = run(page, [{ operation: "set-design", targetId: first, payload: { detail: { photo: "natural" } } }, { operation: "set-space", targetId: second, payload: { padBlock: 56 } }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.after.artDirection?.detail?.photo).toBe("natural");
    expect(r.after.sections[1].space).toEqual({ padBlock: 56 });
    expect(JSON.stringify(travelPage(r.state, "undo").history.present)).toBe(JSON.stringify(page));
    // Page-level design must be anchored on the first section.
    expect(run(page, [{ operation: "set-design", targetId: second, payload: { detail: { photo: "natural" } } }]).r.ok).toBe(false);
    // A layout-locked section cannot be re-spaced, and the type system cannot change under a layout lock.
    const locked = { ...page, sections: page.sections.map((s, i) => (i === 1 ? { ...s, lock: { layout: true } } : s)) } as PageSpec;
    const a = run(locked, [{ operation: "set-space", targetId: second, payload: { padBlock: 56 } }]).r;
    expect(a.ok ? "ok" : a.code).toBe("LOCKED");
    const b = run(locked, [{ operation: "set-design", targetId: first, payload: { art: { typeSystem: "editorial-serif" } } }]).r;
    expect(b.ok ? "ok" : b.code).toBe("LOCKED");
    // Photo treatment does not touch locked sections (CSS skips them), so it is allowed.
    expect(run(locked, [{ operation: "set-design", targetId: first, payload: { detail: { photo: "natural" } } }]).r.ok).toBe(true);
  });

  it("a critic fix is applied only when it can address the problem it is for", () => {
    const page = cafe();
    const feature = page.sections.find((s) => s.role === "features")!;
    const card = (function find(n): typeof feature | undefined { return n.type === "card" ? n : n.children?.map(find).find(Boolean); })(feature)!;
    const r = criticResultFrom(page, answer({
      findings: [
        // The real answer's mismatch: "too much space after the section", fixed by a card's inner gap.
        { issue: "flat-rhythm", targetId: card.id, fix: "less-gap", why: "區塊結束後留白較長" },
        { issue: "flat-rhythm", targetId: feature.id, fix: "less-padding", why: "區塊上下太空" },
      ],
      designFixes: [
        { issue: "photo-texture-lost", kind: "photo", targetId: page.sections[0].id, value: "natural", why: "保留照片原色" },
        { issue: "photo-texture-lost", kind: "photo", targetId: page.sections[0].id, value: "stagger", why: "值不屬於這一類" },
      ],
    }));
    const byId = Object.fromEntries(r.findings.map((f) => [f.id, f]));
    expect(byId[`ai:flat-rhythm:${card.id}`].fixed).toBe(false);
    expect(byId[`ai:flat-rhythm:${card.id}`].why).toContain("對不上");
    expect(byId[`ai:flat-rhythm:${feature.id}`].patches).toEqual([{ operation: "set-space", targetId: feature.id, payload: { padBlock: 56 } }]);
    expect(byId["ai:photo-texture-lost:photo:natural"].probe).toEqual({ kind: "photo", treatment: "natural" });
    expect(byId["ai:photo-texture-lost:photo:stagger"].fixed).toBe(false);
    expect(r.patches).toHaveLength(2);
  });
});

describe("critic fixes on a kept layout (real answer, 2026-11-29)", () => {
  it("does not offer gallery, hero or feature arrangements when the author keeps the draft's composition", () => {
    const page = { ...cafe(), layoutFreedom: "keep" as const };
    const r = criticResultFrom(page, answer({
      designFixes: [
        { issue: "weak-brand", kind: "gallery", targetId: page.sections[0].id, value: "lead", why: "先突出代表作" },
        { issue: "photo-texture-lost", kind: "photo", targetId: page.sections[0].id, value: "natural", why: "保留照片原色" },
      ],
    } as never));
    const byKind = Object.fromEntries(r.findings.map((f) => [f.id.split(":")[2], f]));
    expect(byKind.gallery.fixed).toBe(false);
    expect(byKind.photo.patches?.length).toBeGreaterThan(0);
  });
});

describe("the critic does not undo spacing the owner chose (real run, 2026-12-01)", () => {
  it("a section whose space was set on purpose gets the finding but no automatic fix; an unset one is fixed", () => {
    const page = cafe();
    const [chosen, open] = page.sections.filter((s) => s.role !== "hero").slice(0, 2);
    chosen.space = { padBlock: 140 };
    const r = criticResultFrom(page, answer({
      findings: [
        { issue: "too-sparse", targetId: chosen.id, fix: "less-padding", why: "圖廊上下留白較多" },
        { issue: "too-sparse", targetId: open.id, fix: "less-padding", why: "上下留白較多" },
      ],
      designFixes: [{ issue: "flat-rhythm", kind: "section-space", targetId: chosen.id, value: "tighter", why: "收緊圖廊上下空間" }],
    }));
    const byId = Object.fromEntries(r.findings.map((f) => [f.id, f]));
    expect(byId[`ai:too-sparse:${chosen.id}`].fixed).toBe(false);
    expect(byId[`ai:too-sparse:${chosen.id}`].why).toContain("指定過的");
    expect(byId[`ai:too-sparse:${chosen.id}`].title).toBe("太鬆");
    expect(byId["ai:flat-rhythm:section-space:tighter"].fixed).toBe(false);
    expect(byId[`ai:too-sparse:${open.id}`].fixed).toBe(true);
  });
});

describe("the critic on a page that keeps the draft's composition (real run, 2026-12-01)", () => {
  it("offers section spacing as advice with the reason, not as a fix that cannot show", () => {
    const base = cafe();
    const target = base.sections.find((s) => s.role !== "hero")!;
    const ids = base.sections.flatMap(function all(n): string[] { return [n.id, ...(n.children ?? []).flatMap(all)]; });
    const page = { ...base, draftLayout: { width: 1440, height: 2000, items: ids.slice(0, 1).map((id) => ({ id, x: 0, y: 0, width: 100, height: 100, zIndex: 1 })) } } as typeof base;
    const r = criticResultFrom(page, answer({ findings: [{ issue: "too-sparse", targetId: target.id, fix: "less-padding", why: "介紹到作品之間留白過長" }] }));
    const f = r.findings.find((x) => x.id === `ai:too-sparse:${target.id}`)!;
    expect(f.fixed).toBe(false);
    expect(f.why).toContain("保留草稿構圖");
  });
});
