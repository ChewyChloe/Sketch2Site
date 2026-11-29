import { describe, expect, it } from "vitest";
import { hintsFromLooks, lookOf } from "./screenshotLook";

const page = (w: number, h: number, paint: (x: number, y: number) => [number, number, number]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = paint(x, y); const i = (y * w + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  return d;
};
describe("measuring a screenshot without AI", () => {
  it("a light page with one red accent and lots of ground is light, duo, airy", () => {
    const d = page(200, 300, (x, y) => (y < 40 && x < 120 ? [200, 30, 40] : [248, 244, 236]));
    const l = lookOf(1, d, 200, 300);
    expect(l).toMatchObject({ lightness: "light", colorMode: "duo", space: "airy" });
    expect(l.palette[0]).toBe("#f8f4ec");
  });
  it("a dark, busy, many-coloured page is dark, multi, dense", () => {
    const colours: [number, number, number][] = [[20, 20, 24], [220, 40, 40], [40, 160, 70], [40, 80, 220], [230, 190, 30]];
    const d = page(200, 200, (x, y) => colours[(Math.floor(x / 10) + Math.floor(y / 10)) % 5]);
    expect(lookOf(2, d, 200, 200)).toMatchObject({ lightness: "dark", colorMode: "multi", space: "dense" });
  });
  it("votes like the board: excluded cases do not count, liked count double", () => {
    const looks = [{ n: 1, lightness: "light", colorMode: "mono", space: "airy", palette: [] }, { n: 2, lightness: "dark", colorMode: "multi", space: "dense", palette: [] }, { n: 3, lightness: "dark", colorMode: "multi", space: "dense", palette: [] }] as const;
    expect(hintsFromLooks(looks as never)).toEqual({ lightness: "dark", colorMode: "multi", space: "dense" });
    expect(hintsFromLooks(looks as never, { 1: { like: true }, 3: { exclude: true } })).toEqual({ lightness: "light", colorMode: "mono", space: "airy" });
  });
});
