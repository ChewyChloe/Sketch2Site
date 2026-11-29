import type { CanvasNode, CanvasSpec } from "./spec";

// What the author's draft says about layout, read from positions (never stored, never sent to
// the model as coordinates). In 「保留構圖，優化設計」 (layoutMode "keep") the site keeps it: the
// section order, how many items sit side by side, and which side a picture is on relative to
// the text. layoutCheck.ts compares a built site against it.

export type LayoutFreedom = "exact" | "keep" | "recompose";
/** preserve → exact positions; keep → same composition, refined; reflow → the AI may recompose. */
export const freedomOf = (canvas: Pick<CanvasSpec, "metadata">): LayoutFreedom =>
  canvas.metadata.layoutMode === "reflow" ? "recompose" : canvas.metadata.layoutMode === "keep" ? "keep" : "exact";
/** The site is built as responsive sections (not absolute positions). */
export const responsiveLayout = (canvas: Pick<CanvasSpec, "metadata">) => freedomOf(canvas) !== "exact";

export type Box = Pick<CanvasNode, "x" | "y" | "width" | "height">;
const union = (list: readonly Box[]): Box => {
  const x = Math.min(...list.map((b) => b.x)), y = Math.min(...list.map((b) => b.y));
  return { x, y, width: Math.max(...list.map((b) => b.x + b.width)) - x, height: Math.max(...list.map((b) => b.y + b.height)) - y };
};
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** Where a picture sits relative to the text beside it: start (left), end (right), above or below. */
export function pictureSide(picture: Box, text: readonly Box[]): "start" | "end" | "above" | "below" {
  if (!text.length) return "end";
  const t = union(text);
  // Mostly sharing the same columns: stacked; otherwise side by side.
  const shared = overlap(picture.x, picture.x + picture.width, t.x, t.x + t.width) / Math.min(picture.width, t.width);
  if (shared > 0.35) return picture.y + picture.height / 2 < t.y + t.height / 2 ? "above" : "below";
  return picture.x + picture.width / 2 < t.x + t.width / 2 ? "start" : "end";
}

/** Rows of items as laid out (items sharing most of their height are one row), top to bottom. */
export function rowsOf<T extends Box>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (const n of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.find((r) => { const u = union(r); return overlap(n.y, n.y + n.height, u.y, u.y + u.height) > Math.min(n.height, u.height) * 0.5; });
    if (row) row.push(n); else rows.push([n]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

/** How many items sit side by side in the widest row (1–3: what a site row can hold). */
export function columnsOf(items: readonly Box[]): 1 | 2 | 3 {
  if (items.length < 2) return 1;
  return Math.min(3, Math.max(...rowsOf(items).map((r) => r.length))) as 1 | 2 | 3;
}

/** Relative width of the picture column next to text: wide pictures get the larger share. */
export function splitRatio(picture: Box, text: readonly Box[], side: "start" | "end"): "equal" | "left" | "right" {
  const t = union(text), share = picture.width / (picture.width + t.width);
  if (share > 0.58) return side === "start" ? "left" : "right";
  if (share < 0.42) return side === "start" ? "right" : "left";
  return "equal";
}
