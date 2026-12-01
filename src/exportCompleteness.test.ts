import { describe, expect, it } from "vitest";
import { blank, CanvasSchema, type CanvasSpec } from "./spec";
import { createBlock } from "./blockTemplates";
import { createSiteCandidate } from "./siteGeneration";
import { exportProjectFiles } from "./exportProject";

// Every file the exported runtime imports must be in the export, or the exported project does not
// build. Interact.tsx (the interactive layer) was once left out, so interactive sites could not be
// exported; this walks the imports from main.tsx so a new runtime file cannot be forgotten again.
describe("React export completeness", () => {
  it("includes every local file the exported runtime imports", async () => {
    const base: CanvasSpec = { ...blank(), metadata: { ...blank().metadata, layoutMode: "reflow" } };
    const canvas = CanvasSchema.parse({ ...base, nodes: createBlock(base, "hero")!.nodes });
    const original = globalThis.fetch;
    // pictures are fetched into public/ during export; this test only reads the source files
    globalThis.fetch = (async (url: string) => new Response(String(url).endsWith(".svg") ? "<svg xmlns='http://www.w3.org/2000/svg'/>" : new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))) as typeof fetch;
    let files: Awaited<ReturnType<typeof exportProjectFiles>>;
    try {
      files = await exportProjectFiles(createSiteCandidate(canvas).page);
    } finally {
      globalThis.fetch = original;
    }
    const paths = new Set(files.map((f) => f.path));
    const source = new Map(files.filter((f) => typeof f.content === "string").map((f) => [f.path, f.content as string]));
    const missing: string[] = [];
    const seen = new Set<string>();
    const visit = (path: string) => {
      if (seen.has(path)) return;
      seen.add(path);
      const text = source.get(path);
      if (text === undefined) return;
      const dir = path.slice(0, path.lastIndexOf("/") + 1);
      for (const [, spec] of text.matchAll(/(?:from\s+|import\s+)["'](\.\/[^"'?]+)(?:\?[^"']*)?["']/g)) {
        const base = dir + spec.slice(2);
        const hit = [base, base + ".ts", base + ".tsx"].find((c) => paths.has(c));
        if (!hit) missing.push(`${path} → ${spec}`);
        else visit(hit);
      }
    };
    visit("src/main.tsx");
    expect(missing).toEqual([]);
    expect(paths.has("src/Interact.tsx")).toBe(true);
    expect(paths.has("src/World3D.tsx")).toBe(true);
  });
});
