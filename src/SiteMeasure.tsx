import { useEffect, useState, type RefObject } from "react";

// Alt measuring on the site, as on the draft: with an element selected, hold Alt and point at another
// element to see the room between them (rendered pixels at the current width). Read-only.
type Line = { x1: number; y1: number; x2: number; y2: number; label: string };
export function SiteMeasure({ stage, selectedId }: { stage: RefObject<HTMLElement | null>; selectedId: string | null }) {
  const [lines, setLines] = useState<Line[]>([]);
  useEffect(() => {
    const host = stage.current;
    if (!host || !selectedId) { setLines([]); return; }
    let alt = false, last: PointerEvent | null = null;
    const draw = () => {
      if (!alt || !last) { setLines([]); return; }
      const a = host.querySelector<HTMLElement>(`[data-page-id="${selectedId}"]`);
      const b = (last.target as Element | null)?.closest<HTMLElement>("[data-page-id]");
      if (!a || !b || a === b || !host.contains(b)) { setLines([]); return; }
      const h = host.getBoundingClientRect(), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      // The page is zoomed inside the stage; labels are in the page's own pixels.
      const frame = a.closest<HTMLElement>(".rendered-page") ?? host;
      const scale = frame.offsetWidth ? frame.getBoundingClientRect().width / frame.offsetWidth : 1;
      const px = (v: number) => `${Math.round(v / scale)}`;
      const out: Line[] = [];
      const midY = (Math.max(ra.top, rb.top) + Math.min(ra.bottom, rb.bottom)) / 2 - h.top;
      const midX = (Math.max(ra.left, rb.left) + Math.min(ra.right, rb.right)) / 2 - h.left;
      const y = Number.isFinite(midY) && ra.bottom > rb.top && rb.bottom > ra.top ? midY : (ra.top + ra.height / 2) - h.top;
      const x = ra.right > rb.left && rb.right > ra.left ? midX : (ra.left + ra.width / 2) - h.left;
      if (rb.left >= ra.right) out.push({ x1: ra.right - h.left, y1: y, x2: rb.left - h.left, y2: y, label: px(rb.left - ra.right) });
      else if (ra.left >= rb.right) out.push({ x1: rb.right - h.left, y1: y, x2: ra.left - h.left, y2: y, label: px(ra.left - rb.right) });
      if (rb.top >= ra.bottom) out.push({ x1: x, y1: ra.bottom - h.top, x2: x, y2: rb.top - h.top, label: px(rb.top - ra.bottom) });
      else if (ra.top >= rb.bottom) out.push({ x1: x, y1: rb.bottom - h.top, x2: x, y2: ra.top - h.top, label: px(ra.top - rb.bottom) });
      setLines(out);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Alt") { e.preventDefault(); alt = e.type === "keydown"; draw(); } };
    const move = (e: PointerEvent) => { last = e; alt = e.altKey; draw(); };
    window.addEventListener("keydown", key); window.addEventListener("keyup", key);
    host.addEventListener("pointermove", move);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("keyup", key); host.removeEventListener("pointermove", move); };
  }, [stage, selectedId]);
  if (!lines.length) return null;
  return (
    <svg className="site-measure" aria-hidden="true">
      {lines.map((l, i) => (
        <g key={i}>
          <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
          <text x={(l.x1 + l.x2) / 2} y={(l.y1 + l.y2) / 2} dy={l.y1 === l.y2 ? -6 : 4} dx={l.y1 === l.y2 ? 0 : 8} textAnchor={l.y1 === l.y2 ? "middle" : "start"}>{l.label}</text>
        </g>
      ))}
    </svg>
  );
}
