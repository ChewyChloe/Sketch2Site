import type { PageNode } from "./pageSpec";

// What a note asked for, checked against what actually changed (2026-11-29 acceptance: an AI
// answer said 「放大並使用綠色」 and changed only the words). Anything asked for and not done is
// said plainly in the results instead of being claimed.
export type Aspect = "style" | "motion" | "layout";
const asks: Record<Aspect, RegExp> = {
  style: /(大一點|大一些|放大|加大|字大|大字|字級|字體|小一點|小一些|縮小|粗體|加粗|斜體|[紅橙黃綠藍紫黑白灰金棕]色|顏色|#[0-9a-f]{6})/i,
  motion: /(動畫|動態|淡入|滑入|浮現|動起來|飄|彈)/,
  layout: /(並排|一排|兩欄|三欄|四欄|排成|左右|上下排|網格|輪播)/,
};
export const aspectLabels: Record<Aspect, string> = { style: "字級與顏色", motion: "動畫", layout: "排列" };
export function askedAspects(words: string): Aspect[] {
  // 「圖放大」 asks for a bigger picture, not bigger words.
  const forText = words.replace(/(圖片?|照片|相片|作品)[再更]?(放大|加大|大一點|大一些|縮小|小一點|小一些)/g, "");
  return (Object.keys(asks) as Aspect[]).filter((a) => asks[a].test(a === "style" ? forText : words));
}
/** Which aspects changed between two versions of a section (by element id). */
export function changedAspects(before: PageNode, after: PageNode): Set<Aspect> {
  const out = new Set<Aspect>();
  const index = (n: PageNode, m = new Map<string, PageNode>()) => { m.set(n.id, n); n.children?.forEach((c) => index(c, m)); return m; };
  const a = index(before), b = index(after);
  const same = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  for (const [id, n] of b) {
    const o = a.get(id);
    if (!o) { if (n.text) out.add("style"); if (n.effects.length) out.add("motion"); continue; }
    if (!same(o.text, n.text) || !same(o.level, n.level)) out.add("style");
    if (!same(o.effects.map((e) => e.presetId), n.effects.map((e) => e.presetId))) out.add("motion");
    if (!same(o.columns, n.columns) || !same(o.sectionLayout, n.sectionLayout) || o.type !== n.type) out.add("layout");
  }
  if ([...a.keys()].some((id) => !b.has(id)) || [...b.keys()].some((id) => !a.has(id))) out.add("layout");
  return out;
}
/** What was asked for and did not change. */
export function unmet(words: string, changed: Set<Aspect>): Aspect[] {
  return askedAspects(words).filter((a) => !changed.has(a));
}

/**
 * A box selection may change only what was selected (and the cards those elements sit in): any
 * other element the AI touched gets its own content, styling, motion and picture back.
 */
export function keepOutside(before: PageNode, after: PageNode, selected: readonly string[]): { section: PageNode; reverted: number } {
  const parents = new Map<string, PageNode>();
  const index = (n: PageNode, m: Map<string, PageNode>) => { m.set(n.id, n); n.children?.forEach((c) => { parents.set(c.id, n); index(c, m); }); return m; };
  const old = index(before, new Map());
  const allowed = new Set<string>();
  for (const id of selected) {
    let top = old.get(id), p = top && parents.get(top.id);
    while (p && p.type !== "section" && p.type !== "container" && p.type !== "grid" && p.type !== "stack") { top = p; p = parents.get(p.id); }
    const mark = (n: PageNode) => { allowed.add(n.id); n.children?.forEach(mark); };
    if (top) mark(top);
    allowed.add(id);
  }
  const fields = ["content", "text", "effects", "style", "level", "href", "src", "alt", "look"] as const;
  let reverted = 0;
  const fix = (n: PageNode): PageNode => {
    const o = old.get(n.id);
    let next = n;
    if (o && !allowed.has(n.id) && n.type !== "section" && n.type !== "container" && n.type !== "grid" && n.type !== "stack") {
      const changed = fields.some((f) => JSON.stringify(o[f] ?? null) !== JSON.stringify(n[f] ?? null));
      if (changed) { reverted++; next = { ...n }; for (const f of fields) { if (o[f] === undefined) delete (next as Record<string, unknown>)[f]; else (next as Record<string, unknown>)[f] = o[f]; } }
    }
    return next.children ? { ...next, children: next.children.map(fix) } : next;
  };
  return { section: fix(after), reverted };
}

/**
 * 「字大一點」 means bigger than it looks now. The AI sees sizes only where they were set, so it can
 * pick a number below what the theme already draws (2026-11-29: a heading shown at 56px was "enlarged"
 * to 48px). With the drawn size of each element, a size that moves the wrong way is corrected.
 */
export function sizeTowardAsk(before: PageNode, after: PageNode, words: string, drawn: (id: string) => number | null, fits: (id: string) => number | null = () => null): PageNode {
  const text = words.replace(/(圖片?|照片|相片|作品)[再更]?(放大|加大|大一點|大一些|縮小|小一點|小一些)/g, "");
  const dir = /(大一點|大一些|放大|加大|字大|大字)/.test(text) ? 1 : /(小一點|小一些|縮小)/.test(text) ? -1 : 0;
  if (!dir) return after;
  const old = new Map<string, PageNode>();
  (function index(n: PageNode) { old.set(n.id, n); n.children?.forEach(index); })(before);
  const fix = (n: PageNode): PageNode => {
    let next = n;
    const size = n.text?.size, was = old.get(n.id)?.text?.size;
    if (size !== undefined && size !== was) {
      const px = drawn(n.id);
      // Bigger, but never so big that the longest phrase no longer fits its column (it would break mid-word).
      const room = fits(n.id);
      if (px && dir > 0 && size <= px) next = { ...n, text: { ...n.text, size: Math.min(120, Math.round(px * 1.15), room && room > px ? Math.floor(room) : Infinity) } };
      else if (dir > 0 && room && size > room) next = { ...n, text: { ...n.text, size: Math.max(12, Math.floor(room)) } };
      if (px && dir < 0 && size >= px) next = { ...n, text: { ...n.text, size: Math.max(12, Math.round(px * 0.87)) } };
    }
    return next.children ? { ...next, children: next.children.map(fix) } : next;
  };
  return fix(after);
}
