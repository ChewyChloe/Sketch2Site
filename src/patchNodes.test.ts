import { describe, expect, it } from "vitest";
import { blank, createNode, type CanvasNode } from "./spec";
import { createSiteCandidate } from "./siteGeneration";
import { applyPatchBatch, createPageSession, indexNodes } from "./patch";
import { createMotion } from "./motion";
import type { PageNode } from "./pageSpec";

// Adding, copying and deleting elements on the site (網站 editing).
// A small site (the templates are near the page size limit, where copying is refused on purpose).
const at = (type: CanvasNode["type"], x: number, y: number, w: number, h: number, content: string): CanvasNode => ({ ...createNode(type, x, y, 2400), x, y, width: w, height: h, content });
const site = () => createSiteCandidate({ ...blank(), metadata: { ...blank().metadata, name: "小站", layoutMode: "keep" }, nodes: [at("heading", 80, 80, 600, 80, "標題"), ...[0, 1, 2].map((i) => at("card", 80 + i * 420, 220, 380, 200, "卡片" + i + "\n說明"))] }).page;
const run = (page: ReturnType<typeof site>, patches: unknown[], scope: string[]) => { const s = createPageSession(page); return applyPatchBatch(s, { schemaVersion: 1, sessionId: s.sessionId, baseRevision: s.revision, patches }, scope); };
const find = (page: ReturnType<typeof site>, f: (n: PageNode) => boolean) => [...indexNodes(page).values()].find(f)!;

describe("element operations on the site", () => {
  it("duplicates an element with new ids (motion follows), deletes one, adds one", () => {
    const page = site();
    const card = find(page, (n) => n.type === "card");
    const withMotion = run(page, [{ operation: "attach-effect", targetId: card.id, payload: createMotion("hover-lift", card.id) }], [card.id]);
    expect(withMotion.ok ? "ok" : withMotion.error).toBe("ok");
    if (!withMotion.ok) return;
    const ids = [...Array(12)].map(() => crypto.randomUUID());
    const copied = run(withMotion.after, [{ operation: "duplicate-node", targetId: card.id, payload: { newIds: ids } }], [card.id]);
    expect(copied.ok ? "ok" : copied.error).toBe("ok");
    if (!copied.ok) return;
    const copy = indexNodes(copied.after).get(ids[0])!;
    expect(copy.type).toBe("card");
    expect(copy.effects[0].targetId).toBe(ids[0]);
    const removed = run(copied.after, [{ operation: "remove-node", targetId: ids[0], payload: {} }], [ids[0]]);
    expect(removed.ok && !indexNodes(removed.after).has(ids[0])).toBe(true);
    const parent = find(page, (n) => !!n.children?.some((c) => c.id === card.id));
    const heading = { id: crypto.randomUUID(), type: "heading", level: 3, content: "新的標題", style: card.style, effects: [] };
    const added = run(page, [{ operation: "insert-node", targetId: parent.id, payload: { index: 0, node: heading } }], [parent.id]);
    expect(added.ok && indexNodes(added.after).get(heading.id)?.content).toBe("新的標題");
  });
  it("refuses a picture from outside the site, a whole section, and anything in a locked section", () => {
    const page = site();
    const card = find(page, (n) => n.type === "card");
    const parent = find(page, (n) => !!n.children?.some((c) => c.id === card.id));
    const outside = { id: crypto.randomUUID(), type: "image", src: "/assets/local/abcdef0123456789abcdef0123456789.png", alt: "外來", style: card.style, effects: [] };
    expect(run(page, [{ operation: "insert-node", targetId: parent.id, payload: { index: 0, node: outside } }], [parent.id]).ok).toBe(false);
    expect(run(page, [{ operation: "remove-node", targetId: page.sections[0].id, payload: {} }], [page.sections[0].id]).ok).toBe(false);
    const section = page.sections.find((x) => JSON.stringify(x).includes(card.id))!;
    const locked = run(page, [{ operation: "set-lock", targetId: section.id, payload: { lock: { text: true } } }], [section.id]);
    expect(locked.ok).toBe(true);
    if (!locked.ok) return;
    expect(run(locked.after, [{ operation: "remove-node", targetId: card.id, payload: {} }], [card.id]).ok).toBe(false);
  });
});
