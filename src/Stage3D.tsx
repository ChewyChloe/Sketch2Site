import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StageSceneId } from "./stageScenes";

// A section with a 3D signature scene (stageScene.ts). The section's own content stays in the
// page: text, links and alt texts are untouched; pictures stay as the fallback and for screen
// readers. The scene loads only near the screen, when WebGL is there and motion is allowed.
const waitFor = (img: HTMLImageElement) => (img.complete ? Promise.resolve() : new Promise((r) => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", r, { once: true }); }));
/** The smallest element holding every picture (where gallery cards are drawn). */
function holderOf(imgs: HTMLImageElement[], root: HTMLElement): HTMLElement {
  let h: HTMLElement | null = imgs[0]?.parentElement ?? root;
  while (h && h !== root && !imgs.every((i) => h!.contains(i))) h = h.parentElement;
  return h ?? root;
}
export function Stage3D({ scene, strength, children }: { scene: StageSceneId; strength: number; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const el = host.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const probe = document.createElement("canvas");
    if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return;
    let cancelled = false, dispose = () => {};
    const start = async () => {
      try {
        const s = await import("./stageScene");
        if (cancelled) return;
        const imgs = [...el.querySelectorAll("img")].filter((i) => !i.closest(".stage-skip"));
        if (scene === "light-dust") {
          const css = getComputedStyle(el);
          const colours = ["--d-accent", "--d-accent2", "--accent", "--d-paper"].map((v) => css.getPropertyValue(v).trim()).filter((c) => /^#|^rgb/.test(c));
          const paper = css.getPropertyValue("--d-paper").trim() || getComputedStyle(el.closest(".page-section") ?? el).backgroundColor;
          const rgb = paper.startsWith("#") ? [1, 3, 5].map((i) => parseInt(paper.slice(i, i + 2), 16)) : (paper.match(/\d+/g) ?? ["255", "255", "255"]).slice(0, 3).map(Number);
          const dark = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 110;
          dispose = s.createLightDust(el, colours.length ? colours : ["#f2d49b", "#ffffff"], strength, dark);
        } else if (scene === "floating-gallery") {
          if (imgs.length < 2) return;
          await Promise.all(imgs.map(waitFor));
          const shown = imgs.filter((i) => i.naturalWidth);
          if (cancelled || shown.length < 2) return;
          const box = holderOf(shown, el);
          box.classList.add("stage-holder");
          dispose = s.createFloatingGallery(box, shown, strength);
          const off = dispose; dispose = () => { off(); box.classList.remove("stage-holder"); };
        } else {
          const img = imgs[0];
          if (!img) return;
          await waitFor(img);
          if (cancelled || !img.naturalWidth || !img.parentElement) return;
          const box = img.parentElement;
          box.classList.add("stage-holder");
          dispose = s.createPhotoWave(box, img, strength);
          const off = dispose; dispose = () => { off(); box.classList.remove("stage-holder"); };
        }
        if (!cancelled) setLive(true);
      } catch {
        setLive(false);
      }
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); void start(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); dispose(); };
  }, [scene, strength]);
  return <div ref={host} className={"page-stage stage-" + scene + (live ? " is-live" : "")}>{children}</div>;
}
