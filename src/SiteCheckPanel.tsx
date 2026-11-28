import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { issueSummary, type SiteIssue } from "./siteCheck";
import type { CriticResult } from "./visualCritic";
import { criticDimensionLabels, criticDimensions, type AiCriticResult } from "./visualCriticAi";

/** The list of pre-launch issues. Each one can jump to the element it is about. */
export function SiteCheckPanel({
  issues,
  exporting,
  onGo,
  onClose,
  onExportAnyway,
  critic,
  onFixCritic,
  criticApplied,
  criticResults,
  onCompareCritic,
  onAskAi,
  ai,
}: {
  issues: readonly SiteIssue[];
  /** Shown before an export: offers 「仍要匯出」. */
  exporting?: boolean;
  onGo(issue: SiteIssue): void;
  onClose(): void;
  onExportAnyway?(): void;
  /** What the Visual Critic saw on the drawn page, and its one batch of fixes. */
  critic?: CriticResult & Partial<Pick<AiCriticResult, "scores" | "advice">>;
  /** Applies the fixes of the chosen findings (one batch, one undo step). */
  onFixCritic?(findingIds: string[]): void;
  criticApplied?: boolean;
  /** After applying: per finding, whether the drawn page shows the problem addressed. */
  criticResults?: Record<string, { addressed: boolean; detail: string }>;
  /** Opens the before / after view of the applied fixes. */
  onCompareCritic?(): void;
  /** AI art director: looks at a picture of the page as drawn (one paid call). */
  onAskAi?(): void;
  ai?: { state: "idle" | "busy" | "done" | "error"; overall?: string; message?: string };
}) {
  const close = useRef<HTMLButtonElement>(null);
  const fixable = (critic?.findings ?? []).filter((f) => f.fixed);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(fixable.map((f) => f.id)));
  // New findings (the AI pass arrives after the local one): all fixable ones start chosen.
  const fixableKey = fixable.map((f) => f.id).join("|");
  useEffect(() => setChosen(new Set(fixableKey ? fixableKey.split("|") : [])), [fixableKey]);
  const toggle = (id: string) => setChosen((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  useEffect(() => {
    close.current?.focus();
    // Capture phase: the workspace has its own Escape handling (clear selection) underneath.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
  const errors = issues.filter((i) => i.level === "error"), warns = issues.filter((i) => i.level === "warn");
  const group = (label: string, list: readonly SiteIssue[], level: string) =>
    list.length > 0 && (
      <section className={"check-group " + level} aria-label={label}>
        <h3>{label}<span>{list.length}</span></h3>
        <ul>
          {list.map((i) => (
            <li key={i.id}>
              <div>
                <strong>{i.title}</strong>
                {i.quote && <q>{i.quote}</q>}
                <p>{i.advice}</p>
              </div>
              {i.targetId && <button type="button" onClick={() => onGo(i)} aria-label={"前往：" + i.title}>前往</button>}
            </li>
          ))}
        </ul>
      </section>
    );
  return createPortal(
    <div className="check-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="check-panel" role="dialog" aria-modal="true" aria-label="上線前檢查">
        <header>
          <h2>上線前檢查</h2>
          <button ref={close} type="button" className="check-close" aria-label="關閉" onClick={onClose}>×</button>
        </header>
        <p className={"check-summary" + (errors.length ? " has-errors" : "")} role="status">{issueSummary(issues)}{critic?.findings.length ? `；畫面上有 ${critic.findings.length} 個地方可以更好看` : ""}</p>
        {group("要修正", errors, "error")}
        {group("建議", warns, "warn")}
        {critic && critic.findings.length > 0 && (
          <section className="check-group critic" aria-label="畫面建議">
            <h3>畫面建議<span>{critic.findings.length}</span></h3>
            <ul>
              {critic.findings.map((f) => (
                <li key={f.id}>
                  {f.fixed && !criticApplied && (
                    <input type="checkbox" className="critic-pick" checked={chosen.has(f.id)} onChange={() => toggle(f.id)} aria-label={"套用這項修正：" + f.title} />
                  )}
                  <div>
                    <strong>{f.title}</strong>
                    <p>{f.why}</p>
                    {f.fixed && !criticApplied && <small className="critic-auto">可以自動修正</small>}
                    {criticApplied && criticResults?.[f.id] && (
                      <small className={"critic-result " + (criticResults[f.id].addressed ? "ok" : "no")}>
                        {criticResults[f.id].addressed ? "已確認改善" : "套用了，但沒有改善指出的問題"}：{criticResults[f.id].detail}
                      </small>
                    )}
                    {criticApplied && f.fixed && !criticResults?.[f.id] && chosen.has(f.id) && <small className="critic-auto">已套用</small>}
                  </div>
                  {f.targetId && <button type="button" onClick={() => onGo({ id: f.id, level: "warn", title: f.title, advice: f.why, targetId: f.targetId })} aria-label={"前往：" + f.title}>前往</button>}
                </li>
              ))}
            </ul>
            {fixable.length > 0 && (
              <button type="button" className="primary critic-fix" disabled={criticApplied || !chosen.size} onClick={() => onFixCritic?.(fixable.filter((f) => chosen.has(f.id)).map((f) => f.id))}>
                {criticApplied ? "已一次修正，可用「撤銷修改」復原" : chosen.size === fixable.length ? `一次修正 ${chosen.size} 處` : `套用選取的 ${chosen.size} 項`}
              </button>
            )}
            {criticApplied && onCompareCritic && <button type="button" className="critic-compare" onClick={onCompareCritic}>看修改前後</button>}
          </section>
        )}
        {onAskAi && (
          <section className="check-group critic-ai" aria-label="AI 看畫面">
            {ai?.overall && <p className="critic-overall">{ai.overall}</p>}
            {critic?.scores && (
              <ul className="critic-scores" aria-label="AI 評分">
                {criticDimensions.map((d) => (
                  <li key={d}><span>{criticDimensionLabels[d]}</span><strong aria-label={`${critic.scores![d].score} 分（滿分 5）`}>{critic.scores![d].score}/5</strong><small>{critic.scores![d].note}</small></li>
                ))}
              </ul>
            )}
            {critic?.advice && critic.advice.length > 0 && (
              <section aria-label="需要手動調整">
                <h3>需要手動調整<span>{critic.advice.length}</span></h3>
                <ul className="critic-advice">
                  {critic.advice.map((a, i) => (<li key={i}><strong>{a.change}</strong><small>沒有自動修正：{a.reason}</small></li>))}
                </ul>
              </section>
            )}
            {ai?.message && <p role="alert">{ai.message}</p>}
            <button type="button" onClick={onAskAi} disabled={ai?.state === "busy" || ai?.state === "done"}>
              {ai?.state === "busy" ? "AI 正在看…" : ai?.state === "done" ? "AI 已看過這一版" : "請 AI 看一眼畫面"}
            </button>
          </section>
        )}
        {exporting && (
          <footer>
            <button type="button" onClick={onClose}>先去修改</button>
            <button type="button" className="primary" onClick={onExportAnyway}>{errors.length ? "仍要匯出" : "匯出"}</button>
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
