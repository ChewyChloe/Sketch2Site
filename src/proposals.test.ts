import { describe, expect, it } from "vitest";
import { acceptProposal, buildProposals, proposalSlots } from "./proposals";
import { createBlock } from "./blockTemplates";
import { CanvasSchema, type CanvasSpec } from "./spec";
import { FillAnswerSchema } from "./smartFill";

const draft = (): CanvasSpec => {
  const c = CanvasSchema.parse({ schemaVersion: 1, metadata: { name: "巷口咖啡", width: 1440, height: 1200 }, nodes: [], constraints: [] });
  const b = createBlock(c, "hero")!;
  return { ...c, nodes: b.nodes.map((n) => (n.type === "heading" ? { ...n, content: "巷口咖啡，每天一杯", locked: true as const } : n)) };
};
const faq = { template: "faq" as const, why: "先回答訪客最常問的事", texts: ["常見問題", "要預約嗎？\n平日不用，週末建議先預約。", "可以帶寵物嗎？\n可以，請牽好繩子。", "營業時間 9:00 開門"], pending: [] };

describe("proposals (自由創作)", () => {
  it("offers only sections that need no facts, with text slots and budgets", () => {
    const slots = proposalSlots();
    expect(Object.keys(slots).sort()).toEqual(["collage", "cta", "faq", "features", "gallery"]);
    expect(slots.faq.slots[0]).toMatchObject({ type: "heading" });
  });
  it("model answers with anything else are refused by the schema", () => {
    const base = { fill: [], imageBriefs: [], siteName: null };
    expect(FillAnswerSchema.safeParse({ ...base, proposals: [{ ...faq, template: "pricing" }] }).success).toBe(false);
    expect(FillAnswerSchema.safeParse({ ...base, proposals: [faq, faq, faq] }).success).toBe(false);
    expect(FillAnswerSchema.safeParse({ ...base, proposals: [{ ...faq, html: "<b>x</b>" }] }).success).toBe(false);
  });
  it("builds with new ids and checked text; nothing changes until accepted; accepting keeps the preview ids", () => {
    const d = draft();
    const [p] = buildProposals(d, [faq]);
    expect(p.label).toBe("常見問題");
    expect(p.nodes.every((n) => !d.nodes.some((x) => x.id === n.id))).toBe(true);
    expect(p.nodes.map((n) => n.content)).toContain("要預約嗎？\n平日不用，週末建議先預約。");
    // "9:00" states hours the author never gave: refused, the starter text stays.
    expect(p.refused).toBe(1);
    expect(p.nodes.map((n) => n.content).join()).not.toContain("9:00");
    const next = acceptProposal(d, p)!;
    expect(CanvasSchema.safeParse(next).success).toBe(true);
    expect(next.nodes.slice(0, d.nodes.length)).toEqual(d.nodes);
    expect(next.nodes.slice(d.nodes.length).map((n) => n.id)).toEqual(p.nodes.map((n) => n.id));
    expect(next.metadata.aiContent?.[p.nodes[0].id]).toEqual({ kind: "proposed" });
    // The same proposal cannot be added twice.
    expect(acceptProposal(next, p)).toBeNull();
  });
});
