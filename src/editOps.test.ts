import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyEditOps, echoesInstruction, EditAnswerSchema, editJSONSchema, unmetRequirements, type EditAnswer } from "./editOps";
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

describe("real request of 2026-11-30: 三張圖片等寬並排、放大、上下留白、依序淡入", () => {
  const fixture = load("rewrite-gallery-20261130.json");
  const page = PageSchema.parse(fixture.page);
  const section = sectionOf(page, fixture.note.nodeId)!;
  const site = compactSite(page);
  const grid = find(section, (n) => n.type === "grid")!;
  const pics = grid.children!.filter((c) => c.type === "image");
  const reqs = [
    { n: 1, kind: "columns" as const, detail: "三張圖片等寬並排", targets: [site.refOf(grid.id)], already: true },
    { n: 1, kind: "image_size" as const, detail: "放大三張圖片", targets: pics.map((p) => site.refOf(p.id)), already: false },
    { n: 1, kind: "spacing" as const, detail: "增加上下留白", targets: [site.refOf(section.id)], already: false },
    { n: 1, kind: "motion" as const, detail: "三張圖片依序淡入", targets: [site.refOf(grid.id)], already: false },
  ];
  const notes = [{ n: 1, summary: "留白、放大、依序淡入", question: null, options: [] }];
  it("the model's real answer left 'bigger' without an operation: it is reported, not dropped", () => {
    const answer = EditAnswerSchema.parse({ requirements: reqs, notes, ops: [
      { op: "set_style", n: 1, ref: site.refOf(section.id), gap: null, padding: "large", align: null, tone: null, width: null },
      { op: "set_motion", n: 1, ref: site.refOf(grid.id), motion: "fade-in", order: "one_by_one" },
    ] });
    const out = applyEditOps(page, [{ n: 1, sectionId: section.id }], answer, { 1: fixture.note.note });
    expect(unmetRequirements(answer, out.applied).map((r) => r.detail)).toEqual(["放大三張圖片"]);
  });
  it("with set_image_size the row grows (tighter gap and full width at once), keeps three per row and every frame's shape, then says it cannot grow more", () => {
    const answer = EditAnswerSchema.parse({ requirements: reqs, notes, ops: [{ op: "set_image_size", n: 1, ref: site.refOf(grid.id), size: "larger" }] });
    const step = (p: typeof page) => { const out = applyEditOps(p, [{ n: 1, sectionId: section.id }], answer, { 1: fixture.note.note }); return { out, next: { ...p, sections: p.sections.map((x) => (x.id === section.id && out.sections[0] ? out.sections[0] : x)) } }; };
    const one = step(page);
    expect(one.out.refused).toEqual([]);
    expect(one.out.sections[0].sectionLayout?.arrangement).toMatchObject({ mode: "grid", columns: 3, gap: "small" });
    expect(one.out.sections[0].sectionLayout?.fullBleed).toBe(true);
    const g = find(one.out.sections[0], (n) => n.type === "grid")!;
    expect(g.children!.filter((c) => c.type === "image").map((c) => c.frame)).toEqual(pics.map((p) => p.frame));
    const two = step(one.next);
    expect(two.out.refused[0]?.reason).toMatch(/最大/);
  });  // 2026-12-01 real answer: 「增加上下留白」 came back as already done because the section was at the
  // largest padding step, so nothing changed and nothing was reported.
  it("'more room' is never already done: the section at the largest step gets real pixels, in steps, up to a limit", () => {
    const already = EditAnswerSchema.parse({ requirements: reqs.map((r) => (r.kind === "spacing" ? { ...r, already: true } : r)), notes, ops: [] });
    expect(unmetRequirements(already, []).map((r) => r.kind)).toContain("spacing");
    expect(unmetRequirements(already, []).map((r) => r.kind)).not.toContain("columns");
    const atLarge = { ...page, sections: page.sections.map((x) => (x.id === section.id ? { ...x, style: { ...x.style, padding: "large" as const } } : x)) };
    const answer = EditAnswerSchema.parse({ requirements: reqs, notes, ops: [{ op: "set_style", n: 1, ref: site.refOf(section.id), gap: null, padding: "large", align: null, tone: null, width: null }] });
    let p = atLarge; const pads: (number | undefined)[] = []; let last;
    for (let i = 0; i < 5; i++) { last = applyEditOps(p, [{ n: 1, sectionId: section.id }], answer, { 1: fixture.note.note }); if (!last.sections[0]) break; pads.push(last.sections[0].space?.padBlock); const sec = last.sections[0]; p = { ...p, sections: p.sections.map((x) => (x.id === section.id ? sec : x)) }; }
    expect(pads).toEqual([140, 176, 212, 240]);
    expect(last!.refused[0]?.reason).toMatch(/最大/);
  });
});

describe("the browser accepts what the server sends", () => {
  it("requirements with 'already' and refused requirements pass the browser's response schema (2026-11-30: a valid answer was rejected)", async () => {
    const { RewriteResponseSchema } = await import("./sectionRewrite");
    const ok = RewriteResponseSchema.safeParse({ requestId: crypto.randomUUID(), sections: [], notes: [{ n: 1, summary: "放大圖片" }],
      requirements: [{ n: 1, kind: "columns", detail: "三張等寬", targets: ["e16"], already: true }],
      refused: [{ n: 1, op: "requirement", reason: "沒有處理「放大三張圖片」" }] });
    expect(ok.success).toBe(true);
  });
});

describe("text size follows the direction asked (real edit of 2026-12-01)", () => {
  const fixture = load("rewrite-gallery-20261130.json");
  const page = PageSchema.parse(fixture.page);
  const section = sectionOf(page, fixture.note.nodeId)!;
  const heading = find(section, (n) => n.type === "heading")!;
  const at24 = { ...page, sections: page.sections.map((x) => (x.id === section.id ? structuredClone(x) : x)) };
  find(at24.sections.find((x) => x.id === section.id)!, (n) => n.id === heading.id)!.text = { size: 24 };
  const site = compactSite(at24);
  const run = (detail: string, size: number) => applyEditOps(at24, [{ n: 1, sectionId: section.id }], EditAnswerSchema.parse({
    requirements: [{ n: 1, kind: "text_size", detail, targets: [site.refOf(heading.id)], already: false }],
    notes: [{ n: 1, summary: "字級", question: null, options: [] }],
    ops: [{ op: "set_text_style", n: 1, ref: site.refOf(heading.id), size, color: null, bold: null, italic: null, font: null, align: null }],
  }), { 1: detail });
  const sizeOf = (out: ReturnType<typeof run>) => find(out.sections[0], (n) => n.id === heading.id)!.text?.size;
  it("bigger never comes out smaller, smaller never comes out bigger, a size in the right direction is kept", () => {
    expect(sizeOf(run("放大文字", 20))).toBe(29);
    expect(sizeOf(run("文字縮小", 30))).toBe(20);
    expect(sizeOf(run("放大文字", 32))).toBe(32);
  });
});

describe("a box selection is one request (real answer of 2026-12-01: two cards, note 2 reported as not done)", () => {
  const same = "這兩張卡片的文字寫得更具體一點，並加上淡入動畫，其他卡片不要動";
  const reqs = [1, 2].flatMap((n) => [
    { n, kind: "text" as const, detail: "讓兩張卡片的文字更具體", targets: ["e26", "e29"], already: false },
    { n, kind: "motion" as const, detail: "為兩張卡片的文字加上淡入動畫", targets: ["e26", "e29"], already: false },
  ]);
  const answer = EditAnswerSchema.parse({ requirements: reqs, ops: [], notes: [1, 2].map((n) => ({ n, summary: "更新兩張卡片", question: null, options: [] })) });
  const applied = [{ n: 1, op: "set_text", id: "a" }, { n: 1, op: "set_text", id: "b" }, { n: 1, op: "set_motion", id: "a" }, { n: 1, op: "set_motion", id: "b" }];
  const idOf = (ref: string) => ({ e26: "a", e29: "b" })[ref];
  it("work done under note 1 counts for note 2 with the same words, or on the same targets", () => {
    expect(unmetRequirements(answer, applied, { instructions: { 1: same, 2: same } })).toEqual([]);
    expect(unmetRequirements(answer, applied, { instructions: { 1: same, 2: "別的話" }, idOf })).toEqual([]);
  });
  it("a different note with no work of its own on its own targets is still reported", () => {
    expect(unmetRequirements(answer, applied, { instructions: { 1: same, 2: "別的話" } }).map((r) => r.n)).toEqual([2, 2]);
  });
});

describe("copy the owner dictated is not an echo (real region request, 2026-12-01)", () => {
  const ask = "這裡加一張卡片說明外帶：所有飲品都能外帶，自備杯子折五元";
  it("keeps the owner's words after a colon or in quotes, still refuses the instruction itself", () => {
    expect(echoesInstruction("所有飲品都能外帶，自備杯子折五元。", ask)).toBe(false);
    expect(echoesInstruction("自備杯子折五元", ask)).toBe(false);
    expect(echoesInstruction("這裡加一張卡片說明外帶", ask)).toBe(true);
    expect(echoesInstruction("營業時間", "標題改成「營業時間」")).toBe(false);
    expect(echoesInstruction("這裡放一段溫暖的介紹", "這裡放一段溫暖的介紹")).toBe(true);
  });
});

describe("adding a card (real region request, 2026-12-01: 「加一張卡片說明外帶」)", () => {
  const st = (tone: "plain" | "soft" = "plain", padding: "none" | "medium" = "none") => ({ gap: "medium", padding, align: "start", tone, width: "full" }) as const;
  const pid = () => crypto.randomUUID();
  const p = (content: string) => ({ id: pid(), type: "paragraph", content, style: st(), effects: [] });
  const card = (a: string, b: string) => ({ id: pid(), type: "card", style: st("soft", "medium"), effects: [], children: [p(a), p(b)] });
  const page = PageSchema.parse({ schemaVersion: 2, metadata: { title: "山腰咖啡", language: "zh-Hant" }, typography: "sans", styles: "neutral", responsive: { mobileColumns: 1, desktopColumns: 1 },
    sections: [{ id: pid(), type: "section", style: st(), effects: [], children: [{ id: pid(), type: "container", style: st(), effects: [], children: [
      { id: pid(), type: "heading", level: 2, content: "我們在意的事", style: st(), effects: [] },
      { id: pid(), type: "grid", columns: 2, style: st(), effects: [], children: [card("自家烘豆", "每週烘一次。"), card("安靜的長桌", "有插座。")] },
    ] }] }] });
  const section = page.sections[0];
  const site = compactSite(page);
  const ask = "這裡加一張卡片說明外帶：所有飲品都能外帶，自備杯子折五元";
  it("lands with the other cards, styled like them, title and line as written, the owner's words kept", () => {
    const answer = EditAnswerSchema.parse({ requirements: [{ n: 1, kind: "add", detail: "新增外帶卡片", targets: [site.refOf(section.id)], already: false }], notes: [{ n: 1, summary: "新增外帶卡片", question: null, options: [] }],
      ops: [{ op: "add", n: 1, parent: site.refOf(section.id), after: null, type: "card", content: "外帶\n所有飲品都能外帶，自備杯子折五元。", level: null, image: null, link: null }] });
    const out = applyEditOps(page, [{ n: 1, sectionId: section.id }], answer, { 1: ask });
    expect(out.refused).toEqual([]);
    const grid = find(out.sections[0], (n) => n.type === "grid")!;
    const added = grid.children![2];
    expect(added.type).toBe("card");
    expect(added.style).toEqual(grid.children![0].style);
    expect(added.children!.map((c) => c.content)).toEqual(["外帶", "所有飲品都能外帶，自備杯子折五元。"]);
    expect(PageSchema.safeParse({ ...page, sections: [out.sections[0]] }).success).toBe(true);
  });
});

describe("a part no operation can do is said, not dropped (real FAQ note, 2026-12-01)", () => {
  it("an 'other' requirement with no operation is reported; one already true is not", () => {
    const answer = EditAnswerSchema.parse({ requirements: [
      { n: 1, kind: "other", detail: "常見問題改成可展開收合", targets: [], already: false },
      { n: 1, kind: "text_style", detail: "問題文字加粗", targets: [], already: false },
    ], ops: [], notes: [{ n: 1, summary: "加粗並新增一題", question: null, options: [] }] });
    expect(unmetRequirements(answer, [{ n: 1, op: "set_text_style" }]).map((r) => r.detail)).toEqual(["常見問題改成可展開收合"]);
  });
});

describe("questions that open and close (real FAQ note of 2026-12-01 was answered 「目前做不到」)", () => {
  const st = (tone: "plain" | "soft" = "plain", padding: "none" | "medium" = "none") => ({ gap: "medium", padding, align: "start", tone, width: "full" }) as const;
  const pid = () => crypto.randomUUID();
  const p = (content: string) => ({ id: pid(), type: "paragraph", content, style: st(), effects: [] });
  const card = (a: string, b: string) => ({ id: pid(), type: "card", style: st("soft", "medium"), effects: [], children: [p(a), p(b)] });
  const page = PageSchema.parse({ schemaVersion: 2, metadata: { title: "攝影社招生", language: "zh-Hant" }, typography: "sans", styles: "neutral", responsive: { mobileColumns: 1, desktopColumns: 1 },
    sections: [{ id: pid(), type: "section", role: "faq", style: st(), effects: [], children: [{ id: pid(), type: "container", style: st(), effects: [], children: [
      { id: pid(), type: "heading", level: 2, content: "常見問題", style: st(), effects: [] },
      { id: pid(), type: "stack", style: st(), effects: [], children: [card("要自備相機嗎？", "不用，手機就可以。"), card("社費多少？", "每學期三百元。")] },
    ] }] }] });
  const section = page.sections[0], site = compactSite(page);
  const answer = (on: boolean) => EditAnswerSchema.parse({ requirements: [{ n: 1, kind: "interaction", detail: "常見問題改成可展開收合", targets: [site.refOf(section.id)], already: false }], notes: [{ n: 1, summary: "問答可展開收合", question: null, options: [] }], ops: [{ op: "set_disclosure", n: 1, ref: site.refOf(section.id), on }] });
  it("each question card gets the disclosure component, the page stays valid, and the requirement counts as done", () => {
    const out = applyEditOps(page, [{ n: 1, sectionId: section.id }], answer(true), { 1: "常見問題改成可以展開收合的樣式" });
    expect(out.refused).toEqual([]);
    const cards: PageNode[] = []; walk(out.sections[0], (n) => { if (n.type === "card") cards.push(n); });
    expect(cards.map((c) => c.effects.map((e) => e.presetId))).toEqual([["disclosure-panel"], ["disclosure-panel"]]);
    expect(PageSchema.safeParse({ ...page, sections: out.sections }).success).toBe(true);
    expect(unmetRequirements(answer(true), out.applied)).toEqual([]);
    // Asking again says it is already so; turning it off removes it.
    const again = applyEditOps({ ...page, sections: out.sections }, [{ n: 1, sectionId: section.id }], answer(true), {});
    expect(again.refused[0]?.reason).toMatch(/已經/);
    const off = applyEditOps({ ...page, sections: out.sections }, [{ n: 1, sectionId: section.id }], answer(false), {});
    const after: PageNode[] = []; walk(off.sections[0], (n) => { if (n.type === "card") after.push(n); });
    expect(after.every((c) => c.effects.length === 0)).toBe(true);
  });
});
