import { useState } from "react";
import type { PageNode } from "./pageSpec";

// 間距與寬度 for one section on the site: top/bottom room and the gap between items (pixels,
// set-space, kept above any theme), content width and alignment (set-style). Each change is one
// undo step through the patch engine.
const widths = [["full", "滿寬"], ["content", "一般"], ["narrow", "窄"]] as const;
const aligns = [["start", "靠左"], ["center", "置中"], ["end", "靠右"]] as const;
export default function SectionSpacing({ section, onPatch }: { section: PageNode; onPatch: (patches: unknown[]) => void }) {
  const [pad, setPad] = useState(section.space?.padBlock ?? 72);
  const [gap, setGap] = useState(section.space?.gap ?? 24);
  // Width narrows the content inside the band; the band's own background stays full width.
  const inner = section.children?.find((c) => c.type === "container") ?? section;
  return (
    <details className="section-layout-picker section-spacing">
      <summary>間距與寬度</summary>
      <label className="field">上下留白 <output>{pad}px</output>
        <input type="range" min={0} max={240} step={8} value={pad} aria-label="上下留白"
          onChange={(e) => setPad(Number(e.target.value))}
          onPointerUp={() => onPatch([{ operation: "set-space", targetId: section.id, payload: { padBlock: pad } }])}
          onKeyUp={() => onPatch([{ operation: "set-space", targetId: section.id, payload: { padBlock: pad } }])} />
      </label>
      <label className="field">元件間距 <output>{gap}px</output>
        <input type="range" min={0} max={120} step={4} value={gap} aria-label="元件間距"
          onChange={(e) => setGap(Number(e.target.value))}
          onPointerUp={() => onPatch([{ operation: "set-space", targetId: section.id, payload: { gap } }])}
          onKeyUp={() => onPatch([{ operation: "set-space", targetId: section.id, payload: { gap } }])} />
      </label>
      <div className="section-spacing-row" role="group" aria-label="內容寬度">
        <strong>內容寬度</strong>
        {widths.map(([v, name]) => <button key={v} type="button" aria-pressed={inner.style.width === v}
          onClick={() => onPatch([{ operation: "set-style", targetId: inner.id, payload: { width: v } }])}>{name}</button>)}
      </div>
      <div className="section-spacing-row" role="group" aria-label="對齊">
        <strong>對齊</strong>
        {aligns.map(([v, name]) => <button key={v} type="button" aria-pressed={section.style.align === v}
          onClick={() => onPatch([{ operation: "set-style", targetId: section.id, payload: { align: v } }])}>{name}</button>)}
      </div>
    </details>
  );
}
