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
