import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { regionFrom, regionKind, type Region } from "./regionPlan";
import type { RegionPreview } from "./regionRequest";
import type { CanvasSpec } from "./spec";

// 圈選生成 on the draft canvas. With the tool on, a stroke (a loose circle, a line or a dragged
// rectangle) marks an area; a small rounded field asks what should go there. The arrow asks the AI
// now; 先存起來 keeps the area for one request together later. The result is shown in place as a
// preview and joins the draft only on 套用. Coordinates are canvas pixels (zoom and scroll free).

const kindText = { empty: "空白範圍", existing: "已有元件", mixed: "部分已有內容" } as const;

export function DrawToGenerate({ spec, scale, pageId, active, busy, error, preview, showOriginal, saved, onRun, onSave, onDelete, onApply, onCancel, onToggleOriginal, onGrow, onDismiss }: {
  spec: CanvasSpec; scale: number; pageId: string | null; active: boolean; busy: boolean; error: string;
  preview: (RegionPreview & { thenGenerate?: boolean }) | null; showOriginal: boolean;
  saved: Region[];
  onRun: (regions: Region[]) => void;
  onSave: (region: Region) => void;
  onDelete: (id: string) => void;
  onApply: () => void;
  onCancel: () => void;
  onToggleOriginal: () => void;
  onGrow: (region: Region, w: number, h: number) => void;
  onDismiss: () => void;
}) {
  const [stroke, setStroke] = useState<[number, number][] | null>(null);
  const [pending, setPending] = useState<Region | null>(null);
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (pending) field.current?.focus(); }, [pending]);
  useEffect(() => { if (!active) { setPending(null); setStroke(null); } }, [active]);
  useEffect(() => { if (preview) { setPending(null); setText(""); } }, [preview]);
  const at = (e: ReactPointerEvent<HTMLElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
  };
  const counter = { "--s": scale } as CSSProperties;
  const place = (r: Pick<Region, "x" | "y" | "width" | "height">) => {
    // Below the area when there is room on the canvas, else above it.
    const below = r.y + r.height + 12;
    return below + 140 / scale < spec.metadata.height ? { left: r.x, top: below } : { left: r.x, top: Math.max(0, r.y - 12 - 120 / scale) };
  };
  const send = (save: boolean) => {
    const value = text.trim().slice(0, 200);
    if (!pending || !value) return;
    const region = { ...pending, instruction: value };
    if (save) { onSave(region); setPending(null); setText(""); } else onRun([region]);
  };
  const shown = saved.filter((r) => !spec.metadata.pages || r.pageId === pageId);
  return (
    <>
      {shown.map((r, i) => (
        <div key={r.id} className="region-mark saved" style={{ left: r.x, top: r.y, width: r.width, height: r.height }} aria-label={`已存的圈選 ${i + 1}：${r.instruction}`} role="note">
          <span className="region-badge" style={counter}>{i + 1}<em>{r.instruction}</em>
            {active && !preview && <button type="button" aria-label={`刪除圈選 ${i + 1}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => onDelete(r.id)}>×</button>}
          </span>
        </div>
      ))}
      {active && !preview && (
        <div
          className="region-layer"
          aria-label="圈選範圍"
          onPointerDown={(e) => {
            if (e.button !== 0 || busy) return;
            e.preventDefault();
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* some touch events cannot be captured */ }
            setPending(null);
            setStroke([at(e)]);
          }}
          onPointerMove={(e) => { if (stroke) setStroke([...stroke, at(e)]); }}
          onPointerUp={() => {
            if (!stroke) return;
            const r = regionFrom(spec, stroke, pageId);
            setStroke(null);
            if (r) { setPending(r); setText(""); }
          }}
          onPointerCancel={() => setStroke(null)}
        >
          {stroke && (
            <svg className="region-stroke" width="1440" height={spec.metadata.height} aria-hidden="true">
              <polyline points={stroke.map((p) => p.join(",")).join(" ")} />
            </svg>
          )}
        </div>
      )}
      {(pending || (busy && !preview)) && pending && (
        <>
          <div className="region-mark drawing" style={{ left: pending.x, top: pending.y, width: pending.width, height: pending.height }} aria-hidden="true" />
          <div className="note-bubble region-ask" style={{ ...place(pending), ...counter }} onPointerDown={(e) => e.stopPropagation()}>
            <form className="note-pill" onSubmit={(e) => { e.preventDefault(); send(false); }}>
              <input
                ref={field}
                value={text}
                maxLength={200}
                disabled={busy}
                aria-label="這裡想放什麼？"
                placeholder={busy ? "正在生成…" : "這裡想放什麼？"}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setPending(null); } }}
              />
              <button type="button" className="note-stage" disabled={busy || !text.trim() || saved.length >= 6} title="先記下來，之後和其他圈選一起生成" onClick={() => send(true)}>先存起來</button>
              <button type="submit" className="note-send" aria-label="立即生成" title="立即生成" disabled={busy || !text.trim()}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
              </button>
            </form>
            <p className="region-hint">{kindText[regionKind(spec, pending)]}{error && <b role="alert"> {error}</b>}</p>
          </div>
        </>
      )}
      {!pending && error && !preview && active && <p className="region-error" role="alert" style={counter}>{error}</p>}
      {preview && (() => {
        const r0 = preview.regions[0];
        const grows = preview.results.map((res, i) => (res?.grow && !res.added.length && !res.changed.length ? { region: preview.regions[i], ...res.grow } : null)).filter(Boolean) as (Region & { w: number; h: number; why: string; region: Region })[];
        const notes = preview.results.flatMap((res) => res?.refused ?? []);
        const nothing = !preview.added.length && !preview.changed.length;
        return (
          <>
            {preview.regions.map((r) => <div key={r.id} className="region-mark previewing" style={{ left: r.x, top: r.y, width: r.width, height: r.height }} aria-hidden="true" />)}
            <div className="note-bubble region-preview" role="dialog" aria-label="圈選生成預覽" style={{ ...place(preview.regions.reduce((a, r) => (r.y + r.height > a.y + a.height ? r : a), r0)), ...counter }} onPointerDown={(e) => e.stopPropagation()}>
              <ul>{preview.results.map((res, i) => <li key={i}>{res ? res.summary || "已生成" : "這個範圍沒有收到結果"}</li>)}</ul>
              {preview.pictures > 0 && <p className="region-hint">放入了 {preview.pictures} 張授權圖片（CC0／公有領域）</p>}
              {notes.length > 0 && <p className="region-hint">沒有採用：{notes.slice(0, 3).join("；")}</p>}
              {grows.map((g) => (
                <p key={g.region.id} className="region-grow">{g.why || "這個範圍放不下"}：需要約 {g.w}×{g.h}。
                  <button type="button" onClick={() => onGrow(g.region, g.w, g.h)}>放大範圍再生成</button>
                </p>
              ))}
              <div className="region-actions">
                {!nothing && <button type="button" aria-pressed={showOriginal} onClick={onToggleOriginal}>{showOriginal ? "看新的" : "看原本"}</button>}
                <button type="button" onClick={preview.thenGenerate ? onDismiss : onCancel}>{preview.thenGenerate ? "不套用，直接生成網站" : "不要"}</button>
                {!nothing && <button type="button" className="primary" onClick={onApply}>{preview.thenGenerate ? "套用並生成網站" : "套用"}</button>}
              </div>
            </div>
          </>
        );
      })()}
    </>
  );
}
