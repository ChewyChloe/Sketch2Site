import { modeText, generationModes, type GenerationMode } from "./smartFill";

/** The generation mode, chosen in the plan step: names only, 忠實還原 by default. */
export function FillModeChooser({ mode, onChange }: { mode: GenerationMode; onChange: (mode: GenerationMode) => void }) {
  return (
    <section className="fill-mode" aria-label="生成方式">
      <h3>生成方式</h3>
      <div role="radiogroup" aria-label="生成方式">
        {generationModes.map((m) => (
          <label key={m} className={"fill-mode-option" + (mode === m ? " on" : "")}>
            <input type="radio" name="fill-mode" value={m} checked={mode === m} onChange={() => onChange(m)} />
            <span><b>{modeText[m].name}</b>{m === "create" && <em className="fill-mode-tag">開發中</em>}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

export type LayoutModeId = "keep" | "preserve" | "reflow";
const layoutModes: { id: LayoutModeId; name: string; hint: string }[] = [
  { id: "keep", name: "保留構圖", hint: "照你的排法，只修對齊、留白和字級" },
  { id: "preserve", name: "保留位置", hint: "每個元件留在原本的位置" },
  { id: "reflow", name: "重新構圖", hint: "讓 AI 重新安排區塊和圖文" },
];
/** How far the AI may move the draft's layout: a separate choice from how much it writes. */
export function LayoutModeChooser({ mode, onChange }: { mode: LayoutModeId; onChange: (mode: LayoutModeId) => void }) {
  return (
    <section className="fill-mode" aria-label="版面">
      <h3>版面</h3>
      <div role="radiogroup" aria-label="版面">
        {layoutModes.map((m) => (
          <label key={m.id} className={"fill-mode-option" + (mode === m.id ? " on" : "")}>
            <input type="radio" name="layout-mode" value={m.id} checked={mode === m.id} onChange={() => onChange(m.id)} />
            <span><b>{m.name}</b><small>{m.hint}</small></span>
          </label>
        ))}
      </div>
    </section>
  );
}
