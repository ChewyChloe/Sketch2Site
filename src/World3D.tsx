import { useEffect, useRef } from "react";
import { cornerWords, worldCorner, type WorldFill, type WorldLight, type WorldProp, type WorldShelves, type WorldWall } from "./worlds";
import type { World, WorldStation } from "./worldScene";

// A whole-page 3D world behind the site (worldScene.ts). The page's own sections stay real HTML:
// they float over the world as panels, one screen each, and the camera moves to each section's
// corner as it scrolls into view. Without WebGL, or when the visitor prefers less motion, nothing
// here runs and the page is the plain page.
/** For the direction to look at its own room (stageLook.tsx): pictures of every corner of the world drawn in this holder. */
export const worldShots = new WeakMap<Element, World["shots"]>();
const loaded = (img: HTMLImageElement) => { img.loading = "eager"; return img.complete ? Promise.resolve() : new Promise<void>((r) => { const done = () => r(); img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true }); setTimeout(done, 5000); }); };
export function World3D({ light, shelves, wall, stock, props }: { light: WorldLight; shelves: WorldShelves; wall: WorldWall; stock?: WorldFill; props?: WorldProp[] }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = holder.current, root = el?.closest<HTMLElement>(".rendered-page");
    if (!el || !root) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const probe = document.createElement("canvas");
    if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return;
    let cancelled = false, world: World | undefined;
    let scroller: HTMLElement | null = root.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    const measure = () => { const h = scroller ? scroller.clientHeight : window.innerHeight; root.style.setProperty("--world-vh", h + "px"); root.toggleAttribute("data-world-tall", root.clientWidth < h * 0.95); };
    const ro = new ResizeObserver(measure); ro.observe(scroller ?? document.documentElement); ro.observe(root); measure();
    const sections = [...root.querySelectorAll<HTMLElement>(".page-section")].filter((s) => !s.parentElement?.closest(".page-section"));
    const onSend = (e: Event) => { if ((e.target as Element | null)?.closest?.('form, button[type="submit"]') && (e.type === "submit" || (e.target as Element).closest('button[type="submit"]'))) world?.stamp(); };
    void (async () => {
      try {
        const imgs = sections.map((s) => [...s.querySelectorAll("img")]);
        await Promise.all([document.fonts?.ready, ...imgs.flat().map(loaded)]);
        const { createWorld } = await import("./worldScene");
        if (cancelled) return;
        const css = getComputedStyle(root);
        const colour = (name: string, fallback: string) => { const v = css.getPropertyValue(name).trim(); return /^#|^rgb/.test(v) ? v : fallback; };
        const stations: WorldStation[] = sections.map((s, i) => {
          const role = [...s.classList].find((c) => c.startsWith("role-"))?.slice(5) ?? "";
          const cards = [...s.querySelectorAll<HTMLElement>(".page-card")].filter((c) => !c.parentElement?.closest(".page-card"));
          const items = cards.map((c) => { const lines = (c.innerText || c.textContent || "").split("\n").map((l) => l.trim()).filter(Boolean); return { title: lines[0] ?? "", text: lines.slice(1).join(" ") }; });
          const pictures = imgs[i].filter((im) => im.naturalWidth > 0);
          const corner = worldCorner(i, role, items.length, pictures.length);
          s.dataset.worldCorner = corner; s.dataset.worldWords = cornerWords[corner];
          // On a phone the first screen is shorter by whatever sits above it (the menu bar), so its words stay in view.
          if (s === sections[0]) s.style.setProperty("--world-above", Math.max(0, s.offsetTop) + "px");
          return { role, title: (s.querySelector("h1,h2,h3")?.textContent ?? "").trim(), items, images: pictures };
        });
        const where = () => {
          const view = el.getBoundingClientRect(), mid = view.top + view.height / 2;
          const centres = sections.map((s) => { const r = s.getBoundingClientRect(); return r.top + r.height / 2; });
          if (mid <= centres[0]) return 0;
          for (let i = 0; i < centres.length - 1; i++) if (mid < centres[i + 1]) return i + (mid - centres[i]) / Math.max(1, centres[i + 1] - centres[i]);
          return centres.length - 1;
        };
        world = createWorld(el, {
          colours: { paper: colour("--d-paper", "#f6efe2"), ink: colour("--d-ink", "#2a211a"), accent: colour("--d-accent", "#a3352b"), accent2: colour("--d-accent2", "#c98a3c"), surface: colour("--d-surface", "#fffaf0") },
          light, shelves, wall, stock, props, font: getComputedStyle(root.querySelector("h1,h2") ?? root).fontFamily || "sans-serif", stations, where,
        });
        const made = world; worldShots.set(el, (w, h) => made.shots(w, h));
        root.dataset.world = "on";
        root.addEventListener("submit", onSend, true); root.addEventListener("click", onSend, true);
      } catch { /* the plain page stays */ }
    })();
    return () => {
      cancelled = true; ro.disconnect(); worldShots.delete(el); world?.dispose();
      root.removeEventListener("submit", onSend, true); root.removeEventListener("click", onSend, true);
      delete root.dataset.world; root.removeAttribute("data-world-tall"); root.style.removeProperty("--world-vh");
      sections.forEach((s) => { delete s.dataset.worldCorner; delete s.dataset.worldWords; s.style.removeProperty("--world-above"); });
    };
  }, [light, shelves, wall, stock, props]);
  return <div ref={holder} className="world-holder" aria-hidden="true" />;
}
