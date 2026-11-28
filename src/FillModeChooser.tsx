import { blanksOf, modeText, generationModes, type GenerationMode } from "./smartFill";
import type { CanvasSpec } from "./spec";

const typeWords: Record<string, string> = { heading: "個標題", text: "段文字", button: "個按鈕", card: "張卡片", image: "個圖片框" };

/** What is still empty in the draft, in words ("2 個標題、1 個圖片框"). */
export function blankSummary(draft: CanvasSpec) {
  const counts = new Map<string, number>();
  for (const b of blanksOf(draft)) counts.set(b.type, (counts.get(b.type) ?? 0) + 1);
  return [...counts].map(([t, n]) => `${n} ${typeWords[t] ?? "個元素"}`).join("、");
}

/**
 * The generation mode, chosen in the plan step. 忠實還原 is the default; filling blanks happens
 * inside the same single generation request (no extra paid call). 自由創作 also returns up to two
 * proposed sections, which join the draft only when the author accepts each one.
 */
export function FillModeChooser({ draft, mode, aiReady, onChange }: { draft: CanvasSpec; mode: GenerationMode; aiReady: boolean; onChange: (mode: GenerationMode) => void }) {
  const missing = blankSummary(draft);
  return (
    <section className="fill-mode" aria-label="生成方式">
      <h3>生成方式</h3>
      <div role="radiogroup" aria-label="生成方式">
        {generationModes.map((m) => (
          <label key={m} className={"fill-mode-option" + (mode === m ? " on" : "")}>
            <input type="radio" name="fill-mode" value={m} checked={mode === m} onChange={() => onChange(m)} />
            <span><b>{modeText[m].name}</b>{modeText[m].idea}</span>
          </label>
        ))}
      </div>
      <p role="status" className="fill-mode-note">
        {missing ? `還空著：${missing}。` : "草稿沒有空白的元素。"}
        {mode !== "faithful" && missing && (aiReady
          ? "AI 會在同一次生成裡補上，不另外計費。地址、電話、價格、營業時間等事實不會亂寫，會標成「待確認」。空的圖片框會從內建圖庫推薦一張，按一下就能放入；店面、商品、人物要用你自己的照片。圖庫搜尋與 AI 生圖尚未開通。"
          : "智慧補全需要 AI；目前 AI 沒有開啟，這次只會排版，空白會保留。")}
        {mode === "create" && aiReady && "AI 最多提議兩個新區塊，做好網站後逐一讓你決定要不要加入。"}
      </p>
    </section>
  );
}
