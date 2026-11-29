import type { CanvasNode, CanvasSpec } from "./spec";

// Slide-editor style layout tools for the draft canvas: smart guides with
// snapping, layer order, align / distribute and lock. All pure functions.

export type Box = { x: number; y: number; width: number; height: number };
export type Guide = { axis: "v" | "h"; pos: number; from: number; to: number };

const edgesX = (b: Box) => [b.x, b.x + b.width / 2, b.x + b.width];
const edgesY = (b: Box) => [b.y, b.y + b.height / 2, b.y + b.height];

/**
 * Snaps a moving box to the canvas centre/edges and to other elements' edges and
 * centres (within `threshold` canvas px). Returns the snapped position and the
 * guide lines to draw.
 */
export function snapBox(box: Box, others: readonly Box[], canvas: { width: number; height: number }, threshold: number) {
  const targetsX = [0, canvas.width / 2, canvas.width, ...others.flatMap(edgesX)];
  const targetsY = [0, canvas.height / 2, canvas.height, ...others.flatMap(edgesY)];
  const best = (mine: number[], targets: number[]) => {
    let hit: { delta: number; at: number } | null = null;
    for (const m of mine)
      for (const t of targets) {
        const delta = t - m;
        if (Math.abs(delta) <= threshold && (!hit || Math.abs(delta) < Math.abs(hit.delta))) hit = { delta, at: t };
      }
    return hit;
  };
  const sx = best(edgesX(box), targetsX), sy = best(edgesY(box), targetsY);
  const x = box.x + (sx?.delta ?? 0), y = box.y + (sy?.delta ?? 0);
  const snapped = { ...box, x, y };
  const guides: Guide[] = [];
  // Draw every line the snapped box now touches, spanning the boxes that share it.
  const span = (axis: "v" | "h", pos: number) => {
    const all = [snapped, ...others].filter((b) => (axis === "v" ? edgesX(b) : edgesY(b)).some((e) => Math.abs(e - pos) < 0.5));
    const lo = Math.min(...all.map((b) => (axis === "v" ? b.y : b.x)));
    const hi = Math.max(...all.map((b) => (axis === "v" ? b.y + b.height : b.x + b.width)));
    const isCanvas = pos === (axis === "v" ? canvas.width / 2 : canvas.height / 2) && all.length === 1;
    guides.push({ axis, pos, from: isCanvas ? 0 : lo, to: isCanvas ? (axis === "v" ? canvas.height : canvas.width) : hi });
  };
  if (sx) span("v", sx.at);
  if (sy) span("h", sy.at);
  return { x, y, guides };
}

export type LayerMove = "forward" | "backward" | "front" | "back";
/** Changes drawing order (later = on top) for the selected elements, keeping their relative order. */
export function reorder(canvas: CanvasSpec, ids: readonly string[], move: LayerMove): CanvasSpec {
  const pick = new Set(ids);
  const nodes = [...canvas.nodes];
  if (!nodes.some((n) => pick.has(n.id))) return canvas;
  if (move === "front" || move === "back") {
    const chosen = nodes.filter((n) => pick.has(n.id)), rest = nodes.filter((n) => !pick.has(n.id));
    return { ...canvas, nodes: move === "front" ? [...rest, ...chosen] : [...chosen, ...rest] };
  }
  const order = move === "forward" ? [...nodes.keys()].reverse() : [...nodes.keys()];
  for (const i of order) {
    const j = move === "forward" ? i + 1 : i - 1;
    if (j < 0 || j >= nodes.length || !pick.has(nodes[i].id) || pick.has(nodes[j].id)) continue;
    [nodes[i], nodes[j]] = [nodes[j], nodes[i]];
  }
  return { ...canvas, nodes };
}

export type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
/** Aligns the selection to its own bounds (or a single element to the canvas). Locked elements stay put. */
export function alignSelection(canvas: CanvasSpec, ids: readonly string[], mode: AlignMode): CanvasSpec {
  const chosen = canvas.nodes.filter((n) => ids.includes(n.id) && !n.locked);
  if (!chosen.length) return canvas;
  const single = canvas.nodes.filter((n) => ids.includes(n.id)).length === 1;
  const bounds = single
    ? { x: 0, y: 0, width: canvas.metadata.width, height: canvas.metadata.height }
    : (() => {
        const all = canvas.nodes.filter((n) => ids.includes(n.id));
        const x = Math.min(...all.map((n) => n.x)), y = Math.min(...all.map((n) => n.y));
        return { x, y, width: Math.max(...all.map((n) => n.x + n.width)) - x, height: Math.max(...all.map((n) => n.y + n.height)) - y };
      })();
  const place = (n: CanvasNode): Partial<CanvasNode> => {
    switch (mode) {
      case "left": return { x: bounds.x };
      case "hcenter": return { x: Math.round(bounds.x + (bounds.width - n.width) / 2) };
      case "right": return { x: bounds.x + bounds.width - n.width };
      case "top": return { y: bounds.y };
      case "vcenter": return { y: Math.round(bounds.y + (bounds.height - n.height) / 2) };
      case "bottom": return { y: bounds.y + bounds.height - n.height };
    }
  };
  const moved = new Map(chosen.map((n) => [n.id, { ...n, ...place(n) }]));
  return { ...canvas, nodes: canvas.nodes.map((n) => moved.get(n.id) ?? n) };
}

/** Spreads three or more elements so the gaps between them are equal. */
export function distribute(canvas: CanvasSpec, ids: readonly string[], axis: "h" | "v"): CanvasSpec {
  const all = canvas.nodes.filter((n) => ids.includes(n.id));
  if (all.length < 3) return canvas;
  const pos = (n: CanvasNode) => (axis === "h" ? n.x : n.y), size = (n: CanvasNode) => (axis === "h" ? n.width : n.height);
  const sorted = [...all].sort((a, b) => pos(a) - pos(b));
  const start = pos(sorted[0]), end = Math.max(...sorted.map((n) => pos(n) + size(n)));
  const gap = (end - start - sorted.reduce((s, n) => s + size(n), 0)) / (sorted.length - 1);
  const moved = new Map<string, CanvasNode>();
  let at = start;
  for (const n of sorted) {
    if (!n.locked) moved.set(n.id, { ...n, [axis === "h" ? "x" : "y"]: Math.round(at) });
    at += size(n) + gap;
  }
  return { ...canvas, nodes: canvas.nodes.map((n) => moved.get(n.id) ?? n) };
}

/** Locks the selection, or unlocks it when every selected element is already locked. */
export function toggleLock(canvas: CanvasSpec, ids: readonly string[]): { canvas: CanvasSpec; locked: boolean } {
  const chosen = canvas.nodes.filter((n) => ids.includes(n.id));
  const lock = !chosen.every((n) => n.locked);
  return {
    locked: lock,
    canvas: {
      ...canvas,
      nodes: canvas.nodes.map((n) => {
        if (!ids.includes(n.id)) return n;
        if (lock) return { ...n, locked: true };
        const { locked: _l, ...rest } = n;
        void _l;
        return rest;
      }),
    },
  };
}

/**
 * Text boxes grow (or shrink) to fit their text. When a box grows, everything
 * directly below it on the same page (overlapping horizontally) moves down by the
 * same amount, so nothing ends up on top of anything else. The canvas grows in
 * 600px steps when needed. Returns the canvas unchanged when nothing moves.
 */
export function fitHeights(canvas: CanvasSpec, heights: ReadonlyMap<string, number>, maxHeight: number, samePage: (a: CanvasNode, b: CanvasNode) => boolean = () => true): CanvasSpec {
  let nodes = canvas.nodes.map((n) => ({ ...n }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const changed = [...heights.entries()]
    .map(([id, h]) => ({ node: byId.get(id)!, h: Math.max(40, Math.min(1200, Math.round(h))) }))
    .filter(({ node, h }) => node && node.height !== h)
    .sort((a, b) => a.node.y - b.node.y);
  if (!changed.length) return canvas;
  for (const { node, h } of changed) {
    const oldBottom = node.y + node.height, delta = h - node.height;
    node.height = h;
    if (delta <= 0) continue;
    // What sits below the grown box moves down with it; so does anything in the same row of the
    // same group as an element that moves (three photos in a row, 2×2 cards), or the row would
    // break apart. Ungrouped side columns stay where they are.
    const below = nodes.filter((o) => o !== node && !(heights.has(o.id) && o.y < node.y) && samePage(node, o) && o.y >= oldBottom - 4);
    const moving = new Set(below.filter((o) => o.x < node.x + node.width && o.x + o.width > node.x));
    for (let grew = true; grew; ) {
      grew = false;
      for (const o of below) if (!moving.has(o) && o.groupId && [...moving].some((m) => m.groupId === o.groupId && o.y < m.y + m.height && o.y + o.height > m.y)) { moving.add(o); grew = true; }
    }
    for (const o of moving) o.y += delta;
  }
  const bottom = Math.max(...nodes.map((n) => n.y + n.height));
  let height = canvas.metadata.height;
  if (bottom > height) height = Math.min(maxHeight, Math.ceil(bottom / 600) * 600);
  // Anything that would fall off the canvas stays at the bottom edge.
  nodes = nodes.map((n) => (n.y + n.height > height ? { ...n, y: Math.max(0, height - n.height) } : n));
  return { ...canvas, metadata: { ...canvas.metadata, height }, nodes };
}

/** A measured gap: a line from (x1, y1) to (x2, y2) and its length in canvas px. */
export type Spacing = { axis: "h" | "v"; x1: number; y1: number; x2: number; y2: number; length: number };
/**
 * Distances from a box to the nearest element on each side (one that overlaps it across that
 * side), or to the canvas edge when nothing is there. Shown while Alt is held.
 */
export function spacingAround(box: Box, others: readonly Box[], canvas: { width: number; height: number }): Spacing[] {
  const overlapsV = (o: Box) => o.y < box.y + box.height && o.y + o.height > box.y;
  const overlapsH = (o: Box) => o.x < box.x + box.width && o.x + o.width > box.x;
  const midV = (o?: Box) => (o ? (Math.max(box.y, o.y) + Math.min(box.y + box.height, o.y + o.height)) / 2 : box.y + box.height / 2);
  const midH = (o?: Box) => (o ? (Math.max(box.x, o.x) + Math.min(box.x + box.width, o.x + o.width)) / 2 : box.x + box.width / 2);
  const out: Spacing[] = [];
  const left = others.filter((o) => overlapsV(o) && o.x + o.width <= box.x).sort((a, b) => b.x + b.width - (a.x + a.width))[0];
  const right = others.filter((o) => overlapsV(o) && o.x >= box.x + box.width).sort((a, b) => a.x - b.x)[0];
  const top = others.filter((o) => overlapsH(o) && o.y + o.height <= box.y).sort((a, b) => b.y + b.height - (a.y + a.height))[0];
  const bottom = others.filter((o) => overlapsH(o) && o.y >= box.y + box.height).sort((a, b) => a.y - b.y)[0];
  const push = (s: Omit<Spacing, "length">) => { const length = Math.round(Math.abs(s.x2 - s.x1) + Math.abs(s.y2 - s.y1)); if (length > 0) out.push({ ...s, length }); };
  push({ axis: "h", x1: left ? left.x + left.width : 0, x2: box.x, y1: midV(left), y2: midV(left) });
  push({ axis: "h", x1: box.x + box.width, x2: right ? right.x : canvas.width, y1: midV(right), y2: midV(right) });
  push({ axis: "v", y1: top ? top.y + top.height : 0, y2: box.y, x1: midH(top), x2: midH(top) });
  push({ axis: "v", y1: box.y + box.height, y2: bottom ? bottom.y : canvas.height, x1: midH(bottom), x2: midH(bottom) });
  return out;
}

/** Canvas-space gaps to a specific hovered box, including padding to an enclosing container. */
export function spacingTo(box: Box, target: Box): Spacing[] {
  const result: Spacing[] = [];
  const add = (axis: "h" | "v", start: number, end: number, cross: number) => {
    const length = Math.round(Math.abs(end - start));
    if (!length) return;
    result.push(axis === "h" ? { axis, x1: start, x2: end, y1: cross, y2: cross, length }
      : { axis, x1: cross, x2: cross, y1: start, y2: end, length });
  };
  const measure = (axis: "h" | "v", a: number, b: number, c: number, d: number, cross: number) => {
    if (b <= c) add(axis, b, c, cross);
    else if (d <= a) add(axis, d, a, cross);
    else if (c <= a && b <= d) {
      add(axis, c, a, cross);
      add(axis, b, d, cross);
    }
  };
  const midpoint = (a: number, b: number, c: number, d: number) => (Math.max(a, c) + Math.min(b, d)) / 2;
  measure("h", box.x, box.x + box.width, target.x, target.x + target.width, midpoint(box.y, box.y + box.height, target.y, target.y + target.height));
  measure("v", box.y, box.y + box.height, target.y, target.y + target.height, midpoint(box.x, box.x + box.width, target.x, target.x + target.width));
  return result;
}
