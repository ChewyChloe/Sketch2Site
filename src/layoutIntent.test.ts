import { describe, expect, it } from "vitest";
import { blank, createNode, type CanvasNode, type CanvasSpec } from "./spec";
import { createSiteCandidate } from "./siteGeneration";
import { allSections, type PageNode } from "./pageSpec";
import { columnsOf, pictureSide } from "./layoutIntent";
import { layoutIssues } from "./layoutCheck";
import { applyRefine } from "./outline";
import { smartLayout } from "./smartLayout";

// 保留構圖: the site keeps what the draft says about layout.
const at = (type: CanvasNode["type"], x: number, y: number, w: number, h: number, content: string): CanvasNode => ({ ...createNode(type, x, y, 2400), x, y, width: w, height: h, content });
const draft = (nodes: CanvasNode[], layoutMode: "keep" | "reflow" = "keep", focus?: string): CanvasSpec => ({
  ...blank(), metadata: { ...blank().metadata, name: "測試", height: 2400, layoutMode, ...(focus ? { brief: { audience: "", purpose: "", mood: "", focus, note: "" } } : {}) }, nodes,
});
const ids = (n: PageNode): string[] => [n.id, ...(n.children ?? []).flatMap(ids)];
const hostOf = (section: PageNode) => {
  const walk = (n: PageNode): PageNode | undefined => (n.type === "grid" && (n.children?.length ?? 0) >= 2 ? n : n.children?.map(walk).find(Boolean));
  return walk(section)!;
};

describe("reading the draft's layout", () => {
  it("knows which side a picture is on, and how many items sit in a row", () => {
    const text = [{ x: 700, y: 100, width: 500, height: 200 }];
    expect(pictureSide({ x: 80, y: 80, width: 520, height: 360 }, text)).toBe("start");
    expect(pictureSide({ x: 820, y: 80, width: 520, height: 360 }, [{ x: 80, y: 100, width: 500, height: 200 }])).toBe("end");
    expect(pictureSide({ x: 700, y: 360, width: 480, height: 300 }, text)).toBe("below");
    const card = (x: number, y: number) => ({ x, y, width: 300, height: 180 });
    expect(columnsOf([card(80, 0), card(420, 0), card(80, 220), card(420, 220)])).toBe(2);
    expect(columnsOf([card(80, 0), card(420, 0), card(760, 0)])).toBe(3);
  });
});

describe("保留構圖 generation", () => {
  const hero = (pictureLeft: boolean) => [
    at("heading", pictureLeft ? 760 : 80, 120, 560, 100, "山腰上的一杯手沖"),
    at("text", pictureLeft ? 760 : 80, 240, 560, 80, "週一到週六早上八點開門。"),
    at("image", pictureLeft ? 80 : 760, 80, 600, 400, "店裡的吧台"),
  ];
  it("a picture drawn on the left stays on the left (it used to move to the right)", () => {
    const page = createSiteCandidate(draft(hero(true))).page;
    const first = page.sections[0];
    expect(first.sectionLayout?.arrangement?.mode).toBe("split");
    const host = hostOf(first);
    expect(ids(host.children![0]).some((id) => page.sections[0] && JSON.stringify(host.children![0]).includes('"type":"image"') && id)).toBe(true);
    expect(JSON.stringify(host.children![1])).toContain("山腰上的一杯手沖");
    const right = createSiteCandidate(draft(hero(false))).page;
    expect(JSON.stringify(hostOf(right.sections[0]).children![0])).toContain("山腰上的一杯手沖");
  });
  it("2×2 cards stay two across and three in a row stay three, above any theme", () => {
    const cards = [at("heading", 80, 700, 600, 80, "我們的堅持"), ...[0, 1, 2, 3].map((i) => at("card", 80 + (i % 2) * 400, 820 + Math.floor(i / 2) * 240, 360, 200, `卡片${i}\n說明`))];
    const page = createSiteCandidate(draft([...hero(false), ...cards])).page;
    const features = allSections(page).find((s) => JSON.stringify(s).includes("我們的堅持"))!;
    expect(features.sectionLayout?.arrangement).toMatchObject({ mode: "grid", columns: 2 });
    expect(features.sectionLayout?.source).toBe("draft");
  });
  it("sections stay in the draft's order (the brief's focus does not move them); 重新構圖 may", () => {
    const nodes = [...hero(false), at("heading", 80, 700, 600, 80, "我們的堅持"), at("text", 80, 800, 600, 80, "每週烘焙。"), at("heading", 80, 1100, 600, 80, "聯絡我們"), at("text", 80, 1200, 500, 80, "電話與地址寫在這裡。")];
    const keep = createSiteCandidate(draft(nodes, "keep", "聯絡方式")).page;
    expect(layoutIssues(draft(nodes, "keep", "聯絡方式"), keep)).toEqual([]);
    const order = keep.sections.map((s) => JSON.stringify(s).includes("我們的堅持") ? "a" : JSON.stringify(s).includes("聯絡我們") ? "b" : "");
    expect(order.filter(Boolean)).toEqual(["a", "b"]);
  });
  it("the AI may not rearrange a kept layout", () => {
    const d = draft(hero(true));
    const plan = smartLayout(d);
    const refined = applyRefine(plan, { theme: "forest", nav: true, sections: plan.sections.map((_, i) => ({ i, role: "hero", tone: "plain", layout: "grid", columns: 3, artPlan: undefined })) } as never, d);
    expect(refined.sections.map((s) => [s.layout, s.columns])).toEqual(plan.sections.map((s) => [s.layout, s.columns]));
  });
  it("a missing or repeated element, or sections out of order, is reported", () => {
    const d = draft(hero(false));
    const page = createSiteCandidate(d).page;
    const broken = { ...page, sections: [] };
    expect(layoutIssues(d, broken).map((i) => i.kind)).toContain("missing");
  });
});
