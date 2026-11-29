import { allSections, type PageNode, type PageSpec } from "./pageSpec";
import type { CanvasSpec } from "./spec";
import { freedomOf } from "./layoutIntent";

// After generation: does the site still say what the draft said? Checked on the data first
// (every element once, sections in the draft's order); the drawn page is checked by
// renderedLayoutIssues (positions measured in the browser). An element count alone proves nothing.

export type LayoutIssue = { kind: "missing" | "duplicate" | "order" | "columns" | "side"; detail: string };

const idsIn = (n: PageNode): string[] => [n.id, ...(n.children ?? []).flatMap(idsIn)];

/** Data-level checks of a built site against its draft (keep and exact modes). */
export function layoutIssues(canvas: CanvasSpec, page: PageSpec): LayoutIssue[] {
  if (freedomOf(canvas) === "recompose") return [];
  const issues: LayoutIssue[] = [];
  const sections = allSections(page);
  const seen = new Map<string, number>();
  for (const id of sections.flatMap(idsIn)) seen.set(id, (seen.get(id) ?? 0) + 1);
  const pageOf = (id: string) => canvas.nodes.find((n) => n.id === id)?.pageId ?? null;
  for (const n of canvas.nodes) {
    const count = seen.get(n.id) ?? 0;
    if (!count) issues.push({ kind: "missing", detail: n.id });
    else if (count > 1) issues.push({ kind: "duplicate", detail: n.id });
  }
  // Sections follow the draft top to bottom (per page), unless the author set their own order.
  const views = canvas.metadata.sectionOrder?.length ? [] : [{ sections: page.sections }, ...(page.subpages ?? [])];
  for (const view of views) {
    let last = -Infinity, lastPage: string | null | undefined;
    for (const s of view.sections) {
      const own = idsIn(s).map((id) => canvas.nodes.find((n) => n.id === id)).filter((n): n is CanvasSpec["nodes"][number] => !!n);
      if (!own.length) continue;
      const top = Math.min(...own.map((n) => n.y));
      if (lastPage !== undefined && pageOf(own[0].id) !== lastPage) last = -Infinity;
      lastPage = pageOf(own[0].id);
      if (top + 1 < last) issues.push({ kind: "order", detail: s.id });
      last = Math.max(last, top);
    }
  }
  return issues;
}

/**
 * On the drawn page: each section the author laid out side by side still shows its first row
 * side by side, and a picture is still on the side it was drawn. Wide pages only (phones
 * stack by design).
 */
export function renderedLayoutIssues(root: ParentNode): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  for (const host of root.querySelectorAll<HTMLElement>("[data-section-arrangement]")) {
    const page = host.closest<HTMLElement>(".rendered-page");
    if (page && page.getBoundingClientRect().width <= 700) continue;
    const kids = [...host.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.getBoundingClientRect().width > 0);
    const mode = host.dataset.sectionArrangement;
    const want = mode === "split" ? 2 : mode === "grid" || mode === "cards" ? Number(getComputedStyle(host).getPropertyValue("--section-columns")) || 0 : 0;
    if (!want || kids.length < 2) continue;
    const row = kids.slice(0, want);
    const tops = new Set(row.map((k) => Math.round(k.getBoundingClientRect().top / 4)));
    const lefts = row.map((k) => k.getBoundingClientRect().left);
    if (tops.size > 1 || lefts.some((x, i) => i && x <= lefts[i - 1])) issues.push({ kind: mode === "split" ? "side" : "columns", detail: host.closest("[data-page-id]")?.getAttribute("data-page-id") ?? "" });
  }
  return issues;
}
