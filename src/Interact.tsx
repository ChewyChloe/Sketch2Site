import { useEffect, useRef, useState } from "react";

// The flat, interactive kind of site (2026-12-01). One idea the visitor acts out, written by the
// direction for this site: a verb ("換一本") and a few choices. Choosing one changes the whole
// opening: its picture, the line under the headline and the site's accent colour, which is taken
// from that picture. Since 2026-12-04 the page is staged like a told story, and the direction
// decides how (ixStaging.ts): the opening's layout, one screen per section that holds still while
// the next one arrives (cut), its parts coming together as it does (build), a mark that keeps
// the place, the choice carried on a badge that can be changed anywhere, and a last screen that
// answers the choice made at the start. Pictures sit on a rail to drag and the cursor names what
// can be done. The page's own content stays where it is; this only adds layers and marks, and
// does nothing when the visitor prefers less motion.
import { carryAt, shotPose, stagingFor, tidyCarry, tidyScreens, titleStep, IX_MARGIN, IX_COLUMN, type IxDirected, type IxPart, type IxStaging } from "./ixStaging";
/** One of a screen's parts, placed by the direction: its elements move as one piece from where the page put them. */
type Placed = { els: HTMLElement[]; scene: number; i: number; part: IxPart; dx: number; dy: number; s: number; turn: number };
const groups: Record<string, string> = { title: ".page-heading", text: ".page-paragraph", items: ".page-card", picture: ".page-image", action: ":is(.page-button, .page-form)" };
type Option = { label: string; line: string; close?: string };
type Shot = { src: string; colour: string };

/** A picture's own colour, strong enough to be the accent. */
function colourOf(img: HTMLImageElement): string {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 24;
    const g = c.getContext("2d")!; g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    let best = [120, 90, 60], top = -1;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gr = d[i + 1], b = d[i + 2], max = Math.max(r, gr, b), min = Math.min(r, gr, b), sat = max ? (max - min) / max : 0, light = (max + min) / 510;
      const score = sat * (1 - Math.abs(light - 0.45) * 1.6);
      if (score > top) { top = score; best = [r, gr, b]; }
    }
    // Darkened a little so white words on it stay readable.
    const k = 0.78; return `rgb(${Math.round(best[0] * k)} ${Math.round(best[1] * k)} ${Math.round(best[2] * k)})`;
  } catch { return ""; }
}
const ready = (img: HTMLImageElement) => { img.loading = "eager"; return img.complete ? Promise.resolve() : new Promise<void>((r) => { const done = () => r(); img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true }); setTimeout(done, 5000); }); };

export function Interact({ verb, options, shots: cams, carry, screens, ...given }: { verb: string; options: Option[] } & IxStaging & IxDirected) {
  // Screens the direction composed itself replace every named layout.
  const free = !!screens?.length;
  const [frame0, setFrame0] = useState<{ pic?: React.CSSProperties; pick?: React.CSSProperties }>({});
  const stage = stagingFor(verb + options.map((o) => o.label).join(""), given);
  const layer = useRef<HTMLDivElement>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const [pick, setPick] = useState(0);
  const [from, setFrom] = useState({ x: 70, y: 60 });
  // The screens after the opening: how many, which one is in view, and where the last one starts.
  const [scenes, setScenes] = useState<{ count: number; last: number | null }>({ count: 0, last: null });
  const [at, setAt] = useState(-1);

  useEffect(() => {
    const el = layer.current, root = el?.closest<HTMLElement>(".rendered-page");
    if (!el || !root) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false, frame = 0, tops: number[] = [], seen = -1;
    const sections = [...root.querySelectorAll<HTMLElement>(".page-section")].filter((s) => !s.parentElement?.closest(".page-section"));
    const hero = sections.find((s) => s.classList.contains("role-hero")) ?? sections[0];
    if (!hero) return;
    const acts = sections.filter((s) => s !== hero && !s.classList.contains("role-footer"));
    const parts: HTMLElement[] = [];
    let placed: Placed[] = [], born = 0;
    // The direction's screens, held to the grid (ixStaging.ts). A still copy shows every screen arrived, for the direction to look at.
    const laid = screens ? tidyScreens(screens) : [], still = !!root.closest("[data-ix-still]");
    let scroller: HTMLElement | null = root.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    const viewH = () => (scroller ? scroller.clientHeight : window.innerHeight);
    const viewTop = () => scroller?.getBoundingClientRect().top ?? 0;
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      const total = (scroller ? scroller.scrollHeight - scroller.clientHeight : document.documentElement.scrollHeight - window.innerHeight) || 1;
      const y = scroller ? scroller.scrollTop : window.scrollY;
      root.style.setProperty("--ix-scroll", Math.min(1, Math.max(0, y / total)).toFixed(4));
      // Each screen knows how far it has arrived (in) and how far the next one has covered it (out).
      const rootY = root.getBoundingClientRect().top - viewTop(), vh = viewH(), small = root.clientWidth < 720;
      // (A screen the page ends on before it reaches the top still counts as fully arrived at the very end.)
      const ins = still ? tops.map(() => 1) : tops.map((t) => { const most = 1 - (rootY + y - total + t) / vh; return Math.min(1, Math.max(0, (1 - (rootY + t) / vh) / (most > 0.15 && most < 1 ? most : 1))); });
      acts.forEach((s, i) => { s.style.setProperty("--ix-in", ins[i].toFixed(3)); s.style.setProperty("--ix-out", (still ? 0 : ins[i + 1] ?? 0).toFixed(3)); });
      hero.style.setProperty("--ix-out", (still ? 0 : ins[0] ?? 0).toFixed(3));
      // The direction's own camera on each screen, and the thing it carries from screen to screen.
      acts.forEach((s, i) => { const shot = cams?.[i]; if (!shot) return; const c = shotPose(shot, ins[i], still ? 0 : ins[i + 1] ?? 0);
        // A phone has no room at the sides: the camera pans and tilts less there, and never pushes text off the screen.
        if (small) { c.x *= 0.25; c.tilt *= 0.4; c.zoom = Math.min(1.12, Math.max(0.86, c.zoom)); }
        s.style.setProperty("--ix-cam", `translate(${c.x.toFixed(2)}%, ${c.y.toFixed(2)}%) scale(${c.zoom.toFixed(3)}) rotate(${c.tilt.toFixed(2)}deg)`); });
      const thing = carry && el.querySelector<HTMLElement>(".ix-carry");
      if (carry && thing) { const c = carryAt(free ? tidyCarry(carry, laid, acts.length) : carry, ins.reduce((a, v) => a + v, 0));
        // It never rests half off the screen.
        const hx = c.size / 2, hy = (c.size * root.clientWidth) / Math.max(1, vh) / 2; c.x = Math.min(100 - hx, Math.max(hx, c.x)); c.y = Math.min(100 - hy, Math.max(hy, c.y));
        thing.style.cssText = `left:${c.x.toFixed(2)}%;top:${c.y.toFixed(2)}%;width:${c.size.toFixed(2)}cqi;rotate:${c.turn.toFixed(1)}deg;--ix-round:${c.round.toFixed(1)}%`; }
      // Each part the direction placed: from where it comes in, to where the direction put it.
      if (placed.length) {
        const W = root.clientWidth, load = still ? 1 : Math.min(1, (performance.now() - born) / 1100);
        for (const p of placed) {
          const raw = still ? 1 : p.scene < 0 ? load * 1.4 - p.i * 0.12 : ((ins[p.scene] ?? 1) - 0.3 - p.i * 0.07) / 0.45, k0 = Math.min(1, Math.max(0, raw)), k = k0 * k0 * (3 - 2 * k0), f = p.part.from, far = small ? 0.3 : 1;
          const t = `translate(${(p.dx + (f.x * far * W / 100) * (1 - k)).toFixed(1)}px, ${(p.dy + (f.y * vh / 100) * (1 - k)).toFixed(1)}px) rotate(${(p.turn + f.tilt * (1 - k)).toFixed(2)}deg) scale(${(p.s * (f.zoom + (1 - f.zoom) * k)).toFixed(3)})`;
          for (const e of p.els) { e.style.transform = t; e.style.opacity = k.toFixed(3); }
        }
        if (load < 1) onScroll();
      }
      const now = ins.reduce((a, v, i) => (v > 0.5 ? i : a), -1);
      if (now !== seen) { seen = now; setAt(now); }
    }); };
    const measure = () => {
      const rr = root.getBoundingClientRect(), vh = viewH();
      root.toggleAttribute("data-ix-narrow", rr.width < 720);
      // A phone keeps the plain opening (the picture behind the words); wider screens get the direction's own.
      if (free && root.dataset.interact) { const wide = rr.width >= 720; if (wide) { hero.dataset.ixFirst = ""; delete hero.dataset.ixStage; } else { hero.dataset.ixStage = ""; delete hero.dataset.ixFirst; } }
      // One screen, less whatever sits above the opening (the navigation bar).
      root.style.setProperty("--ix-vh", Math.max(360, vh - Math.max(0, hero.getBoundingClientRect().top - rr.top)) + "px");
      root.style.setProperty("--ix-full", vh + "px");
      const hr = hero.getBoundingClientRect();
      setBox({ top: hr.top - rr.top, height: hr.height });
      // Where each screen starts when nothing holds it (a held screen reports where it is held):
      // the screens follow one another, so each starts where the one before it ends.
      let top = hr.bottom - rr.top;
      tops = acts.map((s) => { const t = top; top += s.offsetHeight; return t; });
      // A screen holds still under the next one only if all of it fits the window.
      // The last one is never held: nothing arrives over it, and its closing line scrolls with it.
      // (Screens the direction composed are each exactly one window, so all of them hold.)
      acts.forEach((s, i) => s.toggleAttribute("data-ix-pin", !still && i < acts.length - 1 && ((free && rr.width >= 720) || s.offsetHeight <= vh + 2)));
      setScenes({ count: acts.length, last: acts.length ? tops[tops.length - 1] : null });
      if (free) place(rr, vh);
      onScroll();
    };
    // Reads where the page put each part, then works out the move to where the direction wants it.
    const place = (rr: DOMRect, vh: number) => {
      for (const p of placed) for (const e of p.els) { e.style.transform = "none"; e.style.transformOrigin = ""; e.style.width = ""; e.style.maxWidth = ""; e.style.height = ""; e.style.whiteSpace = ""; e.style.textAlign = ""; e.style.aspectRatio = ""; e.style.flex = ""; e.style.borderRadius = ""; delete e.dataset.ixPlate; delete e.dataset.ixRow; }
      root.setAttribute("data-ix-measuring", "");
      const small = rr.width < 720, H = Math.max(360, vh - Math.max(0, hero.getBoundingClientRect().top - rr.top));
      const next: Placed[] = [], open: { pic?: React.CSSProperties; pick?: React.CSSProperties } = {};
      // Every part is given its size first and measured after, so one part's new size cannot spoil another's measured place.
      for (const sizing of [true, false]) [hero, ...acts].forEach((s, n) => {
        // The screen is the section itself (a side menu takes its own room).
        const sr = s.getBoundingClientRect(), fits = !small, h = n === 0 ? H : vh, W = sr.width, x0 = sr.left - rr.left;
        const all = laid[n]?.parts ?? [];
        // Where each part of this screen ends up, to keep words off one another and to see which sit on a picture.
        const wordsAt: { p: Placed; x: number; y: number; hw: number; hh: number }[] = [], pics: { l: number; t: number; r: number; b: number }[] = [];
        all.forEach((part, i) => {
          if (sizing && (part.what === "choice" || (n === 0 && part.what === "picture"))) return;
          if (n === 0 && part.what === "picture") { if (!small) { pics.push({ l: ((part.x - part.w / 2) / 100) * W, r: ((part.x + part.w / 2) / 100) * W, t: ((part.y - (part.h || part.w * 0.75 * W / H) / 2) / 100) * H, b: ((part.y + (part.h || part.w * 0.75 * W / H) / 2) / 100) * H }); open.pic = { left: x0 + ((part.x - part.w / 2) / 100) * W, top: sr.top - rr.top + ((part.y - (part.h || part.w * 0.75 * W / H) / 2) / 100) * H, width: (part.w / 100) * W, height: ((part.h || part.w * 0.75 * W / H) / 100) * H, borderRadius: `${part.round}%`, rotate: `${part.turn}deg` }; } return; }
          if (part.what === "choice") { if (n === 0 && !small) open.pick = { left: x0 + (Math.min(92, Math.max(8, part.x)) / 100) * W, top: sr.top - rr.top + (Math.min(94, Math.max(6, part.y)) / 100) * H, rotate: `${part.turn}deg` }; return; }
          const sel = groups[part.what]; if (!sel) return;
          let els = [...s.querySelectorAll<HTMLElement>(sel)].filter((e) => !e.parentElement?.closest(".page-card") && e.offsetWidth > 0);
          // A row of pictures to drag moves as the row it is.
          if (part.what === "picture" && s.hasAttribute("data-ix-rail")) { const rail = s.querySelector<HTMLElement>(":is(.page-grid, .page-gallery)"); if (rail) els = [rail]; }
          // A kind named several times on one screen (three pictures, each with its own place) shares its elements out in order.
          const same = all.filter((q) => q.what === part.what), nth = same.indexOf(part);
          if (same.length > 1) els = nth === same.length - 1 ? els.slice(nth) : els.slice(nth, nth + 1);
          if (!els.length) return;
          // Running text is set to the width the direction gave and wraps there; a title is sized by its own words.
          // A card given a place of its own is set to that width too (a wide row, a narrow note); cards placed together keep their own.
          const row = fits && part.what === "items" && same.length > 1 && els.length === 1;
          if (row) { const e = els[0]; e.style.setProperty("width", `${((part.w / 100) * W).toFixed(0)}px`, "important"); e.style.setProperty("max-width", "none", "important"); e.style.setProperty("flex", "none", "important"); e.dataset.ixRow = ""; }
          if (fits && part.what === "text") for (const e of els) { e.style.width = `${((part.w / 100) * W).toFixed(0)}px`; e.style.maxWidth = "none"; }
          // A title is one line, as wide as the direction said. A picture given a height is cut to that frame.
          if (fits && part.what === "title") for (const e of els) { e.style.setProperty("white-space", "nowrap", "important"); e.style.setProperty("max-width", "none", "important"); }
          const framed = fits && part.what === "picture" && part.h > 0 && els.length === 1 && els[0].classList.contains("page-image");
          if (framed) { const e = els[0], set = (k: string, v: string) => e.style.setProperty(k, v, "important"); set("width", `${((part.w / 100) * W).toFixed(0)}px`); set("max-width", "none"); set("height", `${((part.h / 100) * h).toFixed(0)}px`); set("aspect-ratio", "auto"); set("flex", "none"); e.style.borderRadius = `${part.round}%`; }
          if (sizing) return;
          const rects = els.map((e) => { if (part.what !== "title") return e.getBoundingClientRect(); const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); return q.width ? q : e.getBoundingClientRect(); });
          const boxes = els.map((e) => e.getBoundingClientRect());
          const l = Math.min(...rects.map((r) => r.left)), t = Math.min(...rects.map((r) => r.top)), r = Math.max(...rects.map((q) => q.right)), b = Math.max(...rects.map((q) => q.bottom));
          const uw = Math.max(1, r - l), uh = Math.max(1, b - t), cx = (l + r) / 2, cy = (t + b) / 2;
          els.forEach((e, j) => { e.style.transformOrigin = `${(cx - boxes[j].left).toFixed(1)}px ${(cy - boxes[j].top).toFixed(1)}px`; e.dataset.ixFreePart = ""; });
          let dx = 0, dy = 0, sc = 1, turn = 0;
          if (fits) {
            // Its width is the direction's; it never grows past the screen, and stays inside it.
            sc = part.what === "text" || framed || row ? 1 : Math.min(part.what === "action" ? 1.7 : part.what === "items" ? 1.5 : 4, Math.max(0.3, ((part.w / 100) * W) / uw), (W * 0.96) / uw, (h * 0.9) / uh);
            // A title takes one of a few sizes, the same steps on every screen.
            if (part.what === "title") { const size = parseFloat(getComputedStyle(els[0]).fontSize) || 32; let px = titleStep(size * sc, W); while (px > W * 0.021 && (uw * px) / size > W * (1 - IX_MARGIN / 50)) px = titleStep(px - 1, W); sc = px / size; }
            const hw = (uw * sc) / 2, hh = (uh * sc) / 2, left = ((part.x - part.w / 2) / 100) * W, right = ((part.x + part.w / 2) / 100) * W, edge = (IX_MARGIN / 100) * W;
            // Words start on the column the direction named (or end on it, when they were set against the right margin); centred ones stay centred.
            const mid = Math.abs(part.x - 50) < 2 || part.what === "picture" || part.what === "items", toRight = !mid && right >= W - edge - 1 && left > edge + (IX_COLUMN / 100) * W;
            const want = mid ? (part.x / 100) * W : toRight ? right - hw : left + hw;
            // Running text reads from the edge it was set against.
            if (part.what === "text") for (const e of els) e.style.setProperty("text-align", mid ? "center" : toRight ? "end" : "start", "important");
            const tx = Math.min(W - hw - (framed && part.w >= 99 ? 0 : 8), Math.max(hw + (framed && part.w >= 99 ? 0 : 8), want)), ty = Math.min(h - hh - 8, Math.max(hh + 8, (part.y / 100) * h));
            dx = sr.left + tx - cx; dy = sr.top + ty - cy; turn = part.turn;
            const made: Placed = { els, scene: n - 1, i, part, dx, dy, s: sc, turn };
            next.push(made);
            if (part.what === "picture") pics.push({ l: tx - hw, r: tx + hw, t: ty - hh, b: ty + hh }); else wordsAt.push({ p: made, x: tx, y: ty, hw, hh });
            return;
          }
          next.push({ els, scene: n - 1, i, part, dx, dy, s: sc, turn });
        });
        // The last screen's top belongs to the line that answers the visitor's choice.
        if (fits && all.length && n > 1 && n === acts.length) wordsAt.push({ p: { els: [], scene: n - 1, i: 0, part: all[0], dx: 0, dy: 0, s: 1, turn: 0 }, x: W / 2, y: h * 0.12, hw: W * 0.3, hh: h * 0.09 });
        // Words never sit on other words: from the top down, each one that would is moved under the one it hits.
        const gap = h * 0.025; wordsAt.sort((a, b) => a.y - a.hh - (b.y - b.hh));
        wordsAt.forEach((b, j) => { for (const a of wordsAt.slice(0, j)) if (Math.abs(a.x - b.x) < a.hw + b.hw + 8 && b.y - b.hh < a.y + a.hh + gap && b.y + b.hh > a.y - a.hh) { const to = a.y + a.hh + gap + b.hh; b.p.dy += to - b.y; b.y = to; } });
        // If that pushed the last of them off the screen, all of them move up together.
        const mine = wordsAt.filter((b) => b.p.els.length), over = Math.max(0, ...mine.map((b) => b.y + b.hh + 8 - h)), floor = n > 1 && n === acts.length ? h * 0.22 : 8, room = Math.min(...mine.map((b) => b.y - b.hh - floor), over);
        if (over > 0 && room > 0) for (const b of mine) { b.p.dy -= room; b.y -= room; }
        // Words that land on a picture get a plain plate behind them, so they read.
        for (const b of wordsAt) { const hit = pics.some((q) => Math.max(0, Math.min(q.r, b.x + b.hw) - Math.max(q.l, b.x - b.hw)) * Math.max(0, Math.min(q.b, b.y + b.hh) - Math.max(q.t, b.y - b.hh)) > b.hw * b.hh * 1.2); if (hit && b.p.part.what !== "action") for (const e of b.p.els) e.dataset.ixPlate = ""; }
      });
      // A button the direction gave no place sits just under the screen's words, never on top of them.
      [hero, ...acts].forEach((s, n) => {
        if (small) return;
        const mine = next.filter((p) => p.scene === n - 1); if (!mine.length || mine.some((p) => p.part.what === "action")) return;
        const els = [...s.querySelectorAll<HTMLElement>(groups.action)].filter((e) => !e.parentElement?.closest(".page-card") && e.offsetWidth > 0); if (!els.length) return;
        const words = mine.filter((p) => p.part.what === "text" || p.part.what === "title"); if (!words.length) return;
        const low = words.map((p) => { const rs = p.els.map((e) => e.getBoundingClientRect()); const b = Math.max(...rs.map((r) => r.bottom)), t = Math.min(...rs.map((r) => r.top)), l = Math.min(...rs.map((r) => r.left)); return { bottom: (t + b) / 2 + p.dy + ((b - t) * p.s) / 2, left: l + p.dx, p }; }).sort((a, b) => b.bottom - a.bottom)[0];
        const rects = els.map((e) => e.getBoundingClientRect()), l = Math.min(...rects.map((r) => r.left)), t = Math.min(...rects.map((r) => r.top));
        els.forEach((e) => { e.dataset.ixFreePart = ""; });
        next.push({ els, scene: n - 1, i: mine.length, part: { ...low.p.part, what: "action", from: { zoom: 0.8, x: 0, y: 8, tilt: 0 } }, dx: low.left - l, dy: low.bottom + 22 - t, s: 1, turn: 0 });
      });
      root.removeAttribute("data-ix-measuring");
      placed = next; setFrame0(open);
    };
    void (async () => {
      const imgs = [...root.querySelectorAll<HTMLImageElement>(".page-image img")];
      await Promise.all(imgs.map(ready));
      if (cancelled) return;
      const had = new Set<string>();
      const list = imgs.filter((im) => im.naturalWidth > 0 && !had.has(im.currentSrc || im.src) && had.add(im.currentSrc || im.src)).map((im) => ({ src: im.currentSrc || im.src, colour: colourOf(im) }));
      if (!list.length) return;
      setShots(list);
      root.dataset.interact = "on";
      if (free) { root.setAttribute("data-ix-free", ""); born = performance.now(); }
      else { root.dataset.ixOpen = stage.open; root.dataset.ixCut = stage.cut; root.dataset.ixBuild = stage.build; root.toggleAttribute("data-ix-rows", stage.build === "rise" || stage.build === "slide"); }
      // Light marks on a dark page, dark marks on a light one.
      const rgb = getComputedStyle(root).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255];
      root.toggleAttribute("data-ix-dark", 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 110);
      if (free) hero.dataset.ixFirst = ""; else hero.dataset.ixStage = "";
      if (!free) sections.forEach((s) => { if (s.classList.contains("role-gallery")) s.dataset.ixRail = ""; });
      acts.forEach((s, n) => {
        s.dataset.ixScene = String(n + 1); s.style.zIndex = String(n + 1); s.toggleAttribute("data-ix-cam", !!cams?.[n]);
        // Its parts, in reading order, each a step later than the one before.
        const own = free ? [] : [...s.querySelectorAll<HTMLElement>(":is(.page-heading, .page-paragraph, .page-card, .page-image, .page-button, .page-form)")].filter((p) => !p.parentElement?.closest(".page-card"));
        own.forEach((p, i) => { p.dataset.ixPart = i % 2 ? "b" : "a"; p.style.setProperty("--ix-i", String(Math.min(i, 7))); parts.push(p); });
      });
      measure();
    })();
    const ro = new ResizeObserver(measure); ro.observe(root); if (scroller) ro.observe(scroller);
    // The opening leans toward the pointer; the cursor follows and names what can be done.
    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      root.style.setProperty("--ix-x", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      root.style.setProperty("--ix-y", ((e.clientY - viewTop()) / viewH() - 0.5).toFixed(3));
      root.style.setProperty("--ix-cx", e.clientX - r.left + "px"); root.style.setProperty("--ix-cy", e.clientY - r.top + "px");
      const t = (e.target as Element | null)?.closest?.("[data-ix-say], a, button, [data-ix-rail] .page-image");
      const say = t?.getAttribute("data-ix-say") ?? (t?.matches("[data-ix-rail] .page-image") ? "拖曳" : t ? "點一下" : "");
      el.querySelector<HTMLElement>(".ix-cursor")?.setAttribute("data-say", say);
    };
    // Pictures on the rail move with a drag.
    let drag: { rail: HTMLElement; x: number; left: number } | null = null;
    const down = (e: PointerEvent) => { const rail = (e.target as Element | null)?.closest?.<HTMLElement>("[data-ix-rail] .page-grid, [data-ix-rail] .page-gallery"); if (rail && e.pointerType === "mouse") { drag = { rail, x: e.clientX, left: rail.scrollLeft }; rail.dataset.ixDragging = ""; } };
    const move = (e: PointerEvent) => { if (drag) { drag.rail.scrollLeft = drag.left - (e.clientX - drag.x); e.preventDefault(); } };
    const up = () => { if (drag) { delete drag.rail.dataset.ixDragging; drag = null; } };
    root.addEventListener("pointermove", onMove); root.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    (scroller ?? window).addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelled = true; cancelAnimationFrame(frame); ro.disconnect();
      root.removeEventListener("pointermove", onMove); root.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      (scroller ?? window).removeEventListener("scroll", onScroll);
      for (const k of ["interact", "ixOpen", "ixCut", "ixBuild"]) delete root.dataset[k];
      root.removeAttribute("data-ix-narrow"); root.removeAttribute("data-ix-rows"); root.removeAttribute("data-ix-dark"); root.removeAttribute("data-ix-free"); root.removeAttribute("data-ix-measuring"); delete hero.dataset.ixStage; delete hero.dataset.ixFirst;
      for (const p of placed) for (const e of p.els) { e.style.transform = ""; e.style.transformOrigin = ""; e.style.opacity = ""; e.style.width = ""; e.style.maxWidth = ""; e.style.height = ""; e.style.whiteSpace = ""; e.style.textAlign = ""; e.style.aspectRatio = ""; e.style.borderRadius = ""; delete e.dataset.ixFreePart; delete e.dataset.ixPlate; delete e.dataset.ixRow; } hero.style.removeProperty("--ix-out");
      sections.forEach((s) => delete s.dataset.ixRail);
      acts.forEach((s) => { delete s.dataset.ixScene; s.removeAttribute("data-ix-pin"); s.removeAttribute("data-ix-cam"); s.style.removeProperty("--ix-cam"); s.style.removeProperty("z-index"); s.style.removeProperty("--ix-in"); s.style.removeProperty("--ix-out"); });
      parts.forEach((p) => { delete p.dataset.ixPart; p.style.removeProperty("--ix-i"); });
      for (const v of ["--ix-vh", "--ix-full", "--ix-x", "--ix-y", "--ix-cx", "--ix-cy", "--ix-scroll", "--d-accent"]) root.style.removeProperty(v);
    };
  }, [stage.open, stage.cut, stage.build, cams, carry, screens, free]);

  // The choice colours the whole site with its picture's own colour.
  const shot = shots.length ? shots[pick % shots.length] : undefined;
  useEffect(() => {
    const root = layer.current?.closest<HTMLElement>(".rendered-page");
    if (root && shot?.colour && shots.length) root.style.setProperty("--d-accent", shot.colour);
  }, [shot, shots.length]);

  const choose = (i: number, e: { clientX: number; clientY: number }) => {
    const r = layer.current?.querySelector(".ix-stage")?.getBoundingClientRect();
    if (r) setFrom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
    setPick(i);
  };
  const on = shots.length > 0 && box;
  const chosen = options[pick];
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    <div ref={layer} className="ix-layer">
      {on && (
        <>
          <div className={"ix-stage" + (free && frame0.pic ? " is-free" : "")} style={free && frame0.pic ? frame0.pic : { top: box.top, height: box.height }} aria-hidden="true">
            {options.map((_, i) => (
              <img key={i} src={shots[i % shots.length].src} alt="" className={"ix-shot" + (i === pick ? " is-on" : "")} style={i === pick ? { clipPath: `circle(150% at ${from.x}% ${from.y}%)`, ["--ix-from" as string]: `${from.x}% ${from.y}%` } : { clipPath: `circle(0% at ${from.x}% ${from.y}%)` }} />
            ))}
            <div className="ix-shade" />
          </div>
          <div className={"ix-pick" + (free && frame0.pick ? " is-free" : "")} style={free && frame0.pick ? frame0.pick : { top: box.top + box.height }}>
            <p className="ix-line" key={pick}>{chosen.line}</p>
            <div className="ix-chips" role="group" aria-label={verb}>
              <span className="ix-verb">{verb}</span>
              {options.map((o, i) => (
                <button key={i} type="button" className={"ix-chip" + (i === pick ? " is-on" : "")} aria-pressed={i === pick} data-ix-say={verb} onClick={(e) => choose(i, e)}>
                  <i style={{ backgroundImage: `url(${shots[i % shots.length].src})` }} /><span>{o.label}</span>
                </button>
              ))}
            </div>
          </div>
          {/* Kept in view past the opening: the mark that keeps the place, and the choice, changeable anywhere. */}
          {scenes.count > 0 && (
            <div className="ix-hud" data-mark={free ? "none" : stage.mark} data-shown={at >= 0 ? "" : undefined}>
              {!free && stage.mark === "beads" && <div className="ix-beads" aria-hidden="true">{Array.from({ length: scenes.count }, (_, i) => <i key={i} className={i === at ? "is-on" : i < at ? "is-done" : ""} />)}</div>}
              {!free && stage.mark === "count" && <div className="ix-count" aria-hidden="true"><b key={at}>{two(Math.max(0, at) + 1)}</b><span>／{two(scenes.count)}</span></div>}
              {!free && stage.mark === "rule" && <div className="ix-rule" aria-hidden="true"><i /></div>}
              {!free && stage.mark === "ribbon" && <div className="ix-band" aria-hidden="true"><i /></div>}
              <button type="button" className="ix-badge" data-ix-say="換一個" aria-label={`${verb}：${chosen.label}，點一下換一個`} onClick={(e) => choose((pick + 1) % options.length, e)}>
                <i style={{ backgroundImage: `url(${shot?.src})` }} /><small>{verb}</small><b key={pick}>{chosen.label}</b>
              </button>
            </div>
          )}
          {/* One thing stays on screen the whole way down and changes from screen to screen. */}
          {carry && (
            <div className="ix-carry-layer" aria-hidden="true">
              <div className="ix-carry" data-what={carry.what} data-shape={carry.what === "shape" ? carry.shape ?? "circle" : undefined} style={{ left: `${carry.stops[0].x}%`, top: `${carry.stops[0].y}%`, width: `${carry.stops[0].size}cqi` }}>
                {carry.what === "picture" && <i style={{ backgroundImage: `url(${shot?.src})` }} />}
                {carry.what === "word" && <b style={{ ["--ix-n" as string]: Math.max(1, (carry.word || chosen.label).length) }}>{carry.word || chosen.label}</b>}
                {carry.what === "shape" && <i />}
              </div>
            </div>
          )}
          {/* The last screen answers the choice made at the start. */}
          {scenes.last !== null && scenes.count > 1 && (
            <p className="ix-close" style={{ top: scenes.last }} key={pick} aria-live="polite"><small>{verb}</small>{chosen.close || `${chosen.label}，${chosen.line}`}</p>
          )}
          <div className="ix-cursor" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
