import { describe, expect, it } from "vitest";
import { choosePicture, fillPictures, frameRatio, lookWords, series } from "./pictureSearch";
import { CanvasSchema, type CanvasSpec } from "./spec";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const img = (n: number, w: number, h: number, assetId: string, extra = {}) => ({ id: id(n), type: "image", x: 80, y: 80 + n * 300, width: w, height: h, content: "相框" + n, effects: [], parentId: null, assetId, zIndex: n, ...extra });
const brief = (mustBeReal: boolean) => ({ kind: "image-brief" as const, brief: { role: "product", subject: "店裡的蛋糕", style: "photo", direction: "暖色", color: "", light: "", material: "", subjectPosition: "center", negativeSpace: "none", ratio: "4:3", crop: "置中", mobileCrop: "", consistency: "", avoid: "", query: "cake bakery", mustBeReal } });
const draft = (nodes: object[], ai: Record<string, unknown>): CanvasSpec => CanvasSchema.parse({ schemaVersion: 1, constraints: [], metadata: { name: "測試", width: 1440, height: 1800, aiContent: ai }, nodes });

describe("automatic pictures (智慧補全, 自由創作)", () => {
  it("frames that need the author's own photos get unused uploads, closest in shape, each once; locked frames and sample-free frames stay", async () => {
    const used = "/assets/local/" + "a".repeat(64) + ".jpg", wide = "/assets/local/" + "b".repeat(64) + ".jpg", tall = "/assets/local/" + "c".repeat(64) + ".jpg";
    const d = draft([
      img(1, 600, 300, "/assets/samples/cafe.jpg"), // a starter's sample photo: still empty
      img(2, 300, 450, "/assets/workspace.svg"),
      img(3, 400, 300, "/assets/workspace.svg", { locked: true }),
      img(4, 400, 300, used),
    ], { [id(1)]: brief(true), [id(2)]: brief(true), [id(3)]: brief(true) });
    const out = await fillPictures(d, undefined, undefined, { uploads: [{ ref: used, width: 800, height: 600 }, { ref: wide, width: 1600, height: 800 }, { ref: tall, width: 800, height: 1200 }] });
    expect(out.own).toBe(2);
    expect(out.placed.get(id(1))).toBe(wide);
    expect(out.placed.get(id(2))).toBe(tall);
    expect(out.placed.has(id(3))).toBe(false);
    // The picture already used on the page is not used again.
    expect([...out.placed.values()]).not.toContain(used);
  });
  it("searches in the frame's drawn shape with the owner's taste as look words", () => {
    expect(frameRatio(640, 360)).toBe("16:9");
    expect(frameRatio(300, 400)).toBe("3:4");
    expect(lookWords({ style: { temperature: "warm", lightness: "dark", space: "airy", mood: "calm" } as never })).toEqual(["warm", "dark", "minimal"]);
    expect(lookWords({ inspiration: { lightness: "light", space: "airy" } })).toEqual(["bright", "minimal"]);
  });
  // 2026-12-01: both automatic photos on 山腰咖啡 came from one photographer's 「Revolver, Gastown」 set.
  it("prefers another photographer or series; the same series only on the last try, never the same picture", () => {
    const a = { id: "a", creator: "roland", title: "2025-07-19 Revolver, Gastown, Vancouver Pour over coffee" };
    const b = { id: "b", creator: "roland", title: "2025-07-19 Revolver, Gastown, Vancouver Pour over coffee 2" };
    const c = { id: "c", creator: "mika", title: "Morning pour over" };
    const seen = new Set([series(a)]);
    expect(choosePicture([b, c], new Set(["a"]), seen, false)).toBe(c);
    expect(choosePicture([b], new Set(["a"]), seen, false)).toBeUndefined();
    expect(choosePicture([b], new Set(["a"]), seen, true)).toBe(b);
    expect(choosePicture([a], new Set(["a"]), new Set(), true)).toBeUndefined();
  });
});

describe("the session check runs once for callers at the same moment (2026-12-01: picker sources refused)", () => {
  it("two token requests share one check", async () => {
    const { token } = await import("./pictureSearch");
    let calls = 0;
    const was = globalThis.fetch;
    globalThis.fetch = (async () => { calls++; await new Promise((r) => setTimeout(r, 5)); return new Response(JSON.stringify({ csrfToken: "a".repeat(64) })); }) as typeof fetch;
    try {
      const [a, b] = await Promise.all([token(), token()]);
      expect(a).toBe(b);
      expect(calls).toBe(1);
      await token();
      expect(calls).toBe(2);
    } finally { globalThis.fetch = was; }
  });
});

describe("only the owner's own photos go into frames that must show the real thing (2026-12-01)", () => {
  it("a generated or downloaded picture is never used as 「你上傳的照片」", async () => {
    const { markMade, isMade } = await import("./pictureSearch");
    const store = new Map<string, string>();
    const was = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      const generated = "/assets/local/" + "d".repeat(64) + ".jpg", library = "/assets/local/" + "e".repeat(64) + ".jpg", own = "/assets/local/" + "f".repeat(64) + ".jpg";
      markMade(generated);
      expect(isMade(generated)).toBe(true);
      const d = draft([img(1, 400, 300, "/assets/samples/cafe.jpg"), img(2, 400, 300, "/assets/workspace.svg")], { [id(1)]: brief(true), [id(2)]: brief(true) });
      const credited = { ...d, metadata: { ...d.metadata, assetCredits: { [library]: { source: "openverse", id: "x", title: "t", creator: null, creatorUrl: null, license: "cc0", licenseVersion: null, licenseUrl: null, landingUrl: "https://openverse.org/image/x", provider: "flickr" } } } } as CanvasSpec;
      const out = await fillPictures(credited, undefined, undefined, { uploads: [generated, library, own].map((ref) => ({ ref, width: 800, height: 600 })) });
      expect([...out.placed.values()]).toEqual([own]);
      expect(out.needOwn).toBe(1);
    } finally { (globalThis as { localStorage?: unknown }).localStorage = was; }
  });
});

describe("a picture that is a blur all over is not placed (two real macro shots, 2026-12-01)", () => {
  it("measures edges: a flat or softly graded picture is low, a detailed one is high", async () => {
    const { detailScore, minDetail } = await import("./pictureSearch");
    const w = 64, h = 48;
    const soft = Uint8Array.from({ length: w * h }, (_, i) => 100 + ((i % w) / w) * 40);
    const sharp = Uint8Array.from({ length: w * h }, (_, i) => (((i % w) >> 2) + (Math.floor(i / w) >> 2)) % 2 ? 220 : 40);
    expect(detailScore(soft, w, h)).toBeLessThan(minDetail);
    expect(detailScore(sharp, w, h)).toBeGreaterThan(minDetail);
  });
});
