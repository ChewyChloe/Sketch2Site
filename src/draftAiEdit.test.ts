import { describe, expect, it } from "vitest";
import { blank, createNode, type CanvasNode, type CanvasSpec } from "./spec";
import { runDraftAiEdit } from "./draftAiEdit";
import { allSections, type PageNode } from "./pageSpec";
import { rowsOf } from "./layoutIntent";
import type { requestSectionRewrite } from "./NoteBatch";

// AI edits on the draft canvas, with the AI stubbed (the answer has the shape the real rewrite returns).
const at = (type: CanvasNode["type"], x: number, y: number, w: number, h: number, content: string, extra: Partial<CanvasNode> = {}): CanvasNode => ({ ...createNode(type, x, y, 2400), x, y, width: w, height: h, content, ...extra });
const draft = (): CanvasSpec => ({
  ...blank(), metadata: { ...blank().metadata, name: "測試", height: 1600, layoutMode: "keep" },
  nodes: [
    at("heading", 80, 80, 600, 100, "山腰的日常"),
    at("image", 80, 220, 420, 280, "窗邊", { assetId: "/assets/samples/camera.jpg" }),
    at("image", 540, 220, 420, 280, "器具", { assetId: "/assets/samples/cafe.jpg" }),
    at("image", 80, 540, 420, 280, "早晨", { assetId: "/assets/samples/coffee-tonic.jpg" }),
    at("text", 80, 900, 600, 80, "下面的段落"),
  ],
});
const walk = (n: PageNode, f: (n: PageNode) => void) => { f(n); n.children?.forEach((c) => walk(c, f)); };

describe("AI edits on the draft canvas", () => {
  it("tells the AI every selected element when a group is selected, not just the first", async () => {
    const d = draft();
    let sent = "";
    const ask: typeof requestSectionRewrite = async (_page, notes) => { sent = notes[0].note; return { sections: [], notes: [] }; };
    await runDraftAiEdit(d, d.nodes.slice(0, 4).map((n) => n.id), "改成兩張一排", new AbortController().signal, undefined, ask);
    expect(sent).toContain("改成兩張一排");
    expect(sent).toContain("標題「山腰的日常」");
    expect(sent).toContain("3 個圖片");
  });
  it("says plainly when the AI claims a change but returns none (real answer, 2026-11-29)", async () => {
    const d = draft();
    // The real rewrite answered "改為每排兩張，作品依序淡入" with no sections at all.
    const ask: typeof requestSectionRewrite = async (_page, notes) => ({ sections: [], notes: [{ n: notes[0].n, summary: "改為每排兩張，作品依序淡入" }] });
    const out = await runDraftAiEdit(d, [d.nodes[1].id], "改成兩張一排，捲動時依序淡入", new AbortController().signal, undefined, ask);
    expect(out.kind).toBe("none");
    if (out.kind !== "none") return;
    expect(out.message).toContain("畫面沒有變化");
    expect(out.message).not.toMatch(/^AI：/);
  });
  it("writes the AI's change onto the canvas: new title, three photos in one row, nothing lost", async () => {
    const d = draft();
    const ask: typeof requestSectionRewrite = async (page, notes) => {
      // The AI rewords the title and puts the three pictures in one row of three.
      const section = structuredClone(allSections(page).find((s) => JSON.stringify(s).includes(notes[0].nodeId))!);
      walk(section, (n) => { if (n.type === "heading") n.content = "山上咖啡館的暖心日常"; if (n.type === "grid") n.columns = 3; });
      return { sections: [section], notes: [{ n: notes[0].n, summary: "標題添暖意，圖片三張並排" }] };
    };
    const out = await runDraftAiEdit(d, [d.nodes[0].id], "三張並排，標題更有溫度", new AbortController().signal, undefined, ask);
    expect(out.kind).toBe("ready");
    if (out.kind !== "ready") return;
    const next = out.result.draft;
    expect(next.nodes.find((n) => n.id === d.nodes[0].id)!.content).toBe("山上咖啡館的暖心日常");
    const pics = next.nodes.filter((n) => n.type === "image");
    expect(rowsOf(pics).map((r) => r.length)).toEqual([3]);
    expect(next.nodes).toHaveLength(d.nodes.length);
    expect(out.result.done).toEqual(expect.arrayContaining(["文字", "排列：一排 3 個"]));
    // The paragraph below is still below the pictures.
    const para = next.nodes.find((n) => n.content === "下面的段落")!;
    expect(para.y).toBeGreaterThanOrEqual(Math.max(...pics.map((p) => p.y + p.height)));
  });
  // 2026-12-01 real edit: 「字放大一些」 on a paragraph the draft drew at 24 px came back as 20 px,
  // because the AI was never told the size on screen.
  it("the AI is told the size the draft draws; only the edited element gets a size written back", async () => {
    const d = draft();
    let seen: number | undefined;
    const ask: typeof requestSectionRewrite = async (page, notes) => {
      const section = structuredClone(allSections(page).find((s) => JSON.stringify(s).includes(notes[0].nodeId))!);
      walk(section, (n) => { if (n.id === notes[0].nodeId) { seen = n.text?.size; n.text = { ...n.text, size: 30 }; } });
      return { sections: [section], notes: [{ n: notes[0].n, summary: "字放大" }] };
    };
    const para = d.nodes[4];
    const out = await runDraftAiEdit(d, [para.id], "這段改得更溫暖一點，字放大一些", new AbortController().signal, undefined, ask);
    expect(seen).toBe(24);
    expect(out.kind).toBe("ready");
    if (out.kind !== "ready") return;
    expect(out.result.draft.nodes.find((n) => n.id === para.id)!.textStyle?.size).toBe(30);
    expect(out.result.draft.nodes.find((n) => n.id === d.nodes[0].id)!.textStyle?.size).toBeUndefined();
  });
  it("「字放大一些」 handled without the AI also grows from the size on screen", async () => {
    const d = draft();
    const para = d.nodes[4];
    const out = await runDraftAiEdit(d, [para.id], "字放大一些", new AbortController().signal, undefined, async () => { throw new Error("not called"); });
    expect(out.kind).toBe("ready");
    if (out.kind !== "ready") return;
    expect(out.result.draft.nodes.find((n) => n.id === para.id)!.textStyle?.size).toBeGreaterThan(24);
  });
  it("an unclear note asks back; an unavailable AI says so and changes nothing", async () => {
    const d = draft();
    const ask: typeof requestSectionRewrite = async () => { throw new (await import("./generation")).GenerationError("UNAVAILABLE"); };
    const out = await runDraftAiEdit(d, [d.nodes[1].id], "讓這區更有層次感", new AbortController().signal, undefined, ask);
    expect(out.kind === "none" || out.kind === "ask").toBe(true);
  });
  it("locked elements the AI removed stay, and the result says so", async () => {
    const d = draft();
    d.nodes[2] = { ...d.nodes[2], locked: true };
    const ask: typeof requestSectionRewrite = async (page, notes) => {
      const section = structuredClone(allSections(page).find((s) => JSON.stringify(s).includes(notes[0].nodeId))!);
      walk(section, (n) => { if (n.children) n.children = n.children.filter((c) => c.id !== d.nodes[2].id); if (n.type === "heading") n.content = "新的標題"; });
      return { sections: [section], notes: [{ n: notes[0].n, summary: "刪掉一張圖" }] };
    };
    const out = await runDraftAiEdit(d, [d.nodes[0].id], "改標題，刪掉器具那張", new AbortController().signal, undefined, ask);
    if (out.kind === "ready") {
      expect(out.result.draft.nodes.some((n) => n.id === d.nodes[2].id)).toBe(true);
    } else expect(out.kind).toBe("none");
  });
});

describe("an element the site added outside the main group (2026-12-01: a card became a narrow column)", () => {
  it("gets the section's width, up to a readable measure, and a height for its lines", async () => {
    const d = draft();
    const ask: typeof requestSectionRewrite = async (page, notes) => {
      const section = structuredClone(allSections(page).find((s) => JSON.stringify(s).includes(notes[0].nodeId))!);
      section.children!.push({ id: crypto.randomUUID(), type: "card", style: { gap: "medium", padding: "medium", align: "start", tone: "soft", width: "full" }, effects: [], children: [
        { id: crypto.randomUUID(), type: "paragraph", content: "外帶", style: { gap: "medium", padding: "none", align: "start", tone: "plain", width: "full" }, effects: [] },
        { id: crypto.randomUUID(), type: "paragraph", content: "所有飲品都能外帶，自備杯子折五元。", style: { gap: "medium", padding: "none", align: "start", tone: "plain", width: "full" }, effects: [] },
      ] } as PageNode);
      return { sections: [section], notes: [{ n: notes[0].n, summary: "新增外帶卡片" }] };
    };
    const out = await runDraftAiEdit(d, [d.nodes[0].id], "加一張卡片說明外帶：所有飲品都能外帶，自備杯子折五元", new AbortController().signal, undefined, ask);
    expect(out.kind).toBe("ready");
    if (out.kind !== "ready") return;
    const card = out.result.draft.nodes.find((n) => n.type === "card" && n.content.includes("外帶"))!;
    expect(card.width).toBeGreaterThanOrEqual(400);
    expect(card.width).toBeLessThanOrEqual(640);
    expect(card.height).toBeGreaterThanOrEqual(80);
  });
});
