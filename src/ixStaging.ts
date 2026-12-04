import { z } from "zod";

// How the flat, interactive kind of site stages its page, chosen per site by its direction
// (2026-12-04, owner: "they all look the same, is this a template?"). Drawn by Interact.tsx.
/** The opening: a full-bleed picture, words beside a framed picture, a poster of large type around a cut-out picture, or the choices as picture tiles. */
export const ixOpens = ["full", "split", "poster", "tiles"] as const;
/** The mark that travels down the page with the scroll. */
export const ixMarks = ["ribbon", "beads", "count", "rule"] as const;
/** How one screen gives way to the next. */
export const ixCuts = ["cover", "wipe", "zoom", "turn"] as const;
/** How a screen's parts come together as it arrives. */
export const ixBuilds = ["rise", "fan", "drop", "slide"] as const;
export type IxStaging = { open?: (typeof ixOpens)[number]; mark?: (typeof ixMarks)[number]; cut?: (typeof ixCuts)[number]; build?: (typeof ixBuilds)[number] };
/** A staging for ideas that named none (older sites): steady for the same words, varied between sites. */
export function stagingFor(seed: string, given: IxStaging = {}): Required<IxStaging> {
  let h = 7; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { open: given.open ?? ixOpens[h % 4], mark: given.mark ?? ixMarks[(h >>> 3) % 4], cut: given.cut ?? ixCuts[(h >>> 6) % 4], build: given.build ?? ixBuilds[(h >>> 9) % 4] };
}

// Written by the direction itself, in numbers (2026-12-04, owner: "the API should do it, not you").
// A shot is the camera on one screen: the pose it arrives from and the pose it leaves to, with the
// screen at rest in between. zoom 1 = at rest; x and y in percent of the screen; tilt in degrees.
const n = (min: number, max: number) => z.number().min(min).max(max);
const IxPoseSchema = z.object({ zoom: n(0.6, 1.6), x: n(-25, 25), y: n(-25, 25), tilt: n(-14, 14) }).strict();
export const IxShotSchema = z.object({ from: IxPoseSchema, to: IxPoseSchema }).strict();
export type IxShot = z.infer<typeof IxShotSchema>;
export const ixCarryKinds = ["picture", "word", "shape"] as const;
export const ixCarryShapes = ["circle", "square", "arch", "ring"] as const;
// One thing that stays on screen from the opening to the end and changes place, size, turn and
// roundness from one screen to the next (stops: the opening first, then one per screen; x and y
// are its centre in percent of the window, size in percent of the window's width).
const IxStopSchema = z.object({ x: n(-10, 110), y: n(-10, 110), size: n(4, 46), turn: n(-180, 180), round: n(0, 50) }).strict();
export const IxCarrySchema = z.object({ what: z.enum(ixCarryKinds), word: z.string().trim().max(4).nullable(), shape: z.enum(ixCarryShapes).nullable(), stops: z.array(IxStopSchema).min(2).max(8) }).strict();
export type IxCarry = z.infer<typeof IxCarrySchema>;
// A screen composed freely by the direction (2026-12-04, owner: "the AI gets the request, what it
// found on the web and its own ideas, not a fixed template"): no named layouts. For every screen
// (the opening first, then one per section) it says where each of that screen's own parts sits:
// x and y = the part's centre and w = its width, in percent of the screen; h = a picture's height
// in percent of the screen's height (0 = as it comes); turn in degrees; round = a picture's corner
// rounding (50 = a circle); from = where the part comes in from (zoom = its size then, x and y =
// how far away in percent of the screen, tilt = its turn then).
export const ixPartKinds = ["title", "text", "picture", "items", "action", "choice"] as const;
export const IxPartSchema = z.object({ what: z.enum(ixPartKinds), x: n(-10, 110), y: n(-10, 110), w: n(4, 110), h: n(0, 110), turn: n(-14, 14), round: n(0, 50), from: IxPoseSchema }).strict();
export type IxPart = z.infer<typeof IxPartSchema>;
export const IxScreenSchema = z.object({ parts: z.array(IxPartSchema).max(6) }).strict();
export type IxScreen = z.infer<typeof IxScreenSchema>;
export type IxDirected = { shots?: IxShot[]; carry?: IxCarry | null; screens?: IxScreen[] };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** The camera on a screen that has arrived by `arrived` (0..1) and been covered by `covered` (0..1). */
export function shotPose(shot: IxShot, arrived: number, covered: number) {
  const a = ease(arrived), c = ease(covered), f = shot.from, t = shot.to;
  return { zoom: mix(f.zoom, 1, a) * mix(1, t.zoom, c), x: mix(f.x, 0, a) + t.x * c, y: mix(f.y, 0, a) + t.y * c, tilt: mix(f.tilt, 0, a) + t.tilt * c };
}
/** Where the carried thing is at `at` screens down the page (1.5 = halfway from the first screen to the second). */
export function carryAt(carry: IxCarry, at: number) {
  const last = carry.stops.length - 1, p = Math.min(last, Math.max(0, at)), i = Math.min(last - 1, Math.floor(p)), k = ease(p - i), a = carry.stops[i], b = carry.stops[i + 1];
  return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), size: mix(a.size, b.size, k), turn: mix(a.turn, b.turn, k), round: mix(a.round, b.round, k) };
}

// Design discipline for screens the direction composed (2026-12-04, owner: "give the AI
// discipline, not templates"). The direction still decides what goes where; its numbers are then
// held to what a designer would hold them to: side margins and twelve columns that every edge
// sits on, a steady vertical rhythm, one tilted piece per screen at most (never running text),
// and one corner rounding for every framed picture on the site.
export const IX_MARGIN = 6, IX_COLUMN = (100 - IX_MARGIN * 2) / 12;
const onColumn = (v: number) => Math.min(100 - IX_MARGIN, Math.max(IX_MARGIN, IX_MARGIN + Math.round((v - IX_MARGIN) / IX_COLUMN) * IX_COLUMN));
const corners = [0, 2, 6] as const;
const corner = (v: number) => corners.reduce((a, c) => (Math.abs(c - v) < Math.abs(a - v) ? c : a), 0 as number);
export function tidyScreens(screens: IxScreen[]): IxScreen[] {
  // The rounding most framed pictures were given (circles stay circles).
  const counts = new Map<number, number>();
  for (const s of screens) for (const p of s.parts) if (p.what === "picture" && p.round < 40) counts.set(corner(p.round), (counts.get(corner(p.round)) ?? 0) + 1);
  const round = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  return screens.map((s) => {
    let keep = -1;
    s.parts.forEach((p, i) => { if ((p.what === "title" || p.what === "picture") && Math.abs(p.turn) >= 1.5 && (keep < 0 || Math.abs(p.turn) > Math.abs(s.parts[keep].turn))) keep = i; });
    return { parts: s.parts.map((p, i) => {
      let l = p.x - p.w / 2, r = p.x + p.w / 2;
      // A picture that runs off both sides is full-bleed; everything else sits on the columns.
      if (p.what === "picture" && p.w >= 94) { l = 0; r = 100; }
      else if (p.what === "action" || p.what === "choice") { const w = r - l; l = Math.min(onColumn(l), 100 - IX_MARGIN - w); r = l + w; }
      else { l = onColumn(l); r = Math.max(onColumn(r), l + IX_COLUMN * 2); if (r > 100 - IX_MARGIN + 0.01) { r = 100 - IX_MARGIN; l = Math.min(l, r - IX_COLUMN * 2); } }
      const words = p.what !== "title" && p.what !== "picture";
      return { ...p, x: (l + r) / 2, w: r - l, y: Math.round(p.y / 2.5) * 2.5, turn: i === keep ? Math.min(8, Math.max(-8, p.turn)) : 0,
        round: p.what === "picture" ? (p.round >= 40 ? 50 : round) : 0, from: words ? { ...p.from, tilt: 0 } : p.from };
    }) };
  });
}
/** Title sizes, as shares of the screen's width: a title takes the largest step that fits what the direction asked for. */
export const ixTitleSteps = [0.02, 0.032, 0.05, 0.08, 0.125] as const;
export const titleStep = (size: number, width: number) => { const s = ixTitleSteps.map((k) => k * width); return [...s].reverse().find((v) => v <= size + 0.5) ?? s[0]; };
/** The carried thing rests where it covers no words: a stop that would sit on a screen's words (or on the last screen's closing line, or the badge) moves to the nearest free corner, and it stays small once past the opening. */
export function tidyCarry(carry: IxCarry, screens: IxScreen[], last: number): IxCarry {
  return { ...carry, stops: carry.stops.map((s, n) => {
    if (n === 0) return s;
    const tall = (what: string) => (what === "title" ? 9 : what === "items" ? 10 : 6);
    const taken = (screens[n]?.parts ?? []).filter((p) => p.what !== "picture").map((p) => ({ l: p.x - p.w / 2 - 2, r: p.x + p.w / 2 + 2, t: p.y - tall(p.what), b: p.y + tall(p.what) }));
    taken.push({ l: 0, r: 20, t: 84, b: 100 });
    if (n === last) taken.push({ l: 12, r: 88, t: 0, b: 22 });
    // Where it was put if that is free, else the nearest free corner or side; smaller when nothing else fits.
    for (const size of [Math.min(s.size, 14), 9, 6]) {
      const hw = size / 2, hh = (size * 16) / 9 / 2;
      const hits = (x: number, y: number) => taken.some((w) => x + hw > w.l && x - hw < w.r && y + hh > w.t && y - hh < w.b);
      if (size === Math.min(s.size, 14) && !hits(s.x, s.y)) return { ...s, size };
      const spot = [[IX_MARGIN + hw, 12 + hh], [100 - IX_MARGIN - hw, 12 + hh], [100 - IX_MARGIN - hw, 90 - hh], [IX_MARGIN + hw, 78 - hh], [100 - IX_MARGIN - hw, 50], [IX_MARGIN + hw, 50]]
        .filter(([x, y]) => !hits(x, y)).sort((a, b) => Math.hypot(a[0] - s.x, a[1] - s.y) - Math.hypot(b[0] - s.x, b[1] - s.y))[0];
      if (spot) return { ...s, size, x: spot[0], y: spot[1] };
    }
    return { ...s, size: 6 };
  }) };
}
