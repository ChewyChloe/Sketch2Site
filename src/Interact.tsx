import { useEffect, useRef, useState } from "react";

// The flat, interactive kind of site (2026-12-01). One idea the visitor acts out, written by the
// direction for this site: a verb ("換一本") and a few choices. Choosing one changes the whole
// opening: its picture, the line under the headline and the site's accent colour, which is taken
// from that picture. Around it: a full-screen opening that leans toward the pointer, a ribbon
// that draws itself down the page as it scrolls, pictures on a rail to drag, and a cursor that
// names what can be done. The page's own content stays where it is; this only adds layers and
// marks, and does nothing when the visitor prefers less motion.
type Option = { label: string; line: string };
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

export function Interact({ verb, options }: { verb: string; options: Option[] }) {
  const layer = useRef<HTMLDivElement>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const [pick, setPick] = useState(0);
  const [from, setFrom] = useState({ x: 70, y: 60 });
  const [path, setPath] = useState<{ d: string; h: number; w: number } | null>(null);

  useEffect(() => {
    const el = layer.current, root = el?.closest<HTMLElement>(".rendered-page");
    if (!el || !root) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false, frame = 0;
    const sections = [...root.querySelectorAll<HTMLElement>(".page-section")].filter((s) => !s.parentElement?.closest(".page-section"));
    const hero = sections.find((s) => s.classList.contains("role-hero")) ?? sections[0];
    if (!hero) return;
    let scroller: HTMLElement | null = root.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    const viewH = () => (scroller ? scroller.clientHeight : window.innerHeight);
    const measure = () => {
      const rr = root.getBoundingClientRect();
      root.toggleAttribute("data-ix-narrow", rr.width < 720);
      // One screen, less whatever sits above the opening (the navigation bar).
      root.style.setProperty("--ix-vh", Math.max(360, viewH() - Math.max(0, hero.getBoundingClientRect().top - rr.top)) + "px");
      const hr = hero.getBoundingClientRect();
      setBox({ top: hr.top - rr.top, height: hr.height });
      // The ribbon swings from side to side through the middle of every section after the opening.
      const w = rr.width, pts = sections.slice(1).map((s, i) => { const r = s.getBoundingClientRect(); return [w * (i % 2 ? 0.14 : 0.86), r.top - rr.top + r.height * 0.5]; });
      if (pts.length) {
        let d = `M ${w * 0.5} ${hr.bottom - rr.top - 40}`, px = w * 0.5, py = hr.bottom - rr.top - 40;
        for (const [x, y] of pts) { const my = (py + y) / 2; d += ` C ${px} ${my}, ${x} ${my}, ${x} ${y}`; px = x; py = y; }
        setPath({ d, h: rr.height, w });
      }
    };
    void (async () => {
      const imgs = [...root.querySelectorAll<HTMLImageElement>(".page-image img")];
      await Promise.all(imgs.map(ready));
      if (cancelled) return;
      const seen = new Set<string>();
      const list = imgs.filter((im) => im.naturalWidth > 0 && !seen.has(im.currentSrc || im.src) && seen.add(im.currentSrc || im.src)).map((im) => ({ src: im.currentSrc || im.src, colour: colourOf(im) }));
      if (!list.length) return;
      setShots(list);
      root.dataset.interact = "on";
      hero.dataset.ixStage = "";
      sections.forEach((s) => { if (s.classList.contains("role-gallery")) s.dataset.ixRail = ""; });
      measure();
    })();
    const ro = new ResizeObserver(measure); ro.observe(root); if (scroller) ro.observe(scroller);
    // The opening leans toward the pointer; the ribbon draws with the scroll; the cursor follows.
    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      root.style.setProperty("--ix-x", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      root.style.setProperty("--ix-y", ((e.clientY - (scroller?.getBoundingClientRect().top ?? 0)) / viewH() - 0.5).toFixed(3));
      root.style.setProperty("--ix-cx", e.clientX - r.left + "px"); root.style.setProperty("--ix-cy", e.clientY - r.top + "px");
      const t = (e.target as Element | null)?.closest?.("[data-ix-say], a, button, [data-ix-rail] .page-image");
      const say = t?.getAttribute("data-ix-say") ?? (t?.matches("[data-ix-rail] .page-image") ? "拖曳" : t ? "點一下" : "");
      el.querySelector<HTMLElement>(".ix-cursor")?.setAttribute("data-say", say);
    };
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      const total = (scroller ? scroller.scrollHeight - scroller.clientHeight : document.documentElement.scrollHeight - window.innerHeight) || 1;
      const at = scroller ? scroller.scrollTop : window.scrollY;
      root.style.setProperty("--ix-scroll", Math.min(1, Math.max(0, at / total)).toFixed(4));
    }); };
    // Pictures on the rail move with a drag.
    let drag: { rail: HTMLElement; x: number; left: number } | null = null;
    const down = (e: PointerEvent) => { const rail = (e.target as Element | null)?.closest?.<HTMLElement>("[data-ix-rail] .page-grid, [data-ix-rail] .page-gallery"); if (rail && e.pointerType === "mouse") { drag = { rail, x: e.clientX, left: rail.scrollLeft }; rail.dataset.ixDragging = ""; } };
    const move = (e: PointerEvent) => { if (drag) { drag.rail.scrollLeft = drag.left - (e.clientX - drag.x); e.preventDefault(); } };
    const up = () => { if (drag) { delete drag.rail.dataset.ixDragging; drag = null; } };
    root.addEventListener("pointermove", onMove); root.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    (scroller ?? window).addEventListener("scroll", onScroll, { passive: true }); onScroll();
    return () => {
      cancelled = true; cancelAnimationFrame(frame); ro.disconnect();
      root.removeEventListener("pointermove", onMove); root.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      (scroller ?? window).removeEventListener("scroll", onScroll);
      delete root.dataset.interact; root.removeAttribute("data-ix-narrow"); delete hero.dataset.ixStage; sections.forEach((s) => delete s.dataset.ixRail);
      for (const v of ["--ix-vh", "--ix-x", "--ix-y", "--ix-cx", "--ix-cy", "--ix-scroll", "--d-accent"]) root.style.removeProperty(v);
    };
  }, []);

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
            <p className="ix-line" key={pick}>{options[pick].line}</p>
            <div className="ix-chips" role="group" aria-label={verb}>
              <span className="ix-verb">{verb}</span>
              {options.map((o, i) => (
                <button key={i} type="button" className={"ix-chip" + (i === pick ? " is-on" : "")} aria-pressed={i === pick} data-ix-say={verb} onClick={(e) => choose(i, e)}>
                  <i style={{ backgroundImage: `url(${shots[i % shots.length].src})` }} />{o.label}
                </button>
              ))}
            </div>
          </div>
          {path && (
            <svg className="ix-ribbon" width={path.w} height={path.h} viewBox={`0 0 ${path.w} ${path.h}`} aria-hidden="true">
              <path d={path.d} pathLength={1} />
            </svg>
          )}
          <div className="ix-cursor" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
