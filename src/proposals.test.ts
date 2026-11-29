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
    expect(slots.faq).toMatch(/^h\d+( c\d+)+/);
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

describe("kept proposals: stable id, status, dedupe, stale check, one accept", () => {
  const cta = { template: "cta" as const, why: "最後請訪客來店", texts: ["週末來坐坐", "帶本書來，待一個下午。", "看看菜單"], pending: [] };
  it("keeps new ones with an id, the draft version, and pending status; drops repeats of the draft, earlier ones and the instruction", async () => {
    const { keepProposals, similarity } = await import("./proposals");
    const d = draft();
    const built = buildProposals(d, [faq, cta]);
    const first = keepProposals(d, [], built, [], "0123abcd");
    expect(first.proposals.map((p) => [p.template, p.status, p.basis])).toEqual([["faq", "pending", "0123abcd"], ["cta", "pending", "0123abcd"]]);
    expect(first.proposals[0].id).toMatch(/^[0-9a-f-]{36}$/);
    // The same ideas again (a new generation): not listed twice.
    const again = keepProposals(d, first.proposals, buildProposals(d, [faq]), [], "0123abcd");
    expect(again.proposals).toHaveLength(2);
    expect(again.skipped[0].reason).toBe("和先前的提議重複");
    // A heading the draft already has, said a little differently.
    const near = keepProposals(d, [], buildProposals(d, [{ ...cta, texts: ["巷口咖啡，每天一杯！", "帶本書來，待一個下午。", "看看菜單"] }]), [], "0123abcd");
    expect(near.proposals).toEqual([]);
    expect(near.skipped[0].reason).toMatch(/草稿已有類似/);
    // Copy that only repeats the author's instruction is not a proposal.
    const echo = keepProposals(d, [], buildProposals(d, [{ ...cta, texts: ["幫我加一段邀請大家來店裡", "帶本書來，待一個下午。", "看看菜單"] }]), ["幫我加一段邀請大家來店裡"], "0123abcd");
    expect(echo.skipped[0].reason).toBe("只是重複你的指示");
    expect(similarity("常見問題", "常見問答")).toBeGreaterThan(0.3);
  });
  it("accepts once; undo offers it again; a draft that now has it marks it stale; skipped can come back", async () => {
    const { keepProposals, acceptSaved, reviewProposals, decideProposal } = await import("./proposals");
    const d = draft();
    const kept = keepProposals(d, [], buildProposals(d, [faq, cta]), [], "0123abcd").proposals;
    const out = acceptSaved(d, kept, kept[0].id);
    if ("error" in out) throw new Error(out.error);
    expect(out.proposals[0].status).toBe("accepted");
    // Twice: refused, nothing added.
    expect(acceptSaved(out.draft, out.proposals, kept[0].id)).toEqual({ error: "這個提議已經加入了" });
    // Undo (the draft without it): waiting again.
    expect(reviewProposals(d, out.proposals)[0].status).toBe("pending");
    // The author builds a similar CTA by hand: the waiting CTA no longer fits, and says why.
    const manual = { ...out.draft, nodes: [...out.draft.nodes, ...createBlock(out.draft, "cta")!.nodes.map((n) => (n.type === "heading" ? { ...n, content: "週末來坐坐吧" } : n))] };
    const reviewed = reviewProposals(manual, out.proposals);
    expect(reviewed[1].status).toBe("stale");
    expect(reviewed[1].staleReason).toMatch(/週末來坐坐/);
    expect(acceptSaved(manual, out.proposals, kept[1].id)).toEqual({ error: reviewed[1].staleReason });
    // Turned down, then brought back.
    const no = decideProposal(kept, kept[1].id, "rejected");
    expect(no[1].status).toBe("rejected");
    expect(decideProposal(no, kept[1].id, "pending")[1].status).toBe("pending");
    // Every record still passes the draft schema.
    expect(CanvasSchema.safeParse({ ...out.draft, metadata: { ...out.draft.metadata, proposals: out.proposals } }).success).toBe(true);
  });
});

describe("a picture gallery proposal on a page that already shows pictures (real proposals, 2026-12-01)", () => {
  it("is left out as a repeat of the page, and a second gallery proposal as a repeat of the first", async () => {
    const { duplicateReason, keepProposals } = await import("./proposals");
    const base = draft();
    const pic = (n: number) => ({ ...base.nodes[0], id: crypto.randomUUID(), type: "image" as const, content: "作品" + n, assetId: "/assets/workspace.svg", groupId: undefined, x: 80 + n * 300, y: 700, width: 280, height: 200 });
    const gallery = (title: string) => [{ ...base.nodes[0], id: crypto.randomUUID(), type: "heading" as const, content: title, locked: undefined, groupId: undefined }, pic(1), pic(2), pic(3)] as CanvasSpec["nodes"];
    const withGallery = { ...base, nodes: [...base.nodes, ...gallery("上學期的作品")] } as CanvasSpec;
    expect(duplicateReason(withGallery, gallery("社團作品"))).toBe("這一頁已經有圖片展示");
    const built = [{ key: "a", template: "gallery", label: "圖片展示", why: "展示作品", nodes: gallery("社團作品"), refused: 0, pending: [] }, { key: "b", template: "gallery", label: "圖片展示", why: "展示作品", nodes: gallery("作品選集"), refused: 0, pending: [] }] as never;
    const out = keepProposals(base, [], built, [], "basis");
    expect(out.proposals).toHaveLength(1);
    expect(out.skipped.map((s) => s.reason)).toEqual(["和先前的提議重複"]);
  });
});
