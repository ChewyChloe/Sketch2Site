import { describe, expect, it } from "vitest";
import { applyDirection, cleanDirections, directionsFor, firstTwo, localDirections, variantsFor } from "./directions";
import { createDemoCandidate } from "./demo";
import { starterDrafts } from "./starters";
const starterDraft = (name: string) => starterDrafts().find((s) => s.metadata.name === name)!;
import { applyRefine, RefineSchema } from "./outline";
import { smartLayout } from "./smartLayout";
import { prepareIntent } from "./generation";
import { mockDirections } from "../tests/fixtures/generation";

const club = () => createDemoCandidate(starterDraft("社團招生頁")).page;
describe("directions", () => {
  it("keeps only three plain, different directions from the AI", () => {
    expect(cleanDirections([...mockDirections])).toHaveLength(3);
    expect(cleanDirections(mockDirections.slice(0, 2))).toBeNull();
    expect(cleanDirections([mockDirections[0], mockDirections[0], mockDirections[1]])).toBeNull();
    expect(cleanDirections([{ ...mockDirections[0], why: "看 https://evil.example" }, mockDirections[1], mockDirections[2]])).toBeNull();
    expect(cleanDirections([{ ...mockDirections[0], name: "<b>x</b>" }, mockDirections[1], mockDirections[2]])).toBeNull();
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
