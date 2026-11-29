// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { drawnWidths, verifyRendered } from "./noteLayout";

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
