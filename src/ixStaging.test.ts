import { describe, expect, it } from "vitest";
import { IX_COLUMN, IX_MARGIN, tidyScreens, titleStep, type IxPart } from "./ixStaging";

const from = { zoom: 1, x: 0, y: 0, tilt: 5 };
const part = (p: Partial<IxPart>): IxPart => ({ what: "text", x: 50, y: 50, w: 30, h: 0, turn: 0, round: 0, from, ...p });
const onGrid = (v: number) => Math.abs(((v - IX_MARGIN) / IX_COLUMN) - Math.round((v - IX_MARGIN) / IX_COLUMN)) < 1e-6;

describe("discipline for screens the direction composed", () => {
  it("puts every edge on the twelve columns inside the margins", () => {
    const [s] = tidyScreens([{ parts: [part({ what: "title", x: 31, w: 47 }), part({ x: 3, w: 9 }), part({ what: "picture", x: 108, w: 40, h: 30 })] }]);
    for (const p of s.parts) { expect(onGrid(p.x - p.w / 2)).toBe(true); expect(onGrid(p.x + p.w / 2)).toBe(true); expect(p.x - p.w / 2).toBeGreaterThanOrEqual(IX_MARGIN - 1e-6); expect(p.x + p.w / 2).toBeLessThanOrEqual(100 - IX_MARGIN + 1e-6); expect(p.w).toBeGreaterThanOrEqual(IX_COLUMN * 2 - 1e-6); }
  });
  it("keeps a full-bleed picture full-bleed", () => {
    const [s] = tidyScreens([{ parts: [part({ what: "picture", x: 50, w: 104, h: 100 })] }]);
    expect(s.parts[0]).toMatchObject({ x: 50, w: 100 });
  });
  it("lets one piece tilt per screen, never running text", () => {
    const [s] = tidyScreens([{ parts: [part({ what: "title", turn: -4 }), part({ what: "picture", turn: 12, h: 30 }), part({ turn: 9 }), part({ what: "items", turn: -6 })] }]);
    expect(s.parts.map((p) => p.turn)).toEqual([0, 8, 0, 0]);
    expect(s.parts[2].from.tilt).toBe(0);
    expect(s.parts[1].from.tilt).toBe(5);
  });
  it("gives every framed picture the same corner and keeps circles", () => {
    const out = tidyScreens([{ parts: [part({ what: "picture", round: 5, h: 20 }), part({ what: "picture", round: 7, h: 20 })] }, { parts: [part({ what: "picture", round: 1, h: 20 }), part({ what: "picture", round: 48, h: 20 }), part({ round: 20 })] }]);
    expect(out.flatMap((s) => s.parts.map((p) => p.round))).toEqual([6, 6, 6, 50, 0]);
  });
  it("sets titles in a few sizes only", () => {
    expect(titleStep(200, 1000)).toBe(125);
    expect(titleStep(79, 1000)).toBe(50);
    expect(titleStep(5, 1000)).toBe(20);
  });
});

describe("the carried thing", () => {
  const stop = (x: number, y: number, size = 15) => ({ x, y, size, turn: 0, round: 2 });
  it("moves off a screen's words and off the last screen's closing line, and stays small", async () => {
    const { tidyCarry } = await import("./ixStaging");
    const screens = [{ parts: [] }, { parts: [part({ what: "title", x: 50, y: 30, w: 60 })] }, { parts: [part({ what: "items", x: 50, y: 60, w: 60 })] }];
    const out = tidyCarry({ what: "picture", word: null, shape: null, stops: [stop(70, 50, 36), stop(50, 30, 30), stop(86, 12)] }, screens, 2);
    expect(out.stops[0]).toEqual(stop(70, 50, 36));
    expect(out.stops[1].size).toBe(14);
    expect(out.stops[1].x < 20 || out.stops[1].x > 80 || out.stops[1].y > 45).toBe(true);
    expect(out.stops[2].y).toBeGreaterThan(22);
  });
});
