import { useEffect, useRef, useState } from "react";
import { CompareView } from "./CompareView";
import { runDraftAiEdit, type DraftAiAnswer } from "./draftAiEdit";
import type { NoteBrief } from "./NoteBatch";
import type { CanvasSpec } from "./spec";

// AI 修改 on the draft: the same rounded field as on the site, then 修改結果 (what will change,
// what cannot), 查看差異, and 套用 as one undo step. Nothing changes before 套用.
export function DraftAiEdit({ draft, nodeIds, label, brief, onApply, onClose }: {
  draft: CanvasSpec;
  nodeIds: readonly string[];
  /** What is selected, in words (「標題」, 「3 個元件」). */
  label: string;
  brief?: NoteBrief;
  onApply: (next: CanvasSpec, summary: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<DraftAiAnswer | null>(null);
  const [compare, setCompare] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { input.current?.focus(); return () => abort.current?.abort(); }, []);
  const send = async (words: string) => {
    if (!words.trim() || busy) return;
    setBusy(true); setAnswer(null);
    abort.current = new AbortController();
    try { setAnswer(await runDraftAiEdit(draft, nodeIds, words.trim().slice(0, 300), abort.current.signal, brief)); }
    finally { setBusy(false); }
  };
  return (
    <section className="draft-ai" role="dialog" aria-label="AI 修改">
      <header>
        <strong>AI 修改 · {label}</strong>
        <button type="button" className="note-close" aria-label="關閉 AI 修改" onClick={onClose}><svg className="x-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </header>
      <form className="note-pill" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <input ref={input} value={text} maxLength={300} aria-label="想怎麼改" placeholder="例如：三張並排、標題更有溫度、加上滑入動畫" onChange={(e) => setText(e.target.value)} disabled={busy} />
        <button type="submit" className="note-send" aria-label="送出" disabled={!text.trim() || busy}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </form>
      {busy && <p className="draft-ai-msg" role="status">處理中…</p>}
      {answer?.kind === "none" && <p className="draft-ai-msg" role="status">{answer.message}</p>}
      {answer?.kind === "ask" && (
        <div className="note-ask" role="group" aria-label={answer.question}>
          <p className="draft-ai-msg">{answer.question}</p>
          <span className="note-ask-options">{answer.options.map((o) => <button key={o} type="button" onClick={() => { setText(o); void send(o); }}>{o}</button>)}</span>
        </div>
      )}
      {answer?.kind === "ready" && (
        <div className="draft-ai-result" aria-label="修改結果">
          <h3>修改結果</h3>
          {answer.summary && <p className="draft-ai-msg">AI：{answer.summary}</p>}
          <ol>
            {answer.result.done.map((d) => <li key={d}><span>{d}</span><small className="note-state is-ok">會改</small></li>)}
            {answer.result.skipped.map((d) => <li key={d}><span>{d}</span><small className="note-state is-none">無法完成</small></li>)}
          </ol>
          <footer>
            <button type="button" onClick={() => setCompare(true)}>查看差異</button>
            <button type="button" onClick={() => setAnswer(null)}>放棄</button>
            <button type="button" className="primary" onClick={() => onApply(answer.result.draft, answer.result.done.join("、"))}>套用</button>
          </footer>
        </div>
      )}
      {compare && answer?.kind === "ready" && (
        <CompareView before={answer.before} after={answer.after} sections={answer.sections} title="AI 會改這些地方" onClose={() => setCompare(false)} />
      )}
    </section>
  );
}
