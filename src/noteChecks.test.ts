import { describe, expect, it } from "vitest";
import { askedAspects, changedAspects, unmet } from "./noteChecks";
import type { PageNode } from "./pageSpec";

const style = { gap: "medium", padding: "none", align: "start", tone: "plain", width: "full" } as const;
const heading = (content: string, extra: Partial<PageNode> = {}): PageNode => ({ id: "h", type: "heading", level: 1, content, style, effects: [], ...extra });
const section = (child: PageNode): PageNode => ({ id: "s", type: "section", style, effects: [], children: [child] });

describe("asked for, and really changed", () => {
  it("reads size, colour, motion and arrangement from a note", () => {
    expect(askedAspects("標題寫得更有溫度一點，字再大一些，顏色用品牌的綠色")).toEqual(["style"]);
    expect(askedAspects("三張並排，加上淡入")).toEqual(["motion", "layout"]);
    expect(askedAspects("寫得更像咖啡館")).toEqual([]);
  });
  it("the real 2026-11-29 answer: words changed, size and colour did not — that is reported", () => {
    const before = section(heading("山腰上，慢慢喝一杯手沖"));
    const after = section(heading("山腰上，為你留一杯暖暖的手沖"));
    expect(unmet("標題寫得更有溫度一點，字再大一些，顏色用品牌的綠色", changedAspects(before, after))).toEqual(["style"]);
    const styled = section(heading("山腰上，為你留一杯暖暖的手沖", { text: { size: 64, color: "#2f5d50" } }));
    expect(unmet("字再大一些，顏色用品牌的綠色", changedAspects(before, styled))).toEqual([]);
  });
});

describe("a box selection changes only what was selected (real answer, 2026-11-29)", () => {
  it("the AI also shortened 安靜的長桌, which was not selected: that card comes back as it was", async () => {
    const fx = (await import("../tests/fixtures/rewrite-batch-20261129.json")).default as { selected: string[]; before: PageNode; after: PageNode };
    const { keepOutside } = await import("./noteChecks");
    const texts = (n: PageNode, out: string[] = []) => { if (n.content) out.push(n.content); n.children?.forEach((c) => texts(c, out)); return out; };
    expect(texts(fx.after)).not.toContain("桌邊有插座，可以待一整個下午。");
    const kept = keepOutside(fx.before, fx.after, fx.selected);
    expect(kept.reverted).toBeGreaterThan(0);
    expect(texts(kept.section)).toEqual(expect.arrayContaining(texts(fx.before).filter((t) => t.includes("長桌") || t.includes("插座"))));
    // The selected card keeps the AI's shorter line.
    expect(texts(kept.section)).toContain(texts(fx.after).find((t) => t.startsWith("每週烘一次"))!);
  });
});

describe("bigger pictures are not bigger words (real note, 2026-11-29)", () => {
  it("does not ask for text size when the note enlarges pictures", () => {
    expect(askedAspects("六張作品改成兩張一排，圖放大，捲動時依序淡入").sort()).toEqual(["layout", "motion"]);
    expect(askedAspects("標題放大")).toContain("style");
  });
});

describe("bigger means bigger than it is drawn now (real answer, 2026-11-29)", () => {
  it("raises an AI size that is below the drawn size when the note asks for bigger words", async () => {
    const { sizeTowardAsk } = await import("./noteChecks");
    const h = { id: "h", type: "heading", content: "林小晴", style: {}, effects: [] } as unknown as PageNode;
    const before = { id: "s", type: "section", style: {}, effects: [], children: [h] } as unknown as PageNode;
    const after = { ...before, children: [{ ...h, text: { size: 48, color: "#e4572e" } }] } as unknown as PageNode;
    const out = sizeTowardAsk(before, after, "標題改用品牌的橘色，字再大一點", () => 56);
    expect(out.children![0].text).toEqual({ size: 64, color: "#e4572e" });
    // Already bigger than drawn: left alone. Pictures made bigger: not about words.
    expect(sizeTowardAsk(before, after, "字再大一點", () => 40).children![0].text?.size).toBe(48);
    expect(sizeTowardAsk(before, after, "圖放大", () => 56).children![0].text?.size).toBe(48);
  });
});

describe("bigger, but the longest phrase still fits its column", () => {
  it("caps the raised size at the room the element has", async () => {
    const { sizeTowardAsk } = await import("./noteChecks");
    const h = { id: "h", type: "heading", content: "林小晴", style: {}, effects: [] } as unknown as PageNode;
    const before = { id: "s", type: "section", style: {}, effects: [], children: [h] } as unknown as PageNode;
    const after = { ...before, children: [{ ...h, text: { size: 56 } }] } as unknown as PageNode;
    expect(sizeTowardAsk(before, after, "字再大一點", () => 67, () => 72).children![0].text?.size).toBe(72);
    expect(sizeTowardAsk(before, after, "字再大一點", () => 67, () => 200).children![0].text?.size).toBe(77);
  });
});
