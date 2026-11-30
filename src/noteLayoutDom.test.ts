// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { drawnSignature, drawnWidths, verifyRendered } from "./noteLayout";

// 2026-12-01 real answer: 「增加上下留白」 was claimed as done while nothing changed. The drawn page
// is now checked: the section's space above must really grow.
describe("more room is checked on the drawn page", () => {
  it("fails when the section's space above did not grow, passes when it did", () => {
    document.body.innerHTML = `<div id="root"><section data-page-id="s1" style="padding-top:80px"><p data-page-id="t">x</p></section></div>`;
    const root = document.getElementById("root")!;
    const before = drawnWidths(root, ["pad:s1"]);
    expect(before["pad:s1"]).toBe(80);
    const expects = [{ n: 1, sectionId: "s1", roomier: ["s1"] }];
    expect(verifyRendered(root, expects, {}, before).map((f) => f.reason)).toEqual(["上下留白在畫面上沒有變多"]);
    root.querySelector<HTMLElement>("section")!.style.paddingTop = "140px";
    expect(verifyRendered(root, expects, {}, before)).toEqual([]);
  });
});

// 2026-12-01 real edit on 林小晴作品集 (保留構圖): the page is drawn from the draft's placement, sections
// have no box of their own, and a correct edit was undone as 「畫面上找不到這一區」. Each part is now
// measured on the section's own elements.
describe("a page that keeps the draft's composition", () => {
  const draw = (effects: string) => { document.body.innerHTML = `<div id="root"><div class="draft-layout"><div class="draft-placement"><h2 data-page-id="h" data-effects="">作品</h2></div><div class="draft-placement"><img data-page-id="i1" data-effects="${effects}"></div><div class="draft-placement"><img data-page-id="i2" data-effects="${effects}"></div></div></div>`; return document.getElementById("root")!; };
  it("finds the section by its elements and keeps a motion that shows", () => {
    let root = draw("");
    const x = { n: 1, sectionId: "s", ids: ["h", "i1", "i2"], moving: ["i1", "i2"] };
    const before = { s: drawnSignature(root, "s", x.ids) };
    expect(before.s).not.toBeNull();
    root = draw("fade-in");
    expect(verifyRendered(root, [x], before)).toEqual([]);
  });
  it("nothing changed on screen is still said", () => {
    const root = draw("");
    const same = verifyRendered(root, [{ n: 1, sectionId: "s", ids: ["h", "i1", "i2"], columns: 2, items: ["i1", "i2"] }], { s: drawnSignature(root, "s", ["h", "i1", "i2"]) });
    expect(same).toEqual([{ n: 1, reason: "畫面上看不出改變", nothing: true }]);
  });
});
