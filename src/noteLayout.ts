import type { PageNode } from "./pageSpec";
import { layoutHost, sectionLayoutIssue, type SectionLayout } from "./sectionLayout";

// A note that asks for an arrangement ("三張並排", "改成兩欄", "上下排") is a request the person
// made on purpose, so the answer becomes the section's explicit layout: it then wins over the
// theme and concept (pageRuntime.css, @layer section-layout). The rendered page is checked after
// applying (verifyRendered), so a layout that does not show is never reported as done.

const numbers: Record<string, number> = { 一: 1, 單: 1, 兩: 2, 二: 2, 雙: 2, 三: 3, 四: 4, 五: 5, 六: 6, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6 };

/** What arrangement a note asks for, or null when it says nothing about arrangement. */
export function layoutAsk(text: string): { columns?: number } | null {
  const t = text.replace(/\s+/g, "");
  if (/(直排|上下排|疊起來|一個一個往下|垂直排|一欄)/.test(t)) return { columns: 1 };
  // The number next to the arrangement word wins: in 「六張作品改成兩張一排」 that is 兩, not 六.
  const n = t.match(/([一兩二雙三四五六1-6])\s*(欄|列並排|個並排|張並排|格|行並排)/)
    ?? t.match(/([一兩二雙三四五六1-6])[張個項塊幅](並排|一排|排成一排|橫排|左右排)/)
    ?? t.match(/(?:一排|每排)([一兩二雙三四五六1-6])[張個項塊幅]/)
    ?? t.match(/([一兩二雙三四五六1-6])[張個項塊幅]?.{0,6}(並排|一排|排成一排|橫排|左右排)/);
  if (n) return { columns: numbers[n[1]] };
  if (/(並排|一排|橫排|左右排|排成|排列|欄)/.test(t)) return {};
  return null;
}

export type LayoutPin = { section: PageNode; columns: number } | { issue: string };

/** The section with its arrangement made explicit, or why that is not possible. */
export function pinLayout(section: PageNode, ask: { columns?: number }): LayoutPin {
  if (section.lock?.layout) return { issue: "這一區的排版已鎖定" };
  const host = layoutHost(section);
  const count = host.children?.length ?? 0;
  if (count < 2) return { issue: "這一區只有一個項目，沒辦法並排" };
  const wanted = ask.columns ?? (host.columns && host.columns > 1 ? host.columns : Math.min(3, count));
  if (wanted > 3) return { issue: `一排最多放 3 個，沒辦法排成 ${wanted} 個` };
  const columns = Math.min(wanted, count);
  const gap = section.sectionLayout?.arrangement && "gap" in section.sectionLayout.arrangement ? section.sectionLayout.arrangement.gap : "medium";
  const layout: SectionLayout = {
    arrangement: columns === 1 ? { mode: "stack", gap } : { mode: "grid", columns: columns as 2 | 3, gap, mobile: "stack" },
    fullBleed: section.sectionLayout?.fullBleed ?? false,
  };
  const issue = sectionLayoutIssue(section, layout);
  if (issue) return { issue };
  return { section: { ...section, sectionLayout: layout }, columns };
}

/** What the rendered section must show for a note to count as done. */
// larger: pictures that must be drawn larger than before; moving: elements that must carry a motion.
// roomier: elements whose space above and below must grow.
// ids: the section's elements, for a page drawn from the draft's own placement (保留構圖), where
// sections are not drawn as boxes of their own.
// items: the main group's elements in order (for the arrangement check on such a page).
export type RenderExpect = { n: number; sectionId: string; columns?: number; larger?: string[]; moving?: string[]; roomier?: string[]; ids?: string[]; items?: string[] };
const padTop = (root: ParentNode, id: string) => { const el = root.querySelector<HTMLElement>(`[data-page-id="${id}"]`); return el ? parseFloat(getComputedStyle(el).paddingTop) || 0 : 0; };
/** Drawn widths of the elements a check will compare (taken before applying); "pad:<id>" keys hold the space above. */
export function drawnWidths(root: ParentNode, ids: string[]) {
  return Object.fromEntries(ids.map((id) => id.startsWith("pad:") ? [id, padTop(root, id.slice(4))] : [id, root.querySelector<HTMLElement>(`[data-page-id="${id}"]`)?.getBoundingClientRect().width ?? 0]));
}
/** Where a section's first element starts on a page drawn from draft positions (taken before applying). */
export function drawnTop(root: ParentNode, ids: readonly string[]) {
  const base = root.querySelector(".draft-layout")?.getBoundingClientRect().top ?? 0;
  const tops = ids.map((id) => root.querySelector<HTMLElement>(`[data-page-id="${id}"]`)?.getBoundingClientRect().top).filter((t): t is number => t !== undefined);
  return tops.length ? Math.min(...tops) - base : Infinity;
}

/** A section's drawn form, to tell whether applying changed anything on screen. */
export function drawnSignature(root: ParentNode, sectionId: string, ids: readonly string[] = []): string | null {
  const el = root.querySelector<HTMLElement>(`[data-page-id="${sectionId}"]`);
  if (!el) {
    const found = ids.map((id) => root.querySelector<HTMLElement>(`[data-page-id="${id}"]`)).filter((e): e is HTMLElement => !!e);
    if (!found.length) return null;
    return found.map((e) => { const r = e.getBoundingClientRect(); return `${e.dataset.pageId}:${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}|${e.dataset.effects ?? ""}|${e.getAttribute("style") ?? ""}|${e.textContent}`; }).join(";");
  }
  const boxes = [...el.querySelectorAll<HTMLElement>("[data-page-id]")].map((e) => { const r = e.getBoundingClientRect(); return `${e.dataset.pageId}:${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`; });
  return el.innerHTML.length + "|" + el.textContent + "|" + boxes.join(";");
}

/**
 * Checks the drawn page after applying: each section changed on screen, and an asked-for
 * arrangement really shows that many items side by side (phones stack them, as set).
 * Returns the notes that did not come out as asked, with a short reason.
 */
export function verifyRendered(root: ParentNode, expects: RenderExpect[], before: Record<string, string | null>, widths: Record<string, number> = {}): { n: number; reason: string; nothing?: boolean }[] {
  const failed: { n: number; reason: string; nothing?: boolean }[] = [];
  for (const x of expects) {
    const el = root.querySelector<HTMLElement>(`[data-page-id="${x.sectionId}"]`);
    // A page drawn from the draft's placement (保留構圖): the section is its elements.
    const kept = !el && !!x.ids?.some((id) => root.querySelector(`[data-page-id="${id}"]`));
    if (!el && !kept) { failed.push({ n: x.n, reason: "畫面上找不到這一區", nothing: true }); continue; }
    if (before[x.sectionId] !== undefined && before[x.sectionId] === drawnSignature(root, x.sectionId, x.ids)) { failed.push({ n: x.n, reason: "畫面上看不出改變", nothing: true }); continue; }
    if (kept) {
      // Elements are placed one by one here (keptLayout.ts): each part is measured on them.
      const boxOf = (id: string) => root.querySelector<HTMLElement>(`[data-page-id="${id}"]`)?.getBoundingClientRect();
      if (x.larger?.length && x.larger.filter((id) => (boxOf(id)?.width ?? 0) > (widths[id] ?? Infinity) * 1.05).length < x.larger.length) failed.push({ n: x.n, reason: "圖片在畫面上沒有變大" });
      if (x.roomier?.length && !((widths["top:" + x.sectionId] ?? Infinity) + 4 < Math.min(...(x.ids ?? []).map((id) => boxOf(id)?.top ?? Infinity)) - (root.querySelector(".draft-layout")?.getBoundingClientRect().top ?? 0))) failed.push({ n: x.n, reason: "上下留白在畫面上沒有變多" });
      if (x.columns !== undefined && x.items?.length) {
        const page = root.querySelector<HTMLElement>(".rendered-page") ?? (root as HTMLElement);
        const want = page.getBoundingClientRect?.().width <= 700 ? 1 : Math.min(x.columns, x.items.length);
        const first = x.items.slice(0, want).map(boxOf).filter((b): b is DOMRect => !!b);
        if (first.length !== want || new Set(first.map((b) => Math.round(b.left))).size !== want || (want > 1 && new Set(first.map((b) => Math.round(b.top))).size !== 1)) failed.push({ n: x.n, reason: `畫面上不是一排 ${want} 個` });
      }
      if (x.moving?.length && !x.moving.every((id) => /\b(fade-in|slide-up|scale-in|blur-in|stagger-reveal)\b/.test(root.querySelector<HTMLElement>(`[data-page-id="${id}"]`)?.dataset.effects ?? ""))) failed.push({ n: x.n, reason: "動畫沒有加到每一個項目" });
      continue;
    }
    if (!el) continue;
    // Each asked-for part is checked on its own, so a partial result says which part is missing.
    if (x.larger?.length) {
      const grew = x.larger.filter((id) => (root.querySelector<HTMLElement>(`[data-page-id="${id}"]`)?.getBoundingClientRect().width ?? 0) > (widths[id] ?? Infinity) * 1.05);
      if (grew.length < x.larger.length) failed.push({ n: x.n, reason: "圖片在畫面上沒有變大" });
    }
    if (x.roomier?.length && !x.roomier.every((id) => padTop(root, id) > (widths["pad:" + id] ?? Infinity) + 4)) failed.push({ n: x.n, reason: "上下留白在畫面上沒有變多" });
    // An entrance motion the edit can add (a theme's own picture reveal does not count).
    if (x.moving?.length && !x.moving.every((id) => /\b(fade-in|slide-up|scale-in|blur-in|stagger-reveal)\b/.test(root.querySelector<HTMLElement>(`[data-page-id="${id}"]`)?.dataset.effects ?? "")))
      failed.push({ n: x.n, reason: "動畫沒有加到每一個項目" });
    if (x.columns === undefined) continue;
    const grid = el.querySelector<HTMLElement>("[data-section-arrangement]");
    if (!grid) { failed.push({ n: x.n, reason: "排列沒有套用" }); continue; }
    const page = el.closest<HTMLElement>(".rendered-page") ?? el;
    const want = page.getBoundingClientRect().width <= 700 ? 1 : x.columns;
    const items = [...grid.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.getBoundingClientRect().width > 0);
    const firstRow = items.slice(0, want);
    const lefts = new Set(firstRow.map((c) => Math.round(c.getBoundingClientRect().left)));
    const tops = new Set(firstRow.map((c) => Math.round(c.getBoundingClientRect().top)));
    if (lefts.size !== want || (want > 1 && tops.size !== 1)) failed.push({ n: x.n, reason: `畫面上不是一排 ${want} 個` });
  }
  return failed;
}
