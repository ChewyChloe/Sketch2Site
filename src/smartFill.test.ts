import { describe, expect, it } from "vitest";
import { applyFill, blanksOf, inventedFacts, isBlank, pendingFacts, type FillAnswer } from "./smartFill";
import { createBlock } from "./blockTemplates";
import { createMotion } from "./motion";
import { CanvasSchema, type CanvasSpec } from "./spec";

const empty = (): CanvasSpec => CanvasSchema.parse({ schemaVersion: 1, metadata: { name: "未命名草稿", width: 1440, height: 1200 }, nodes: [], constraints: [] });
const withHero = () => {
  const c = empty();
  const block = createBlock(c, "hero")!;
  return { ...c, nodes: block.nodes } as CanvasSpec;
};
const brief = { role: "hero" as const, subject: "手沖咖啡與木桌", style: "photo" as const, ratio: "4:5" as const, look: "自然光、暖木色", crop: "杯子在右三分之一", query: "pour over coffee", mustBeReal: true };

describe("blank elements", () => {
  it("template placeholders and empty frames are blank; the author's words and locked elements are not", () => {
    const c = withHero();
    expect(c.nodes.every((n) => isBlank(n, c))).toBe(true);
    const mine = { ...c, nodes: c.nodes.map((n, i) => (i === 0 ? { ...n, content: "巷口咖啡，每天一杯" } : i === 1 ? { ...n, locked: true as const } : n)) };
    const refs = blanksOf(mine);
    expect(refs.map((b) => b.id)).not.toContain(c.nodes[0].id);
    expect(refs.map((b) => b.id)).not.toContain(c.nodes[1].id);
    expect(refs.find((b) => b.type === "image")?.budget).toBe(0);
    expect(refs.find((b) => b.type === "image")?.budget).toBe(0);
  });
  it("a starter button word next to the author's own text is the author's, not a blank", () => {
    const c = withHero();
    expect(blanksOf(c).some((b) => b.type === "button")).toBe(true);
    expect(blanksOf(c).find((b) => b.type === "button")!.budget).toBeLessThanOrEqual(10);
    const mine = { ...c, nodes: c.nodes.map((n) => (n.type === "heading" ? { ...n, content: "週三攝影社，新手也能來" } : n)) };
    expect(blanksOf(mine).some((b) => b.type === "button")).toBe(false);
  });
});

describe("applying a fill", () => {
  const c = withHero();
  const refs = blanksOf(c);
  const ref = (type: string) => refs.find((b) => b.type === type)!.ref;
  const answer: FillAnswer = {
    fill: [
      { ref: ref("heading"), text: "每天一杯，剛剛好的手沖", pending: [] },
      { ref: ref("text"), text: "營業時間 8:00 開門，歡迎來坐坐。", pending: [] },
      { ref: ref("button"), text: "看菜單", pending: [] },
    ],
    imageBriefs: [{ ref: ref("image"), alt: "窗邊木桌上的手沖咖啡", ...brief }],
    proposals: [],
    siteName: "巷口咖啡",
  };
  it("faithful changes nothing", () => {
    expect(applyFill(c, answer, "faithful").canvas).toBe(c);
  });
  it("fills blanks in their own elements, refuses invented facts, keeps pictures empty with a brief", () => {
    const r = applyFill(c, answer, "fill");
    const byId = new Map(r.canvas.nodes.map((n) => [n.id, n]));
    const heading = c.nodes.find((n) => n.type === "heading")!, text = c.nodes.find((n) => n.type === "text")!, image = c.nodes.find((n) => n.type === "image")!;
    expect(byId.get(heading.id)!.content).toBe("每天一杯，剛剛好的手沖");
    // "8:00" states opening hours the author never gave: refused, the placeholder stays.
    expect(byId.get(text.id)!.content).toBe(text.content);
    expect(r.rejected.find((x) => x.ref === ref("text"))?.reason).toContain("hours");
    expect(byId.get(image.id)!.assetId).toBe(image.assetId);
    expect(byId.get(image.id)!.content).toBe("窗邊木桌上的手沖咖啡");
    expect(r.canvas.metadata.aiContent?.[image.id]).toMatchObject({ kind: "image-brief", brief: { mustBeReal: true, ratio: "4:5" } });
    expect(r.siteName).toBe("巷口咖啡");
    expect(CanvasSchema.safeParse(r.canvas).success).toBe(true);
  });
  it("a marked fact is allowed and listed for the author", () => {
    const text = c.nodes.find((n) => n.type === "text")!;
    const r = applyFill(c, { ...answer, fill: [{ ref: ref("text"), text: "每週二公休，營業時間［待確認：營業時間］。", pending: ["hours"] }] }, "fill");
    expect(r.applied).toContain(text.id);
    const pending = pendingFacts(r.canvas.metadata.aiContent, (id) => r.canvas.nodes.find((n) => n.id === id)?.content);
    expect(pending).toEqual([{ id: text.id, marks: ["營業時間"], kinds: ["hours"] }]);
  });
  it("too long for the box, unknown handles and filled elements are refused", () => {
    const r = applyFill(c, { ...answer, fill: [{ ref: ref("button"), text: "立即前往了解我們所有的服務內容", pending: [] }, { ref: "b99", text: "多出來的", pending: [] }] }, "fill");
    expect(r.rejected.map((x) => x.reason)).toEqual(["太長，會破壞版面", "不是空白的文字元素"]);
  });
  it("text an element's animation cannot play is refused; the animation stays", () => {
    const heading = c.nodes.find((n) => n.type === "heading")!;
    const withType = { ...c, nodes: c.nodes.map((n) => (n.id === heading.id ? { ...n, effects: [createMotion("typewriter", n.id)] } : n)) };
    const long = "很".repeat(120);
    const r = applyFill(withType, { ...answer, fill: [{ ref: ref("heading"), text: long, pending: [] }] }, "fill");
    expect(r.canvas.nodes.find((n) => n.id === heading.id)!.content).toBe(heading.content);
    expect(CanvasSchema.safeParse(r.canvas).success).toBe(true);
  });
  it("recognises facts written as if real", () => {
    expect(inventedFacts("電話 02-2345-6789")).toContain("phone");
    expect(inventedFacts("拿鐵 NT$ 120")).toContain("price");
    expect(inventedFacts("寫信到 hi@example.com")).toContain("email");
    expect(inventedFacts("台北市中山路 12 號")).toContain("address");
    expect(inventedFacts("榮獲設計大獎")).toContain("award");
    expect(inventedFacts("安靜的角落，適合讀書")).toEqual([]);
    expect(inventedFacts("地址［待確認：地址］")).toEqual([]);
  });
});

describe("an author's title that matches a template title (2026-11-29 acceptance)", () => {
  it("is not a blank when the rest of its group is the author's own words", async () => {
    const { readFileSync } = await import("node:fs");
    const { blanksOf } = await import("./smartFill");
    const draft = JSON.parse(readFileSync(new URL("../tests/fixtures/acceptance-draft-club-20261129.json", import.meta.url), "utf8"));
    const faq = draft.nodes.find((n: { content?: string }) => n.content === "常見問題");
    expect(faq).toBeTruthy();
    expect(blanksOf(draft).map((b) => b.id)).not.toContain(faq.id);
  });
});
