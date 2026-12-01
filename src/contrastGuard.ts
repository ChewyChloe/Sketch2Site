// Quality floor: text stays readable against what is actually behind it (2026-12-01).
// A theme's grey made for a light page could end up on a dark opening (C: 3.62:1). After each
// render this measures the text the owner did not colour themselves; where it falls below WCAG AA
// (4.5:1, 3:1 for large text) against a solid background, its colour is moved toward black or
// white only as far as needed. It changes the rendered page only, never the saved site. Text
// over a picture or gradient is not judged, and a colour the owner chose is kept (reported by the
// site check instead).

type RGB = { r: number; g: number; b: number; a: number };
const parse = (c: string): RGB | null => {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { r, g, b, a };
};
const lum = ({ r, g, b }: RGB) => {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
export const contrast = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a: RGB, b: RGB, t: number): RGB => ({ r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t), b: Math.round(a.b + (b.b - a.b) * t), a: 1 });

function backgroundOf(el: Element, root: Element): RGB | null {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.backgroundImage && s.backgroundImage !== "none") return null;
    const c = parse(s.backgroundColor);
    if (c && c.a > 0.9) return c;
    if (n === root) break;
  }
  return { r: 255, g: 255, b: 255, a: 1 };
}

/** The colour, moved toward black or white just enough to reach the target contrast; null if
 *  already fine. Both directions are tried (white text on a mid red needs to become dark, not
 *  whiter); the smallest change that passes wins, else the higher contrast of the two ends. */
export function readableColour(fg: RGB, bg: RGB, target: number): RGB | null {
  if (contrast(fg, bg) >= target) return null;
  const ends = [{ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 }];
  let best: { c: RGB; t: number } | null = null;
  for (const end of ends) {
    for (let t = 0.1; t <= 1.0001; t += 0.1) {
      const c = mix(fg, end, t);
      if (contrast(c, bg) >= target) { if (!best || t < best.t) best = { c, t }; break; }
    }
  }
  if (best) return best.c;
  return contrast(ends[0], bg) >= contrast(ends[1], bg) ? ends[0] : ends[1];
}

// A Chinese heading split into words (.ph, PageRuntime) is judged as the heading, not word by word.
const TEXT = "h1,h2,h3,h4,p,li,a,button,label,small,strong,em,figcaption,td,th,span:not(.ph)";
/** Applies the floor to a rendered page; returns how many elements were adjusted. */
export function guardContrast(root: HTMLElement): number {
  let fixed = 0;
  // Earlier adjustments are undone first, so a changed background is judged afresh.
  for (const el of root.querySelectorAll<HTMLElement>("[data-contrast-fixed]")) { el.style.removeProperty("color"); el.removeAttribute("data-contrast-fixed"); }
  const els = [...root.querySelectorAll<HTMLElement>(TEXT)].slice(0, 800);
  for (const el of els) {
    if (!el.childNodes.length || ![...el.childNodes].some((n) => (n.nodeType === 3 && n.textContent?.trim()) || (n instanceof HTMLElement && n.classList.contains("ph")))) continue;
    // The owner's colour (inline, or chosen in the text toolbar: data-ts "color") is kept.
    if (el.style.getPropertyValue("color") || el.closest('[data-ts~="color"]')) continue;
    if (el.closest("[data-intent~=\"contrast\"]")) continue;
    // Words over the interactive opening sit on a picture the guard cannot see (Interact.tsx shades it).
    if (el.closest("[data-ix-stage], .ix-layer")) continue;
    // Words in a 3D world sit on a panel in the section's own paper and ink (the guard would read
    // the page behind the translucent panel and grey them).
    if (el.closest("[data-world-corner]")) continue;
    const s = getComputedStyle(el);
    // Opacity is not checked: text fading in is judged by its final colours.
    if (s.visibility === "hidden" || s.display === "none") continue;
    const fg = parse(s.color), bg = backgroundOf(el, root);
    if (!fg || !bg) continue;
    // Outline or knockout lettering (transparent fill, a text stroke, text clipped to a picture or
    // gradient) is a deliberate design, not low contrast (2026-12-01: editorial headings repainted).
    const st = s as CSSStyleDeclaration & { webkitTextStrokeWidth?: string; webkitBackgroundClip?: string; webkitTextFillColor?: string };
    const fill = parse(st.webkitTextFillColor || "") ?? fg;
    if (fg.a < 0.5 || fill.a < 0.5 || parseFloat(st.webkitTextStrokeWidth || "0") > 0 || /text/.test(st.webkitBackgroundClip || s.backgroundClip || "")) continue;
    const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    const better = readableColour(fg, bg, large ? 3 : 4.5);
    if (!better) continue;
    // Important: some layout rules set colours with !important; the floor must still win.
    el.style.setProperty("color", `rgb(${better.r} ${better.g} ${better.b})`, "important");
    el.setAttribute("data-contrast-fixed", "");
    fixed++;
  }
  return fixed;
}
