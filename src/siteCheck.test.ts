import { describe, expect, it } from "vitest";
import { checkSite, contrastRatio, issueSummary } from "./siteCheck";
import { PageSchema, type PageSpec } from "./pageSpec";

const style = () => ({ gap: "medium", padding: "medium", align: "start", tone: "plain", width: "full" }) as const;
const id = () => crypto.randomUUID();
function page(children: Record<string, unknown>[], title = "小島咖啡"): PageSpec {
  return PageSchema.parse({ schemaVersion: 2, metadata: { title, language: "zh-Hant" }, typography: "sans", styles: "neutral", responsive: { mobileColumns: 1, desktopColumns: 1 },
    sections: [{ id: id(), type: "section", style: style(), effects: [], children: children.map((c) => ({ id: id(), style: style(), effects: [], ...c })) }] });
}
const titles = (p: PageSpec) => checkSite(p).map((i) => i.title);

describe("pre-launch check on page data", () => {
  it("a finished page passes", () => {
    const ok = page([{ type: "heading", level: 1, content: "小島咖啡，每天現烘" }, { type: "image", src: "/assets/samples/cafe.jpg", alt: "店裡的吧台" }, { type: "button", content: "預約座位", href: "https://booking.island-coffee.tw/" }]);
    expect(checkSite(ok)).toEqual([]);
    expect(issueSummary([])).toBe("沒有發現問題，可以上線");
  });
  it("finds the problems a non-designer misses", () => {
    const bad = page([
      { type: "heading", level: 2, content: "例如：輸入你的標題" },
      { type: "image", src: "/assets/samples/cafe.jpg", alt: "照片" },
      { type: "button", content: "報名", href: "https://example.com/" },
      { type: "paragraph", content: "很長".repeat(200) },
    ], "未命名草稿");
    const t = titles(bad);
    for (const want of ["網站名稱還沒取", "沒有主標題", "還有範本文字沒改", "圖片沒有說明文字", "按鈕連到範例網址", "段落太長"]) expect(t).toContain(want);
    const errors = checkSite(bad).filter((i) => i.level === "error");
    expect(errors.every((i) => i.advice.length > 6)).toBe(true);
    expect(issueSummary(checkSite(bad))).toMatch(/項需修正/);
    // Element issues point at the element.
    expect(checkSite(bad).find((i) => i.title === "圖片沒有說明文字")!.targetId).toBe(bad.sections[0].children![1].id);
  });
});

describe("contrast", () => {
  it("matches the WCAG formula", () => {
    expect(contrastRatio("rgb(0, 0, 0)", "rgb(255, 255, 255)")).toBeCloseTo(21, 0);
    expect(contrastRatio("rgb(119, 119, 119)", "rgb(255, 255, 255)")).toBeCloseTo(4.48, 1);
    expect(contrastRatio("nope", "rgb(0,0,0)")).toBeNull();
  });
});

describe("pages need a way in, and words should say something", () => {
  const sub = (pid: string) => ({ id: pid, title: "活動紀錄", sections: [{ id: id(), type: "section", style: style(), effects: [], children: [{ id: id(), type: "heading", level: 1, content: "去年的活動", style: style(), effects: [] }] }] });
  const base = (extra: Record<string, unknown>, children: Record<string, unknown>[] = []) => {
    const p = page([{ type: "heading", level: 1, content: "攝影社" }]);
    // The button is added before the final parse: its target page exists only once the subpages do.
    const first = { ...p.sections[0], children: [...(p.sections[0] as { children: unknown[] }).children, ...children.map((c) => ({ id: id(), style: style(), effects: [], ...c }))] };
    return PageSchema.parse({ ...p, sections: [first], home: { id: id(), title: "首頁" }, ...extra });
  };
  it("a page in the menu, or linked by a button, is fine; one with neither is reported", () => {
    const pid = id();
    expect(titles(base({ subpages: [sub(pid)], chrome: { nav: true, footer: true } }))).not.toContain("「活動紀錄」這一頁沒有入口");
    // The menu is off and nothing links to it.
    expect(titles(base({ subpages: [sub(pid)], chrome: { nav: false, footer: true } }))).toContain("「活動紀錄」這一頁沒有入口");
    // Hidden from the menu, but a button goes there.
    const hidden = { subpages: [sub(pid)], chrome: { nav: true, footer: true, navItems: [{ id: pid, hidden: true }] } };
    expect(titles(base(hidden))).toContain("「活動紀錄」這一頁沒有入口");
    expect(titles(base(hidden, [{ type: "button", content: "看活動紀錄", href: "#" + pid }]))).not.toContain("「活動紀錄」這一頁沒有入口");
  });
  it("an empty stock phrase is pointed out; a literal 打造 is not", () => {
    expect(titles(page([{ type: "heading", level: 1, content: "一站式攝影解決方案" }]))).toContain("這句話很多網站都在用");
    expect(titles(page([{ type: "heading", level: 1, content: "手工打造的木椅" }]))).not.toContain("這句話很多網站都在用");
  });
});
