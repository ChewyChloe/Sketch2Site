import { describe, expect, it } from "vitest";
import { contrast, readableColour } from "./contrastGuard";

const c = (r: number, g: number, b: number) => ({ r, g, b, a: 1 });
describe("contrast floor", () => {
  it("leaves readable text alone", () => {
    expect(readableColour(c(20, 20, 20), c(255, 255, 255), 4.5)).toBeNull();
  });
  it("lifts a light-page grey on a dark opening just enough (C: 3.62)", () => {
    const grey = c(107, 107, 107), dark = c(13, 13, 13);
    expect(contrast(grey, dark)).toBeLessThan(4.5);
    const out = readableColour(grey, dark, 4.5)!;
    expect(contrast(out, dark)).toBeGreaterThanOrEqual(4.5);
    // Moved toward white, not jumped to it: still a grey.
    expect(out.r).toBeLessThan(220);
  });
  it("darkens pale text on a light page", () => {
    const out = readableColour(c(200, 200, 200), c(250, 248, 240), 4.5)!;
    expect(contrast(out, c(250, 248, 240))).toBeGreaterThanOrEqual(4.5);
  });
  it("large text needs 3:1 only", () => {
    expect(readableColour(c(130, 130, 130), c(255, 255, 255), 3)).toBeNull();
  });
});
