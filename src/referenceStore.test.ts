import { describe, expect, it } from "vitest";
import { analysisKey, toSaved, type SavedReference } from "./referenceStore";
import { blank, CanvasSchema } from "./spec";
import type { ReferenceStyle } from "./referenceStyle";

const style = { mood: "premium", colorMode: "mono", temperature: "neutral", lightness: "light", contrast: "strong", typeFamily: "sans", typeScale: "huge", space: "airy", imagery: "full-bleed", motion: "still", principles: ["big-type"], direction: "mono" } as unknown as ReferenceStyle;
const asset = (n: number) => `/assets/local/${String(n).repeat(64).slice(0, 64)}.jpg`;
const item = (n: number, purposes = ["overall"]) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, asset: asset(n), style, purposes: purposes as never, enabled: true });

describe("reference records kept with the project", () => {
  it("an unchanged picture keeps its record, a changed purpose updates it", () => {
    const first = toSaved([item(1), item(2)]);
    const again = toSaved([item(1), item(2, ["spacing"])], first);
    expect(again[0]).toBe(first[0]);
    expect(again[1]).not.toBe(first[1]);
    expect(again[1].purposes).toEqual(["spacing"]);
    expect(again[1].createdAt).toBe(first[1].createdAt);
  });
  it("the analysis key follows the pictures and their purposes, not their order of purposes", async () => {
    const a = await analysisKey(toSaved([item(1, ["type", "spacing"])]));
    expect(await analysisKey(toSaved([item(1, ["spacing", "type"])]))).toBe(a);
    expect(await analysisKey(toSaved([item(1, ["layout"])]))).not.toBe(a);
    expect(await analysisKey(toSaved([item(2, ["type", "spacing"])]))).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
  });
  it("a draft saved before references existed still opens; a reference must be a local asset", () => {
    const base = blank();
    expect("references" in base.metadata).toBe(false);
    expect(CanvasSchema.safeParse(base).success).toBe(true);
    const ok: SavedReference[] = toSaved([item(1)]);
    expect(CanvasSchema.safeParse({ ...base, metadata: { ...base.metadata, references: ok } }).success).toBe(true);
    const outside = [{ ...ok[0], asset: "https://example.com/a.jpg" }];
    expect(CanvasSchema.safeParse({ ...base, metadata: { ...base.metadata, references: outside } }).success).toBe(false);
  });
});
