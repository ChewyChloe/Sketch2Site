import { describe, expect, it } from "vitest";
import { diffDirections } from "./decisionLog";

describe("decision log", () => {
  it("lists every field the program changed, with its reason", () => {
    const model = [{ name: "暖光刊頁", concept: "editorial-magazine", art: { typeSystem: "editorial-serif", detail: { crop: "landscape" } } }];
    const shown = [{ name: "暖光刊頁", concept: "none", art: { typeSystem: "grotesk", detail: { crop: "landscape" } } }];
    const out = diffDirections(model, shown, (f) => (f.startsWith("art.") ? "拉開差異" : "保留構圖"));
    expect(out).toEqual([
      { direction: 0, field: "concept", model: "editorial-magazine", shown: "none", reason: "保留構圖" },
      { direction: 0, field: "art.typeSystem", model: "editorial-serif", shown: "grotesk", reason: "拉開差異" },
    ]);
  });
  it("has nothing to compare when the directions were made locally", () => {
    expect(diffDirections(undefined, [{ concept: "none" }], () => "")).toEqual([]);
  });
});
