import { describe, expect, it } from "vitest";
import { layoutAsk, pinLayout } from "./noteLayout";
import type { PageNode } from "./pageSpec";

const style = { gap: "medium", padding: "medium", align: "start", tone: "plain", width: "full" } as const;
const node = (id: string, type: PageNode["type"], children?: PageNode[], extra: Partial<PageNode> = {}): PageNode => ({ id, type, style, effects: [], ...(children ? { children } : {}), ...extra }) as PageNode;
const gallery = (lock = false) => node("s1", "section", [node("c1", "container", [node("h", "heading", undefined, { content: "標題", level: 2 }), node("g", "grid", [1, 2, 3].map((i) => node("i" + i, "image", undefined, { src: "/x.png", alt: "x" })), { columns: 3 })])], { role: "gallery", ...(lock ? { lock: { layout: true } } : {}) });

describe("notes that ask for an arrangement", () => {
  it("reads how many side by side", () => {
    expect(layoutAsk("這一區改成三張並排的卡片")).toEqual({ columns: 3 });
    expect(layoutAsk("改成兩欄")).toEqual({ columns: 2 });
    expect(layoutAsk("圖片直排就好")).toEqual({ columns: 1 });
    expect(layoutAsk("排成一排")).toEqual({});
    expect(layoutAsk("標題寫得更溫暖")).toBeNull();
  });
  it("makes the arrangement explicit so the theme cannot override it", () => {
    const pin = pinLayout(gallery(), { columns: 3 });
    expect("section" in pin && pin.section.sectionLayout?.arrangement).toEqual({ mode: "grid", columns: 3, gap: "medium", mobile: "stack" });
    expect("columns" in pin && pin.columns).toBe(3);
  });
  it("does not touch a locked layout or promise more than fits", () => {
    expect(pinLayout(gallery(true), { columns: 3 })).toEqual({ issue: "這一區的排版已鎖定" });
    expect(pinLayout(gallery(), { columns: 5 })).toEqual({ issue: "一排最多放 3 個，沒辦法排成 5 個" });
  });
});

describe("the number next to the arrangement word (real note, 2026-11-29)", () => {
  it("reads 「六張作品改成兩張一排」 as two in a row", () => {
    expect(layoutAsk("六張作品改成兩張一排，圖放大，捲動時依序淡入")).toEqual({ columns: 2 });
    expect(layoutAsk("作品一排三張")).toEqual({ columns: 3 });
    expect(layoutAsk("三張並排")).toEqual({ columns: 3 });
  });
});

