import { describe, expect, it } from "vitest";
import { DesignTokensSchema } from "./designTokens";
import { DirectionSchema } from "./directions";
import { lookCue, lookEffects, searchStyles, styleBook, styleById, styleDirection, styleGroups } from "./styleBook";
import { readdirSync } from "node:fs";
import { ownerPictures, styleArt, styleArtSvg } from "./styleArt";
import { blank, CanvasSchema, createNode } from "./spec";
import { outlineOf } from "./outline";

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe("風格清單", () => {
  it("has 61 styles with unique ids, in known groups", () => {
    expect(styleBook).toHaveLength(61);
    expect(new Set(styleBook.map((x) => x.id)).size).toBe(61);
    expect(new Set(styleBook.map((x) => x.name)).size).toBe(61);
    const groups = new Set<string>(styleGroups.map((g) => g.id));
    for (const x of styleBook) expect(groups.has(x.group), x.id).toBe(true);
    for (const g of styleGroups) expect(styleBook.some((x) => x.group === g.id), g.id).toBe(true);
  });
  it("every style is a valid token set with readable text and a visible accent", () => {
    for (const x of styleBook) {
      expect(DesignTokensSchema.safeParse(x.tokens).success, x.id).toBe(true);
      expect(/^[a-z0-9-]{2,32}$/.test(x.id), x.id).toBe(true);
      expect(contrast(x.colors[0], x.colors[1]), x.id + " ink on paper").toBeGreaterThanOrEqual(7);
      expect(contrast(x.colors[4], x.colors[1]), x.id + " ink on surface").toBeGreaterThanOrEqual(4.5);
      expect(contrast(x.colors[0], x.colors[2]), x.id + " accent on paper").toBeGreaterThanOrEqual(3);
      expect(x.about.length, x.id).toBeLessThanOrEqual(30);
      expect(lookEffects(x).length, x.id).toBeGreaterThan(1);
    }
  });
  it("every style has its own drawing, with no outside address or script in it", () => {
    const seen = new Set<string>();
    for (const x of styleBook) {
      const svg = styleArtSvg(x);
      expect(svg.startsWith("<svg"), x.id).toBe(true);
      expect(svg.length, x.id).toBeGreaterThan(400);
      // The only address is the SVG namespace; nothing is loaded and nothing runs.
      expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:|<script|<image|<foreignObject|\son[a-z]+=/i);
      expect(svg).not.toMatch(/NaN|undefined/);
      seen.add(svg);
      expect(styleArt(x)).toMatch(/^(data:image\/svg\+xml|\/styles\/\d\d\.jpg$)/);
    }
    expect(seen.size).toBe(61);
    // Every owner picture named in the list exists as a file, and nothing else sits in the folder.
    const files = readdirSync("public/styles").sort();
    expect(files).toEqual([...ownerPictures].sort((a, b) => a - b).map((n) => String(n).padStart(2, "0") + ".jpg"));
  });
  it("a picked style becomes a valid direction drawn from its tokens", () => {
    for (const x of styleBook) {
      const d = DirectionSchema.safeParse(styleDirection(x));
      expect(d.success, x.id).toBe(true);
      expect(styleDirection(x).tokens).toEqual(x.tokens);
    }
  });
  it("search finds by Chinese name, English name and description; unknown ids are ignored", () => {
    expect(searchStyles("孔版").map((x) => x.id)).toEqual(["riso"]);
    expect(searchStyles("y2k").map((x) => x.id)).toContain("y2k");
    expect(searchStyles("", "print")).toHaveLength(10);
    expect(searchStyles("zzzz")).toHaveLength(0);
    expect(styleById("no-such-style")).toBeUndefined();
    expect(lookCue("no-such-style")).toBeUndefined();
  });
  it("the brief keeps the picked style and the AI outline gets its name and cues, not the id", () => {
    const base = blank(); const spec = { ...base, nodes: [createNode("heading", 80, 80)] };
    const withLook = { ...spec, metadata: { ...spec.metadata, brief: { audience: "", purpose: "", mood: "", focus: "", note: "", look: "riso" } } };
    expect(CanvasSchema.safeParse(withLook).success).toBe(true);
    expect(CanvasSchema.safeParse({ ...withLook, metadata: { ...withLook.metadata, brief: { ...withLook.metadata.brief, look: "<b>x</b>" } } }).success).toBe(false);
    const brief = (outlineOf(withLook as never) as { brief?: { look?: string } }).brief;
    expect(brief?.look).toMatch(/^Risograph: /);
    expect(brief?.look!.length).toBeLessThanOrEqual(140);
  });
});
