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
import { carryAt, shotPose, stagingFor, type IxDirected, type IxStaging } from "./ixStaging";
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

export function Interact({ verb, options, shots: cams, carry, ...given }: { verb: string; options: Option[] } & IxStaging & IxDirected) {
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
      const ins = tops.map((t) => Math.min(1, Math.max(0, 1 - (rootY + t) / vh)));
      acts.forEach((s, i) => { s.style.setProperty("--ix-in", ins[i].toFixed(3)); s.style.setProperty("--ix-out", (ins[i + 1] ?? 0).toFixed(3)); });
      hero.style.setProperty("--ix-out", (ins[0] ?? 0).toFixed(3));
      // The direction's own camera on each screen, and the thing it carries from screen to screen.
      acts.forEach((s, i) => { const shot = cams?.[i]; if (!shot) return; const c = shotPose(shot, ins[i], ins[i + 1] ?? 0);
        // A phone has no room at the sides: the camera pans and tilts less there, and never pushes text off the screen.
        if (small) { c.x *= 0.25; c.tilt *= 0.4; c.zoom = Math.min(1.12, Math.max(0.86, c.zoom)); }
        s.style.setProperty("--ix-cam", `translate(${c.x.toFixed(2)}%, ${c.y.toFixed(2)}%) scale(${c.zoom.toFixed(3)}) rotate(${c.tilt.toFixed(2)}deg)`); });
      const thing = carry && el.querySelector<HTMLElement>(".ix-carry");
      if (carry && thing) { const c = carryAt(carry, ins.reduce((a, v) => a + v, 0));
        // It never rests half off the screen.
        const hx = c.size / 2, hy = (c.size * root.clientWidth) / Math.max(1, vh) / 2; c.x = Math.min(100 - hx, Math.max(hx, c.x)); c.y = Math.min(100 - hy, Math.max(hy, c.y));
        thing.style.cssText = `left:${c.x.toFixed(2)}%;top:${c.y.toFixed(2)}%;width:${c.size.toFixed(2)}cqi;rotate:${c.turn.toFixed(1)}deg;--ix-round:${c.round.toFixed(1)}%`; }
      const now = ins.reduce((a, v, i) => (v > 0.5 ? i : a), -1);
      if (now !== seen) { seen = now; setAt(now); }
    }); };
    const measure = () => {
      const rr = root.getBoundingClientRect(), vh = viewH();
      root.toggleAttribute("data-ix-narrow", rr.width < 720);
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
      acts.forEach((s, i) => s.toggleAttribute("data-ix-pin", i < acts.length - 1 && s.offsetHeight <= vh + 2));
      setScenes({ count: acts.length, last: acts.length ? tops[tops.length - 1] : null });
      onScroll();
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
      root.dataset.ixOpen = stage.open; root.dataset.ixCut = stage.cut; root.dataset.ixBuild = stage.build;
      root.toggleAttribute("data-ix-rows", stage.build === "rise" || stage.build === "slide");
      // Light marks on a dark page, dark marks on a light one.
      const rgb = getComputedStyle(root).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255];
      root.toggleAttribute("data-ix-dark", 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 110);
      hero.dataset.ixStage = "";
      sections.forEach((s) => { if (s.classList.contains("role-gallery")) s.dataset.ixRail = ""; });
      acts.forEach((s, n) => {
        s.dataset.ixScene = String(n + 1); s.style.zIndex = String(n + 1); s.toggleAttribute("data-ix-cam", !!cams?.[n]);
        // Its parts, in reading order, each a step later than the one before.
        const own = [...s.querySelectorAll<HTMLElement>(":is(.page-heading, .page-paragraph, .page-card, .page-image, .page-button, .page-form)")].filter((p) => !p.parentElement?.closest(".page-card"));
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
      root.removeAttribute("data-ix-narrow"); root.removeAttribute("data-ix-rows"); root.removeAttribute("data-ix-dark"); delete hero.dataset.ixStage; hero.style.removeProperty("--ix-out");
      sections.forEach((s) => delete s.dataset.ixRail);
      acts.forEach((s) => { delete s.dataset.ixScene; s.removeAttribute("data-ix-pin"); s.removeAttribute("data-ix-cam"); s.style.removeProperty("--ix-cam"); s.style.removeProperty("z-index"); s.style.removeProperty("--ix-in"); s.style.removeProperty("--ix-out"); });
      parts.forEach((p) => { delete p.dataset.ixPart; p.style.removeProperty("--ix-i"); });
      for (const v of ["--ix-vh", "--ix-full", "--ix-x", "--ix-y", "--ix-cx", "--ix-cy", "--ix-scroll", "--d-accent"]) root.style.removeProperty(v);
    };
  }, [stage.open, stage.cut, stage.build, cams, carry]);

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
          <div className="ix-stage" style={{ top: box.top, height: box.height }} aria-hidden="true">
            {options.map((_, i) => (
              <img key={i} src={shots[i % shots.length].src} alt="" className={"ix-shot" + (i === pick ? " is-on" : "")} style={i === pick ? { clipPath: `circle(150% at ${from.x}% ${from.y}%)`, ["--ix-from" as string]: `${from.x}% ${from.y}%` } : { clipPath: `circle(0% at ${from.x}% ${from.y}%)` }} />
            ))}
            <div className="ix-shade" />
          </div>
          <div className="ix-pick" style={{ top: box.top + box.height }}>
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
            <div className="ix-hud" data-mark={stage.mark} data-shown={at >= 0 ? "" : undefined}>
              {stage.mark === "beads" && <div className="ix-beads" aria-hidden="true">{Array.from({ length: scenes.count }, (_, i) => <i key={i} className={i === at ? "is-on" : i < at ? "is-done" : ""} />)}</div>}
              {stage.mark === "count" && <div className="ix-count" aria-hidden="true"><b key={at}>{two(Math.max(0, at) + 1)}</b><span>／{two(scenes.count)}</span></div>}
              {stage.mark === "rule" && <div className="ix-rule" aria-hidden="true"><i /></div>}
              {stage.mark === "ribbon" && <div className="ix-band" aria-hidden="true"><i /></div>}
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
