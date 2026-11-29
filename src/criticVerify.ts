import type { FixProbe } from "./visualCritic";

// After a critic fix is applied and the page is drawn again: did the fix change the thing the AI
// complained about? A pixel change alone is not enough (a theme can override a style, or a change
// can land on the wrong element); each fix carries a probe tied to its problem.

export type ProbeResult = { addressed: boolean; detail: string };

const unlockedImages = (root: HTMLElement) =>
  // Sections, or the draft's own placement on a page that keeps the draft's composition.
  [...root.querySelectorAll<HTMLImageElement>(".page-section:not([data-locked]) .page-image:not(:has(.page-frame)) img, .draft-placement > .page-image:not([data-locked]):not(:has(.page-frame)) img")];

/** What the photo treatment looks like on the drawn page. */
export function photoTreatment(root: HTMLElement) {
  const img = unlockedImages(root)[0];
  if (!img) return null;
  const s = getComputedStyle(img), frame = img.closest(".page-image");
  const tint = frame ? getComputedStyle(frame, "::before") : null;
  return {
    filter: s.filter, blend: s.mixBlendMode,
    tinted: !!tint && tint.content !== "none" && tint.backgroundColor !== "rgba(0, 0, 0, 0)",
  };
}

export function verifyProbe(root: HTMLElement, probe: FixProbe, before?: Record<string, string>, after?: Record<string, string>): ProbeResult {
  const page = root.matches(".rendered-page") ? root : root.querySelector<HTMLElement>(".rendered-page") ?? root;
  switch (probe.kind) {
    case "root": {
      const v = page.getAttribute(probe.attr);
      const shown = !before || !after || Object.keys(after).some((k) => before[k] !== after[k]);
      if (v !== probe.value) return { addressed: false, detail: "設定沒有生效" };
      return shown ? { addressed: true, detail: "畫面上看得出改變" } : { addressed: false, detail: "設定了，但畫面上看不出改變（可能被你保留的草稿排列蓋過）" };
    }
    case "photo": {
      const t = photoTreatment(page);
      if (!t) return { addressed: false, detail: "頁面上沒有可檢查的照片" };
      const ok = probe.treatment === "natural" ? t.filter === "none" && t.blend === "normal" && !t.tinted
        : probe.treatment === "mono" ? /grayscale\(1\)/.test(t.filter) && !t.tinted
        : probe.treatment === "warm" ? /sepia/.test(t.filter) && !t.tinted
        : /grayscale/.test(t.filter) && t.blend === "multiply";
      const look = /grayscale\(1\)/.test(t.filter) ? "黑白" : /sepia/.test(t.filter) ? "暖色" : t.filter === "none" && t.blend === "normal" && !t.tinted ? "原本的顏色" : "加了濾鏡";
      return { addressed: ok, detail: `照片現在是${look}${t.tinted ? "，有疊色" : ""}` };
    }
    case "font": {
      const h = page.querySelector<HTMLElement>(".role-hero h1, h1.page-heading");
      if (!h) return { addressed: false, detail: "找不到主標題" };
      const family = getComputedStyle(h).fontFamily;
      const first = family.split(",")[0].replace(/["']/g, "").trim();
      // The stack's generic family says what kind of face it is (serif vs sans-serif).
      const generic = family.split(",").map((x) => x.replace(/["']/g, "").trim().toLowerCase()).find((x) => x === "serif" || x === "sans-serif" || x === "system-ui" || x === "monospace");
      const serif = generic ? generic === "serif" : /serif|mincho|明朝|song|georgia|garamond|times|palatino/i.test(first) && !/sans/i.test(first);
      return { addressed: serif === probe.serif, detail: `主標題字體 ${first}` };
    }
    case "space": {
      const e = page.querySelector<HTMLElement>(`[data-page-id="${probe.targetId}"]`);
      if (!e) return { addressed: false, detail: "找不到目標" };
      const s = getComputedStyle(e);
      const got = parseFloat(probe.prop === "padding-block" ? s.paddingTop : s.rowGap);
      // Phones use 62% of a section's padding (the renderer scales it); gaps stay as set.
      const want = probe.prop === "padding-block" && page.getBoundingClientRect().width <= 800 ? probe.px * 0.62 : probe.px;
      return { addressed: Math.abs(got - want) <= 1.5, detail: `${probe.prop === "padding-block" ? "上下留白" : "元件間距"} ${Math.round(got)}px（目標 ${Math.round(want)}px）` };
    }
    case "drawn": {
      const changed = !!before && !!after && before[probe.targetId] !== after[probe.targetId];
      return { addressed: changed, detail: changed ? "畫面上看得出改變" : "畫面上看不出改變" };
    }
  }
}
