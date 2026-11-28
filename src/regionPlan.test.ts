import { describe, expect, it } from "vitest";
import { applyRegionPlan, nodesIn, onlyInside, regionFrom, regionInput, regionKind, RegionAnswerSchema, type Region, type RegionPlan } from "./regionPlan";
import { CanvasSchema, createNode, type CanvasSpec } from "./spec";

const draft = (): CanvasSpec => {
  const c = CanvasSchema.parse({ schemaVersion: 1, metadata: { name: "巷口咖啡", width: 1440, height: 1600 }, nodes: [], constraints: [] });
  const heading = { ...createNode("heading", 80, 40), content: "巷口咖啡" };
  const photo = { ...createNode("image", 760, 40), width: 560, height: 300 };
  const locked = { ...createNode("text", 80, 700), content: "每天 8 點開門", locked: true as const };
  const outside = { ...createNode("button", 80, 1300), content: "聯絡我們" };
  return CanvasSchema.parse({ ...c, nodes: [heading, photo, locked, outside] });
};
const plan = (over: Partial<RegionPlan> = {}): RegionPlan => ({ n: 1, summary: "加了一排特色", grow: null, add: [], change: [], pending: [], ...over });
const area = (spec: CanvasSpec, x: number, y: number, w: number, h: number, instruction = "放三個特色"): Region =>
  ({ ...regionFrom(spec, [[x, y], [x + w, y + h / 2], [x + w / 2, y + h]], null)!, instruction });

describe("areas", () => {
  it("a loose stroke becomes its bounding box; tiny strokes are ignored", () => {
    const s = draft();
    const r = regionFrom(s, [[100, 400], [600, 420], [580, 640], [120, 600]], null)!;
    expect([r.x, r.y, r.width, r.height]).toEqual([100, 400, 500, 240]);
    expect(regionFrom(s, [[10, 10], [20, 20]], null)).toBeNull();
  });
  it("knows what it covers: empty, existing or mixed", () => {
    const s = draft();
    expect(regionKind(s, area(s, 80, 380, 1200, 260))).toBe("empty");
    expect(regionKind(s, area(s, 760, 40, 560, 300))).toBe("existing");
    expect(regionKind(s, area(s, 60, 20, 1300, 600))).toBe("mixed");
  });
  it("the model sees refs, sizes, kind and neighbours, never element ids", () => {
    const s = draft();
    const input = regionInput(s, [area(s, 60, 20, 1300, 600)]);
    expect(input.regions[0].elements.map((e) => e.ref)).toEqual(["e1", "e2"]);
    expect(JSON.stringify(input)).not.toContain(s.nodes[0].id);
  });
});

describe("applying a plan", () => {
  it("adds real, editable elements inside the area as one group, and nothing else changes", () => {
    const s = draft(), r = area(s, 80, 380, 1200, 260);
    const res = applyRegionPlan(s, r, plan({ add: [
      { type: "heading", x: 0, y: 0, w: 600, h: 80, text: "我們的堅持", size: "medium", image: null, motion: "fade-in" },
      { type: "card", x: 0, y: 100, w: 380, h: 150, text: "自家烘豆\n每週烘一次", size: null, image: null, motion: null },
      { type: "image", x: 800, y: 0, w: 400, h: 260, text: "", size: null, image: { alt: "烘豆機", role: "product", subject: "咖啡烘豆機", style: "photo", ratio: "3:2", look: "暖色", crop: "置中", query: "coffee roaster", mustBeReal: false }, motion: null },
      { type: "button", x: 0, y: 2000, w: 200, h: 60, text: "看菜單", size: null, image: null, motion: null },
    ] }));
    expect(res.added).toHaveLength(4);
    const added = res.spec.nodes.filter((n) => res.added.includes(n.id));
    for (const n of added) {
      expect(n.x).toBeGreaterThanOrEqual(r.x); expect(n.y).toBeGreaterThanOrEqual(r.y);
      expect(n.x + n.width).toBeLessThanOrEqual(r.x + r.width); expect(n.y + n.height).toBeLessThanOrEqual(r.y + r.height);
    }
    expect(new Set(added.map((n) => n.groupId)).size).toBe(1);
    expect(added.find((n) => n.type === "heading")!.effects[0].presetId).toBe("fade-in");
    expect(added.find((n) => n.type === "button")!.href).toBe("#" + added.find((n) => n.type === "heading")!.id);
    expect(res.spec.metadata.aiContent?.[added.find((n) => n.type === "image")!.id]).toMatchObject({ kind: "image-brief", brief: { query: "coffee roaster" } });
    expect(onlyInside(s, res.spec, [r])).toBe(true);
    expect(CanvasSchema.safeParse(res.spec).success).toBe(true);
  });
  it("changes only unlocked elements inside the area and keeps them inside", () => {
    const s = draft(), r = area(s, 60, 20, 1300, 760);
    const ids = nodesIn(s, r).map((n) => n.id);
    const res = applyRegionPlan(s, r, plan({ change: [
      { ref: "e1", x: 400, y: 0, w: 500, h: 96, align: "center", motion: "slide-up" },
      { ref: "e3", x: 0, y: 0, w: 300, h: 60, align: null, motion: null },
      { ref: "e9", x: 0, y: 0, w: 100, h: 100, align: null, motion: null },
    ] }));
    expect(res.changed).toEqual([ids[0]]);
    const h = res.spec.nodes.find((n) => n.id === ids[0])!;
    expect([h.x, h.textStyle?.align, h.effects.map((e) => e.presetId)]).toEqual([460, "center", ["slide-up"]]);
    expect(res.refused).toEqual(["e3：已鎖定，沒有修改", "e9：不在圈選範圍內"]);
    expect(res.spec.nodes.find((n) => n.locked)).toEqual(s.nodes.find((n) => n.locked));
    expect(onlyInside(s, res.spec, [r])).toBe(true);
  });
  it("never covers a locked element, refuses invented facts and unsuitable motions", () => {
    const s = draft(), r = area(s, 60, 650, 1300, 300);
    const res = applyRegionPlan(s, r, plan({ add: [
      { type: "text", x: 20, y: 50, w: 400, h: 80, text: "蓋住鎖定", size: null, image: null, motion: null },
      { type: "text", x: 700, y: 0, w: 400, h: 80, text: "電話 02-2345-6789", size: null, image: null, motion: null },
      { type: "image", x: 700, y: 120, w: 300, h: 160, text: "", size: null, image: null, motion: "count-up" },
    ] }));
    expect(res.refused[0]).toContain("鎖定");
    expect(res.refused[1]).toContain("沒提供的資訊");
    expect(res.refused[2]).toContain("count-up");
    expect(res.added).toHaveLength(1);
  });
  it("a plan that needs more room says so; the answer schema refuses anything else", () => {
    const s = draft(), r = area(s, 80, 380, 300, 100);
    expect(applyRegionPlan(s, r, plan({ grow: { w: 1200, h: 400, why: "三張卡片需要更寬" } })).grow).toMatchObject({ w: 1200 });
    expect(RegionAnswerSchema.safeParse({ regions: [{ ...plan(), add: [{ type: "html", x: 0, y: 0, w: 10, h: 10 }] }] }).success).toBe(false);
    expect(RegionAnswerSchema.safeParse({ regions: [{ ...plan(), css: "body{}" }] }).success).toBe(false);
  });
});
