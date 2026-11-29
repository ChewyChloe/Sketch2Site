import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyEditOps, echoesInstruction, EditAnswerSchema, editJSONSchema, type EditAnswer } from "./editOps";
import { PageSchema, type PageNode } from "./pageSpec";
import { compactSite, sectionOf } from "./sectionRewrite";

const load = (name: string) => JSON.parse(readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), "utf8"));
const walk = (n: PageNode, f: (n: PageNode) => void) => { f(n); n.children?.forEach((c) => walk(c, f)); };
const find = (n: PageNode, pred: (n: PageNode) => boolean) => { let hit: PageNode | undefined; walk(n, (x) => { if (!hit && pred(x)) hit = x; }); return hit; };

describe("AI edits as operations (real request of 2026-11-29: 作品 + six pictures)", () => {
  const fixture = load("rewrite-draft-group-20261129.json");
  const page = PageSchema.parse(fixture.page);
  const section = sectionOf(page, fixture.note.nodeId)!;
  const site = compactSite(page);
  const grid = find(section, (n) => n.type === "grid")!;
  const pictures = grid.children!.map((c) => c.id);
  const answer = (ops: EditAnswer["ops"]): EditAnswer => EditAnswerSchema.parse({ requirements: [], ops, notes: [{ n: 1, summary: "改為兩欄並依序淡入", question: null, options: [] }] });

  it("two per row and one after another: all six kept, the drawn layout shows two columns, each picture fades in later", () => {
    const out = applyEditOps(page, [{ n: 1, sectionId: section.id, nodeIds: [fixture.note.nodeId, ...pictures] }], answer([
      { op: "set_columns", n: 1, ref: site.refOf(grid.id), columns: 2 },
      { op: "set_motion", n: 1, ref: site.refOf(grid.id), motion: "fade-in", order: "one_by_one" },
    ]), { 1: fixture.note.note });
    expect(out.refused).toEqual([]);
    const next = out.sections[0];
    const g = find(next, (n) => n.type === "grid")!;
    expect(g.children!.map((c) => c.id)).toEqual(pictures);
    expect(g.columns).toBe(2);
    expect(next.sectionLayout?.arrangement).toMatchObject({ mode: "grid", columns: 2 });
    const delays = g.children!.map((c) => (c.effects.find((e) => e.presetId === "fade-in")?.validatedControls as { delayMs?: number }).delayMs);
    expect(delays).toEqual([0, 120, 240, 360, 480, 600]);
  });

  it("refuses an operation outside the selection, and one that only repeats the instruction", () => {
    const heading = find(section, (n) => n.type === "heading")!;
    const out = applyEditOps(page, [{ n: 1, sectionId: section.id, nodeIds: [pictures[0]] }], answer([
      { op: "set_text", n: 1, ref: site.refOf(heading.id), content: "新的作品" },
      { op: "add", n: 1, parent: site.refOf(grid.id), after: null, type: "paragraph", content: "這裡放一句社員的心得", level: null, image: null, link: null },
    ]), { 1: "這裡放一句社員的心得" });
    expect(out.refused.map((r) => r.reason)).toEqual(["超出選取範圍", "內容只是重複你的指示，不是文案"]);
    expect(out.sections).toEqual([]);
  });

  it("a locked layout keeps its columns, and says so", () => {
    const locked = PageSchema.parse({ ...fixture.page, sections: fixture.page.sections.map((s: PageNode) => (s.id === section.id ? { ...s, lock: { layout: true } } : s)) });
    const out = applyEditOps(locked, [{ n: 1, sectionId: section.id }], answer([{ op: "set_columns", n: 1, ref: site.refOf(grid.id), columns: 2 }]));
    expect(out.refused[0].reason).toBe("這一區的排版已鎖定");
  });

  it("a text that is not one of the site's pictures or links is refused, never invented", () => {
    const out = applyEditOps(page, [{ n: 1, sectionId: section.id }], answer([{ op: "set_image", n: 1, ref: site.refOf(pictures[0]), image: "P99", alt: null }]));
    expect(out.refused[0].reason).toBe("沒有這張圖片");
  });
});

describe("the instruction echo check", () => {
  it("tells an instruction from copy", () => {
    expect(echoesInstruction("這裡放一句社員的心得", "這裡放一句社員的心得")).toBe(true);
    expect(echoesInstruction("每週三晚上一起出去拍照，三個月後我敢對陌生人按快門了。", "這裡放一句社員的心得")).toBe(false);
  });
});

describe("the schema the model receives", () => {
  it("is a valid strict structured-output schema", () => {
    const problems: string[] = [];
    (function walk(o: unknown, path: string) {
      if (!o || typeof o !== "object") return;
      const n = o as Record<string, unknown>;
      if (n.properties && typeof n.properties === "object") {
        const keys = Object.keys(n.properties as object), req = (n.required as string[] | undefined) ?? [];
        if (keys.some((k) => !req.includes(k))) problems.push(path + ": optional keys");
        if (n.additionalProperties !== false) problems.push(path + ": extra keys allowed");
      }
      if (n.oneOf) problems.push(path + ": oneOf");
      for (const [k, v] of Object.entries(n)) walk(v, path + "." + k);
    })(editJSONSchema, "");
    expect(problems).toEqual([]);
  });
});
