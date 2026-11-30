import { describe, expect, it } from "vitest";
import { applyDirection, cleanDirections, directionsFor, firstTwo, localDirections, variantsFor } from "./directions";
import { createDemoCandidate } from "./demo";
import { starterDrafts } from "./starters";
const starterDraft = (name: string) => starterDrafts().find((s) => s.metadata.name === name)!;
import { applyRefine, RefineSchema } from "./outline";
import { smartLayout } from "./smartLayout";
import { prepareIntent } from "./generation";
import { mockDirections, mockLegacyDirections } from "../tests/fixtures/generation";
import { keptDirections, tokenDirections, withDesign } from "./directions";
import { brandOverTokens } from "./pageSpec";

const club = () => createDemoCandidate(starterDraft("社團招生頁")).page;
describe("directions", () => {
  it("keeps only three plain, different directions from the AI (older answers)", () => {
    const m = mockLegacyDirections;
    expect(cleanDirections([...m])).toHaveLength(3);
    expect(cleanDirections(m.slice(0, 2))).toBeNull();
    expect(cleanDirections([m[0], m[0], m[1]])).toBeNull();
    expect(cleanDirections([{ ...m[0], why: "看 https://evil.example" }, m[1], m[2]])).toBeNull();
    expect(cleanDirections([{ ...m[0], name: "<b>x</b>" }, m[1], m[2]])).toBeNull();
  });
  it("token directions: nulls dropped, decisions checked, unrendered ones become gaps", () => {
    const ds = tokenDirections(mockDirections)!;
    expect(ds).toHaveLength(3);
    expect(ds[0].tokens).toMatchObject({ paper: "#121212", density: 0.8 });
    expect(Object.values(ds[0].tokens!)).not.toContain(null);
    expect(ds[0].sectionTokens).toEqual([{ section: "pricing", tokens: { paper: "#ffd23f", ink: "#121212", density: 0.95 } }]);
    // The model's own gap is kept; the price list decision is carried by the section's density.
    expect(ds[0].strategy!.gaps).toEqual(["霓虹燈管的發光邊框"]);
    expect(ds[0].strategy!.decisions.find((d) => d.section === "pricing")!.keys).toEqual(["density"]);
    // 「手機上照片兩張並排」 has no mobileColumns token: shown as a gap, not claimed.
    expect(ds[1].strategy!.gaps.join()).toContain("手機上照片兩張並排");
    // Three of the same are refused; so are links in the words.
    expect(tokenDirections([mockDirections[0], mockDirections[0], mockDirections[1]])).toBeNull();
    expect(tokenDirections([{ ...mockDirections[0], why: "看 https://evil.example" }, mockDirections[1], mockDirections[2]])).toBeNull();
  });
  it("保留構圖 keeps the AI's three token directions, not the presets (they differ only in tokens)", () => {
    const ai = tokenDirections(mockDirections)!.map((d) => ({ ...d, theme: "classic" as const, art: null }));
    const ds = keptDirections(club(), ai);
    expect(ds.map((d) => d.name)).toEqual(ai.map((d) => d.name));
    expect(ds.every((d) => d.strategy && d.tokens && !d.plan && d.composition === "tidy")).toBe(true);
  });
  it("a token direction draws the page from its tokens; the owner's section tokens and brand win", () => {
    const [d] = tokenDirections(mockDirections)!;
    const page = club();
    const pricing = { ...page.sections[1], role: "pricing" as const, design: { ink: "#000000" } };
    const out = applyDirection({ ...page, concept: "poster", sections: [page.sections[0], pricing, ...page.sections.slice(2)] }, d, variantsFor(d)[2]);
    expect(out.design).toMatchObject({ paper: "#121212", accent: "#ffd23f", accent2: "#ff5a36" });
    expect(out.strategy?.firstGlance).toBe("大字店名與今日招牌");
    expect(out.concept).toBeUndefined();
    expect(out.compose).toEqual(d.compose);
    expect(out.sections[1].design).toEqual({ paper: "#ffd23f", ink: "#000000", density: 0.95 });
    expect(withDesign(page, { ...d, tokens: null })).toBe(page);
    expect(brandOverTokens({ colors: [], primary: "#123456" })).toEqual({ "--d-accent": "#123456" });
  });
  it("starts from the page as built and adds two clearly different ones", () => {
    // 重新構圖: layout directions (a kept layout gets art directions instead, see compositionPlan.test).
    const page = { ...club(), layoutFreedom: "recompose" as const };
    const dirs = directionsFor(page, null);
    expect(dirs).toHaveLength(3);
    expect(dirs[0].theme).toBe(page.theme);
    expect(new Set(dirs.map((d) => d.concept + d.theme + d.composition)).size).toBe(3);
    // A photo-led direction only when the page has photos.
    expect(localDirections(page, { ask: { lightness: ["dark"] } })[0].theme).toBe("midnight");
  });
  it("follows the author's answers", () => {
    const page = club();
    const light = localDirections(page, { ask: { lightness: ["bold"] } });
    expect(["poster", "generative-grid"]).toContain(light[0].concept);
  });
  it("applies a direction and variant without overriding the author's own brand", () => {
    const page = club();
    const d = directionsFor(page, null)[1];
    const v = variantsFor(d)[1];
    const out = applyDirection(page, d, v);
    expect(out.theme).toBe(d.theme);
    expect(out.brand?.primary).toBe(v.brand.primary);
    const own = applyDirection({ ...page, brand: { colors: [], primary: "#123456" } }, d, v);
    expect(own.brand?.primary).toBe("#123456");
    expect(firstTwo(out).sections).toHaveLength(2);
  });
  it("carries the model's directions through the trusted refinement", () => {
    const canvas = starterDraft("社團招生頁");
    const plan = smartLayout(prepareIntent(canvas).canvas);
    const refine = RefineSchema.parse({ theme: "ocean", concept: "none", directions: [...mockDirections], nav: true, order: [], sections: [] });
    expect(applyRefine(plan, refine).directions).toHaveLength(3);
    expect(applyRefine(plan, refine).directions!.every((d) => d.tokens && d.strategy)).toBe(true);
    // Older answers (fixed looks, with theme and concept) are still read.
    const older = RefineSchema.parse({ theme: "ocean", concept: "none", directions: [...mockLegacyDirections], nav: true, order: [], sections: [] });
    expect(applyRefine(plan, older)).toMatchObject({ theme: "ocean" });
    expect(applyRefine(plan, older).directions!.map((d) => d.theme)).toEqual(["ocean", "mono", "classic"]);
    const bad = RefineSchema.parse({ ...refine, directions: [mockDirections[0], mockDirections[0], mockDirections[1]] });
    expect(applyRefine(plan, bad).directions).toBeUndefined();
  });
});

describe("candidate thumbnails (first two sections)", () => {
  it("stay valid when a button links to a later section or another page", async () => {
    const { createSiteCandidate } = await import("./siteGeneration");
    const { PageSchema, allSections } = await import("./pageSpec");
    const page = structuredClone(createSiteCandidate(starterDrafts()[0]).page);
    const later = allSections(page)[2];
    const walk = (n: import("./pageSpec").PageNode) => { if (n.type === "button") n.href = "#" + later.id; n.children?.forEach(walk); };
    page.sections.slice(0, 2).forEach(walk);
    expect(PageSchema.safeParse(page).success).toBe(true);
    const thumb = firstTwo(page);
    expect(PageSchema.safeParse(thumb).success).toBe(true);
    expect(JSON.stringify(thumb)).not.toContain("#" + later.id);
  });
});

describe("local directions for a kept layout (2026-11-29 acceptance: 「怎麼都長一樣」)", () => {
  it("keeps the site's current look first and gives the other two different themes", async () => {
    const { styleDirections } = await import("./directions");
    const page = { ...club(), theme: "midnight" as const };
    const ds = styleDirections(page);
    expect(ds[0].theme).toBe("midnight");
    expect(new Set(ds.map((d) => d.theme)).size).toBe(3);
    const light = styleDirections({ ...club(), theme: "classic" as const });
    expect(light.map((d) => d.theme)).toEqual(["classic", "forest", "midnight"]);
  });
});

describe("direction words under a brand font", () => {
  it("does not promise a serif when the brand sets the heading font", async () => {
    const { styleDirections } = await import("./directions");
    const p = club();
    const ds = styleDirections({ ...p, brand: { colors: [], primary: "#111111", headingFont: "sans" } });
    expect(ds.map((d) => d.name + d.why).join()).not.toMatch(/襯線/);
  });
});

describe("three candidates on a kept composition are three art directions (2026-12-01)", () => {
  it("spreads type, scale, ornament, signature and opening motion when the model repeats itself", async () => {
    const { spreadArts } = await import("./directions");
    const { detailOf } = await import("./artDirectionSchema");
    const art = { thesis: "安靜", typeSystem: "editorial-serif", space: "generous", imagery: "framed", signature: "rule-lines", accent: "one-accent", motion: { hero: "fade-in", headings: null, actions: null, images: null } } as const;
    const ds = spreadArts(["forest", "midnight", "mono"].map((theme, i) => ({ name: "方向" + i, why: "理由", concept: "none", theme, composition: "tidy", plan: null, compose: null, art })) as never);
    const arts = ds.map((d) => d.art!);
    for (const key of ["typeSystem", "signature", "space"] as const) expect(new Set(arts.map((a) => a[key])).size).toBe(3);
    for (const key of ["scale", "ornament", "rhythm"] as const) expect(new Set(arts.map((a) => detailOf(a)[key])).size).toBe(3);
    expect(new Set(arts.map((a) => a.motion.hero)).size).toBe(3);
    expect(arts[0].typeSystem).toBe("editorial-serif");
    expect(arts.every((a) => ["natural", "warm"].includes(detailOf(a).photo))).toBe(true);
  });
});
