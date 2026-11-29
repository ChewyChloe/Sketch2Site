import { z } from "zod";

// 上網找靈感, stage 4 without AI (2026-11-29): what a screenshot shows, measured from its pixels in
// the browser: light or dark, how many colours carry it, how much empty space, and its palette.
// Facts about pixels only; it does not judge composition or type (the AI analysis does that).

export const LookSchema = z.object({
  n: z.number().int().min(1).max(8),
  lightness: z.enum(["light", "dark"]),
  colorMode: z.enum(["mono", "duo", "multi"]),
  space: z.enum(["airy", "balanced", "dense"]),
  palette: z.array(z.string().regex(/^#[0-9a-f]{6}$/)).max(5),
}).strict();
export type Look = z.infer<typeof LookSchema>;

const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
function hsl(r: number, g: number, b: number) {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) { const R = r / 255, G = g / 255, B = b / 255; h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4; h = (h * 60 + 360) % 360; }
  return { h, s, l };
}
/** Measures RGBA pixels (any size, read row by row). */
export function lookOf(n: number, data: ArrayLike<number>, width: number, height: number): Look {
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 20000)));
  const buckets = new Map<string, { r: number; g: number; b: number; c: number }>();
  const hues = new Array(12).fill(0);
  let total = 0, light = 0, colourful = 0;
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    total++;
    const { h, s, l } = hsl(r, g, b);
    light += l;
    if (s > 0.28 && l > 0.12 && l < 0.92) { colourful++; hues[Math.floor(h / 30)]++; }
    const key = [r, g, b].map((v) => v >> 5).join();
    const e = buckets.get(key) ?? { r: 0, g: 0, b: 0, c: 0 };
    e.r += r; e.g += g; e.b += b; e.c++; buckets.set(key, e);
  }
  const ranked = [...buckets.values()].sort((a, b) => b.c - a.c);
  const background = ranked[0];
  // Empty space: the share of the most common colour (the page's ground) and its near neighbours.
  const bg = background ? [background.r / background.c, background.g / background.c, background.b / background.c] : [255, 255, 255];
  let ground = 0;
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const i = (y * width + x) * 4;
    if (Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) < 36) ground++;
  }
  const groundShare = ground / Math.max(1, total);
  const hueCount = hues.filter((c) => c / Math.max(1, total) > 0.025).length;
  return LookSchema.parse({
    n,
    lightness: light / Math.max(1, total) >= 0.5 ? "light" : "dark",
    colorMode: colourful / Math.max(1, total) < 0.04 || hueCount <= 1 ? (hueCount === 1 ? "duo" : "mono") : hueCount <= 2 ? "duo" : "multi",
    space: groundShare > 0.55 ? "airy" : groundShare > 0.3 ? "balanced" : "dense",
    palette: ranked.slice(0, 5).map((e) => hex(e.r / e.c, e.g / e.c, e.b / e.c)),
  });
}
/** Reads a JPEG data URL in the browser and measures it. */
export async function lookOfImage(n: number, dataUrl: string): Promise<Look | null> {
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("unreadable")); img.src = dataUrl; });
    const w = Math.min(320, img.naturalWidth), h = Math.round(img.naturalHeight * (w / img.naturalWidth));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    return lookOf(n, ctx.getImageData(0, 0, w, h).data, w, h);
  } catch { return null; }
}
/** What measured looks teach (light, colours, space), weighted like the AI board: liked counts double. */
export function hintsFromLooks(looks: readonly Look[], choices: Record<number, { like?: boolean; exclude?: boolean }> = {}) {
  const vote = (f: "lightness" | "colorMode" | "space") => {
    const m = new Map<string, number>();
    for (const l of looks) { const c = choices[l.n] ?? {}; if (c.exclude) continue; m.set(l[f], (m.get(l[f]) ?? 0) + (c.like ? 2 : 1)); }
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const out: { lightness?: Look["lightness"]; colorMode?: Look["colorMode"]; space?: Look["space"] } = {};
  const l = vote("lightness"), c = vote("colorMode"), s = vote("space");
  if (l) out.lightness = l as Look["lightness"];
  if (c) out.colorMode = c as Look["colorMode"];
  if (s) out.space = s as Look["space"];
  return out;
}
