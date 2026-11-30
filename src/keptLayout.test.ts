import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyPatchBatch, createPageSession, type Patch } from "./patch";
import { PageSchema, type PageNode } from "./pageSpec";
import { movedPlacements } from "./keptLayout";

// The real page of 林小晴作品集 (完全保留): six pictures three per row, drawn from draft positions.
// 2026-12-01: 「改成兩張一排」 on the site was answered 「要在草稿上改」. Now the site does it.
const fixture = JSON.parse(readFileSync(new URL("../tests/fixtures/kept-portfolio-20261201.json", import.meta.url), "utf8"));
const page = PageSchema.parse(fixture.page);
const works = page.sections[1];
const find = (n: PageNode, pred: (n: PageNode) => boolean): PageNode | undefined => (pred(n) ? n : n.children?.map((c) => find(c, pred)).find(Boolean));
const grid = find(works, (n) => n.type === "grid")!;
const pics = grid.children!.map((c) => c.id);
const apply = (patches: Patch[], from = page) => { const s = createPageSession(from); return applyPatchBatch(s, { schemaVersion: 1, sessionId: s.sessionId, baseRevision: s.revision, patches }, [...new Set(patches.map((p) => p.targetId))]); };
const at = (p: typeof page, id: string) => p.draftLayout!.items.find((i) => i.id === id)!;

describe("a site that keeps the draft's composition takes layout changes on the site", () => {
  it("two per row: equal widths, shapes kept, three rows, nothing above moved", () => {
    const r = apply([{ operation: "set-section-layout", targetId: works.id, payload: { arrangement: { mode: "grid", columns: 2, gap: "medium", mobile: "stack" }, fullBleed: false } }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const placed = pics.map((id) => at(r.after, id));
    expect(new Set(placed.map((i) => i.y)).size).toBe(3);
    expect(new Set(placed.map((i) => i.width)).size).toBe(1);
    expect(placed[0].width).toBeGreaterThan(400);
    for (const i of placed) expect(i.width / i.height).toBeCloseTo(400 / 280, 1);
    expect(placed[1].x).toBeGreaterThan(placed[0].x);
    expect(placed[2].y).toBeGreaterThan(placed[0].y + placed[0].height);
    // The opening section and the 作品 heading stay exactly where they were.
    const moved = movedPlacements(page, r.after);
    expect([...moved.keys()].every((id) => pics.includes(id))).toBe(true);
    expect(r.after.draftLayout!.height).toBeGreaterThan(page.draftLayout!.height);
  });
  it("more room: the section moves down by the extra and the page grows; a locked layout stays", () => {
    const r = apply([{ operation: "set-space", targetId: works.id, payload: { padBlock: 140 } }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(at(r.after, pics[0]).y - at(page, pics[0]).y).toBe(36);
    expect(at(r.after, page.sections[0].children![0].children![0].children![0].id).y).toBe(100);
    const locked = { ...page, sections: page.sections.map((s) => (s.id === works.id ? { ...s, lock: { layout: true as const } } : s)) };
    const again = apply([{ operation: "set-section-layout", targetId: works.id, payload: { arrangement: { mode: "grid", columns: 2, gap: "medium", mobile: "stack" }, fullBleed: false } }], PageSchema.parse(locked));
    expect(again.ok && movedPlacements(page, again.after).size).toBeFalsy();
  });
  it("bigger pictures (tighter gap, wider row): each picture grows by more than 5%", () => {
    const r = apply([{ operation: "set-section-layout", targetId: works.id, payload: { arrangement: { mode: "grid", columns: 3, gap: "small", mobile: "stack" }, fullBleed: true } }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(at(r.after, pics[0]).width / 400).toBeGreaterThan(1.05);
    expect(at(r.after, pics[2]).x + at(r.after, pics[2]).width).toBeLessThanOrEqual(1440);
  });
});
