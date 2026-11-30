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
  it("a picture credited to a library is never used as 「你上傳的照片」; uploads are listed only when recorded as the owner's", async () => {
    const library = "/assets/local/" + "e".repeat(64) + ".jpg", own = "/assets/local/" + "f".repeat(64) + ".jpg";
    const d = draft([img(1, 400, 300, "/assets/samples/cafe.jpg"), img(2, 400, 300, "/assets/workspace.svg")], { [id(1)]: brief(true), [id(2)]: brief(true) });
    const credited = { ...d, metadata: { ...d.metadata, assetCredits: { [library]: { source: "openverse", id: "x", title: "t", creator: null, creatorUrl: null, license: "cc0", licenseVersion: null, licenseUrl: null, landingUrl: "https://openverse.org/image/x", provider: "flickr" } } } } as CanvasSpec;
    const out = await fillPictures(credited, undefined, undefined, { uploads: [library, own].map((ref) => ({ ref, width: 800, height: 600 })) });
    expect([...out.placed.values()]).toEqual([own]);
    expect(out.needOwn).toBe(1);
    // With no record of what the owner uploaded (an older browser profile), nothing counts as an upload.
    const { isOwnUpload } = await import("./assets");
    expect(isOwnUpload(own)).toBe(false);
  });
});

describe("picture detail is a hint, not a verdict (2026-12-01)", () => {
  it("only a picture with almost no detail is refused; soft and minimal photos stay possible", async () => {
    const { detailScore, minDetail, lowDetail } = await import("./pictureSearch");
    const w = 64, h = 48;
    const blank = Uint8Array.from({ length: w * h }, () => 128);
    // A soft photograph: broad tones plus the grain every real photo has (deterministic).
    let seed = 7; const grain = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 6;
    const soft = Uint8Array.from({ length: w * h }, (_, i) => 100 + 30 * Math.sin((i % w) / 6) + 20 * Math.cos(Math.floor(i / w) / 5) + grain());
    const sharp = Uint8Array.from({ length: w * h }, (_, i) => (((i % w) >> 2) + (Math.floor(i / w) >> 2)) % 2 ? 220 : 40);
    expect(detailScore(blank, w, h)).toBeLessThan(minDetail);
    // A soft gradient photo is placed (above the floor) but flagged for a look.
    expect(detailScore(soft, w, h)).toBeGreaterThanOrEqual(minDetail);
    expect(detailScore(soft, w, h)).toBeLessThan(lowDetail);
    expect(detailScore(sharp, w, h)).toBeGreaterThan(lowDetail);
    expect(minDetail).toBeLessThan(5.88); // the starter's own soft leaf-shadow photo measures 5.88
  });
});
