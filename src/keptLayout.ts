import type { PageNode, PageSpec } from "./pageSpec";
import { layoutHost } from "./sectionLayout";

// A site that keeps the draft's composition (保留構圖) draws every element at its draft position
// (page.draftLayout). The first generation respects that composition; after it, the owner may still
// ask for another arrangement, bigger pictures or more room on the site itself (2026-12-01: such
// edits were refused with 「要在草稿上改」). When a section's arrangement, spacing or picture size
// changes, this recomputes the positions of that section's elements, moves what is below to make
// or take up room, and leaves every other element exactly where it was. The draft follows the same
// positions (placeDraftFromSite), so site and draft stay one composition.

type Item = { id: string; x: number; y: number; width: number; height: number; zIndex: number };
type Layout = { width: 1440; height: number; items: Item[] };
type View = { sections: PageNode[]; draftLayout?: Layout };

const gapPx = { small: 12, medium: 24, large: 40 } as const;
const basePad = 104; // the theme's largest section padding, the step before explicit pixels
const idsOf = (n: PageNode): string[] => [n.id, ...(n.children ?? []).flatMap(idsOf)];
const find = (n: PageNode, pred: (n: PageNode) => boolean): PageNode | undefined => (pred(n) ? n : n.children?.map((c) => find(c, pred)).find(Boolean));
/** The placed element a site child stands for: itself, or the first placed element inside it. */
const placedOf = (n: PageNode, items: Map<string, Item>): Item | undefined => items.get(n.id) ?? (n.children ?? []).map((c) => placedOf(c, items)).find(Boolean);

/** What about a section decides where its elements sit. */
function shape(section: PageNode) {
  const host = layoutHost(section), box = find(section, (n) => n.type === "container");
  return JSON.stringify({
    a: section.sectionLayout?.arrangement ?? null, bleed: !!section.sectionLayout?.fullBleed, pad: section.space?.padBlock ?? null,
    cols: host.columns ?? null, gap: host.style.gap, width: box?.style.width ?? null,
    order: (host.children ?? []).map((c) => c.id), frames: idsOf(section).length && (function frames(n: PageNode): unknown[] { return [n.type === "image" ? n.frame ?? null : undefined, ...(n.children ?? []).flatMap(frames)].filter((x) => x !== undefined); })(section),
  });
}

function relayoutSection(layout: Layout, before: PageNode | undefined, after: PageNode): Layout {
  const items = new Map(layout.items.map((i) => [i.id, { ...i }]));
  const mine = idsOf(after).map((id) => items.get(id)).filter((i): i is Item => !!i);
  if (!mine.length) return layout;
  const oldTop = Math.min(...mine.map((i) => i.y)), oldBottom = Math.max(...mine.map((i) => i.y + i.height));
  const host = layoutHost(after), a = after.sectionLayout?.arrangement;
  const group = (host.children ?? []).map((c) => placedOf(c, items)).filter((i): i is Item => !!i);
  // 1. The main group in rows of equal columns, in the site's order.
  if (group.length >= 2) {
    const rowNow = group.filter((i) => Math.abs(i.y - Math.min(...group.map((g) => g.y))) < 24).length;
    const cols = Math.max(1, Math.min(4, a?.mode === "stack" ? 1 : a?.mode === "split" ? 2 : a && "columns" in a ? a.columns : host.columns ?? rowNow));
    const gap = gapPx[(a && "gap" in a ? a.gap : host.style.gap) as keyof typeof gapPx] ?? 24;
    const box = find(after, (n) => n.type === "container"), wasBox = before && find(before, (n) => n.type === "container");
    const wide = !!after.sectionLayout?.fullBleed || (box?.style.width === "full" && !!wasBox && wasBox.style.width !== "full");
    const left = wide ? 40 : Math.min(...group.map((i) => i.x)), right = wide ? 1400 : Math.max(...group.map((i) => i.x + i.width));
    const width = Math.max(80, Math.floor((right - left - gap * (cols - 1)) / cols));
    const kinds = new Map((host.children ?? []).map((c) => [placedOf(c, items)?.id, find(c, (n) => n.type === "image") ? "image" : "other"]));
    let y = Math.min(...group.map((i) => i.y));
    for (let r = 0; r < group.length; r += cols) {
      const row = group.slice(r, r + cols);
      // Pictures keep their shape; text keeps its height.
      const sized = row.map((i) => ({ i, h: kinds.get(i.id) === "image" ? Math.min(1200, Math.max(40, Math.round(i.height * width / i.width))) : i.height }));
      sized.forEach(({ i, h }, c) => { i.x = left + c * (width + gap); i.y = y; i.width = width; i.height = h; });
      y += Math.max(...sized.map((s) => s.h)) + gap;
    }
  }
  // 2. A single picture resized on its own (its frame changed).
  if (before) for (const id of idsOf(after)) {
    const now = find(after, (n) => n.id === id), was = find(before, (n) => n.id === id), item = items.get(id);
    if (!item || now?.type !== "image" || !now.frame || !was?.frame || group.includes(item)) continue;
    const k = now.frame.w / was.frame.w;
    if (Math.abs(k - 1) < 0.01) continue;
    const width = Math.max(80, Math.min(1440 - item.x, Math.round(item.width * k)));
    item.height = Math.min(1200, Math.max(40, Math.round(item.height * width / item.width))); item.width = width;
  }
  // 3. Room above and below: the section moves down by the extra, and so does what follows.
  const pad = (after.space?.padBlock ?? basePad) - (before?.space?.padBlock ?? basePad);
  if (pad) for (const i of mine.map((m) => items.get(m.id)!)) i.y += pad;
  // 4. What sat below the section keeps its distance to it.
  const now = idsOf(after).map((id) => items.get(id)).filter((i): i is Item => !!i);
  const shift = Math.max(...now.map((i) => i.y + i.height)) + pad - oldBottom;
  const inside = new Set(now.map((i) => i.id));
  if (shift) for (const i of items.values()) if (!inside.has(i.id) && i.y >= oldBottom - 1 && i.y >= oldTop) i.y += shift;
  const all = [...items.values()];
  const top = Math.min(0, ...all.map((i) => i.y));
  for (const i of all) { i.y = Math.max(0, Math.min(4800 - i.height, i.y - top)); i.x = Math.max(0, Math.min(1440 - i.width, i.x)); }
  const height = Math.max(1200, Math.min(4800, Math.ceil(Math.max(...all.map((i) => i.y + i.height)) + 80)));
  return { ...layout, height: Math.max(height, shift < 0 ? height : layout.height), items: layout.items.map((i) => items.get(i.id)!) };
}

/** The page with draft positions following every section whose arrangement, spacing or picture size changed. */
export function relayoutKept(before: PageSpec, after: PageSpec): PageSpec {
  const views = (p: PageSpec): View[] => [{ sections: p.sections, draftLayout: p.draftLayout }, ...(p.subpages ?? [])];
  const was = views(before);
  const next = views(after).map((view, v) => {
    if (!view.draftLayout) return view.draftLayout;
    let layout = view.draftLayout;
    for (const section of view.sections) {
      const old = was[v]?.sections.find((s) => s.id === section.id);
      if (!old || section.lock?.layout || shape(old) === shape(section)) continue;
      layout = relayoutSection(layout, old, section);
    }
    return layout;
  });
  if (next.every((l, v) => l === views(after)[v].draftLayout)) return after;
  return { ...after, ...(next[0] ? { draftLayout: next[0] } : {}), ...(after.subpages ? { subpages: after.subpages.map((p, i) => (next[i + 1] ? { ...p, draftLayout: next[i + 1] } : p)) } : {}) };
}

/** Draft positions that differ between two versions of a site, by element id. */
export function movedPlacements(before: PageSpec, after: PageSpec): Map<string, Item> {
  const all = (p: PageSpec) => [p.draftLayout, ...(p.subpages ?? []).map((s) => s.draftLayout)].flatMap((l) => l?.items ?? []);
  const old = new Map(all(before).map((i) => [i.id, i]));
  const out = new Map<string, Item>();
  for (const i of all(after)) { const o = old.get(i.id); if (!o || o.x !== i.x || o.y !== i.y || o.width !== i.width || o.height !== i.height) out.set(i.id, i); }
  return out;
}
