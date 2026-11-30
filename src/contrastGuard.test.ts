// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { contrast, readableColour } from "./contrastGuard";

const c = (r: number, g: number, b: number) => ({ r, g, b, a: 1 });
describe("contrast floor", () => {
  it("leaves readable text alone", () => {
    expect(readableColour(c(20, 20, 20), c(255, 255, 255), 4.5)).toBeNull();
  });
  it("lifts a light-page grey on a dark opening just enough (C: 3.62)", () => {
    const grey = c(107, 107, 107), dark = c(13, 13, 13);
    expect(contrast(grey, dark)).toBeLessThan(4.5);
    const out = readableColour(grey, dark, 4.5)!;
    expect(contrast(out, dark)).toBeGreaterThanOrEqual(4.5);
    // Moved toward white, not jumped to it: still a grey.
    expect(out.r).toBeLessThan(220);
  });
  it("darkens pale text on a light page", () => {
    const out = readableColour(c(200, 200, 200), c(250, 248, 240), 4.5)!;
    expect(contrast(out, c(250, 248, 240))).toBeGreaterThanOrEqual(4.5);
  });
  it("white text on a mid red turns dark, since whiter is impossible", () => {
    const red = c(217, 72, 43);
    const out = readableColour(c(255, 255, 255), red, 4.5)!;
    expect(contrast(out, red)).toBeGreaterThanOrEqual(4.5);
    expect(out.r).toBeLessThan(60);
  });
  it("large text needs 3:1 only", () => {
    expect(readableColour(c(130, 130, 130), c(255, 255, 255), 3)).toBeNull();
  });
});

import { guardContrast } from "./contrastGuard";
describe("contrast floor in a page", () => {
  it("keeps a colour the owner chose in the text toolbar", () => {
    document.body.innerHTML = `<div class="rendered-page" style="background:#0d0d0d"><p id="mine" data-ts="color" style="--ts-color:#333">我選的顏色</p><p id="theirs" style="">主題的灰</p></div>`;
    const root = document.querySelector(".rendered-page") as HTMLElement;
    (document.getElementById("mine") as HTMLElement).style.color = "";
    const style = document.createElement("style"); style.textContent = "p { color: rgb(60, 60, 60); }"; document.head.append(style);
    guardContrast(root);
    expect(document.getElementById("mine")!.hasAttribute("data-contrast-fixed")).toBe(false);
    expect(document.getElementById("theirs")!.hasAttribute("data-contrast-fixed")).toBe(true);
  });
});

describe("contrast floor leaves deliberate lettering alone", () => {
  it("does not repaint outline or knockout text", () => {
    document.body.innerHTML = `<div class="rendered-page" style="background:#ffffff"><h2 id="outline" style="">大字</h2></div>`;
    const style = document.createElement("style"); style.textContent = "#outline { color: rgba(0, 0, 0, 0); -webkit-text-stroke: 1px #111; }"; document.head.append(style);
    guardContrast(document.querySelector(".rendered-page") as HTMLElement);
    expect(document.getElementById("outline")!.hasAttribute("data-contrast-fixed")).toBe(false);
  });
});

describe("contrast floor on a Chinese heading split into words", () => {
  it("judges and fixes the heading itself, not each word piece", () => {
    document.body.innerHTML = `<div class="rendered-page" style="background:#ffffff"><h2 id="split"><span class="ph">圖書館</span><span class="ph">座位</span></h2></div>`;
    const style = document.createElement("style"); style.textContent = "#split { color: rgb(200, 200, 200); }"; document.head.append(style);
    guardContrast(document.querySelector(".rendered-page") as HTMLElement);
    expect(document.getElementById("split")!.hasAttribute("data-contrast-fixed")).toBe(true);
    expect(document.querySelectorAll(".ph[data-contrast-fixed]")).toHaveLength(0);
  });
});
