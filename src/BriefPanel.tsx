import { analysisKey, openReferences, saveReference, toSaved, type SavedReference } from "./referenceStore";
import { localAssets } from "./pageSpec";
import { designCases } from "./designCases";
import { describeTaste } from "./preferences";
/** Learned taste (this device) goes into the generation summary, not only the candidate order. */
/** The draft in a few counted words for the search (no page text leaves the browser here). */
const draftContent = (draft: CanvasSpec) => {
  const n = (t: string) => draft.nodes.filter((x) => x.type === t).length;
  // The built-in sample stands for an empty frame, not a photo.
  const photos = draft.nodes.filter((x) => x.type === "image" && x.assetId && x.assetId !== localAssets[0]).length, empty = n("image") - photos;
  return `${n("heading")} 個標題、${n("text")} 段文字、${photos} 張照片${empty ? `、${empty} 個空圖片框` : ""}、${n("button")} 個按鈕`.slice(0, 120);
};
const withTaste = <T extends object>(b: T): T => { const taste = describeTaste().slice(0, 4); return taste.length ? { ...b, taste } : b; };
const likeLabels = { layout: "構圖", type: "字體", color: "配色", space: "留白", photo: "照片處理", motion: "動態" } as const;
import { retrieveDesignCases, searchDesignCases } from "./designRetrieval";
import { GenerationReview } from "./GenerationReview";
import type { CanvasSpec } from "./spec";
import { withGenerationBrief } from "./brief";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { WebInspiration } from "./WebInspiration";
import { StylePickRow } from "./StylePicker";
import { FillModeChooser, LayoutModeChooser } from "./FillModeChooser";
import { confidenceLabels, describeStyle, evidenceOf, evidenceText, maxReferences, mergeReferencePurposes, prepareReference, referenceHints, referencePurposeIds, referencePurposeLabels, type ReferencePurpose, type ReferenceStyle } from "./referenceStyle";
import { requestReferenceStyle } from "./referenceRequest";
import { useEscapeToClose } from "./useEscape";
import { briefOptions, emptyBrief, suggestion, type Brief, type BriefField } from "./brief";
import { readHabits } from "./habits";
import { avoidIds, avoidLabels, heroIds, heroLabels, lightnessIds, lightnessLabels, type Ask } from "./directions";

/**
 * Text field with an inline, greyed-out continuation from a local phrase list.
 * Tab or → (at the end) accepts, Esc dismisses. Tab only takes over while a
 * suggestion is showing, so keyboard navigation is otherwise unchanged.
 */
export function GhostField({
  id,
  label,
  value,
  onChange,
  purpose,
  maxLength,
  multiline = false,
  placeholder,
  onEscape,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  purpose: string;
  maxLength: number;
  multiline?: boolean;
  placeholder?: string;
  onEscape?: () => void;
}) {
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const mirror = useRef<HTMLDivElement>(null);
  const rest = focused && dismissed !== value && value.length < maxLength ? suggestion(value, purpose) : "";
  const accept = () => onChange((value + rest).slice(0, maxLength));
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const atEnd = e.currentTarget.selectionStart === value.length && e.currentTarget.selectionEnd === value.length;
    if (rest && e.key === "Tab" && !e.shiftKey && atEnd) { e.preventDefault(); accept(); }
    else if (rest && e.key === "ArrowRight" && atEnd) { e.preventDefault(); accept(); }
    else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (rest) setDismissed(value);
      else onEscape?.();
    }
  };
  const common = {
    id,
    value,
    maxLength,
    placeholder,
    "aria-describedby": id + "-hint",
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    onKeyDown,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    onScroll: (e: { currentTarget: HTMLElement }) => { if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop; },
  };
  return (
    <label className={"ghost-field" + (multiline ? " multi" : "")} htmlFor={id}>
      <span className="ghost-label">{label}</span>
      <span className="ghost-box">
        <div className="ghost-mirror" ref={mirror} aria-hidden="true">
          <span className="ghost-typed">{value}</span>
          <span className="ghost-rest">{rest}</span>
        </div>
        {multiline ? <textarea rows={5} {...common} /> : <input type="text" autoComplete="off" {...common} />}
      </span>
      <span id={id + "-hint"} className="ghost-hint" aria-live="polite">
        {rest ? <>建議：…{rest}　<kbd>Tab</kbd> 補上・<kbd>Esc</kbd> 略過</> : `${value.length} / ${maxLength}`}
      </span>
    </label>
  );
}

const blankLabels: Record<BriefField, string> = { audience: "誰會看", purpose: "網站用途", mood: "感覺", focus: "最想被注意的" };
const questions: Record<BriefField, string> = { audience: "誰會看這個網站？", purpose: "網站要做什麼？", mood: "想要什麼感覺？", focus: "最想讓人注意什麼？" };
const order: BriefField[] = ["audience", "purpose", "mood", "focus"];

export function BriefPanel({
  draft,
  initial,
  aiReady,
  onClose,
  onGenerate,
  onDraftChange,
  savedSite,
  onReferences,
  onReferenceAnalysis,
  onInspirationBoard,
}: {
  /** Keeps the inspiration board with the project. */
  onInspirationBoard?: (board: CanvasSpec["metadata"]["inspirationBoard"]) => void;
  /** Keeps the reference pictures with the project (written at once, survives a reload). */
  onReferences?: (saved: SavedReference[]) => void;
  /** Keeps the AI's reading of the enabled pictures, so it is not paid for twice. */
  onReferenceAnalysis?: (analysis: NonNullable<CanvasSpec["metadata"]["referenceAnalysis"]>) => void;
  draft: CanvasSpec;
  savedSite?: import("./pageSpec").PageSpec | null;
  onDraftChange: (draft: CanvasSpec) => void;
  initial?: Partial<Brief>;
  aiReady: boolean;
  onClose: (brief: Brief) => void;
  onGenerate: (brief: Brief) => void;
}) {
  const [brief, setBrief] = useState<Brief>({ ...emptyBrief, ...initial });
  // Moodboard: search all cases, the author's own links, and what was picked.
  const [moodOpen, setMoodOpen] = useState(false);
  // 更多選項 starts open when something in it is already set, so nothing chosen is hidden.
  const [extrasOpen, setExtrasOpen] = useState(() => Boolean(initial?.ask && Object.keys(initial.ask).length) || Boolean(initial?.moodLinks?.length) || Boolean(initial?.inspiration) || Boolean(initial?.caseFeedback && Object.keys(initial.caseFeedback).length));
  const [moodQuery, setMoodQuery] = useState("");
  const [moodMaterial, setMoodMaterial] = useState<"" | "image" | "text">("");
  const [linkDraft, setLinkDraft] = useState<{ url: string; note: string; likes: (keyof typeof likeLabels)[] }>({ url: "", note: "", likes: [] });
  const [linkNote, setLinkNote] = useState("");
  const inspiration = retrieveDesignCases({
    purpose: brief.purpose,
    images: draft.nodes.filter(node => node.type === "image").length,
    hasVideo: draft.nodes.some(node => node.type === "media"),
    prefer: Object.keys(brief.caseFeedback ?? {}).filter(id => brief.caseFeedback?.[id] === "prefer"),
    avoid: Object.keys(brief.caseFeedback ?? {}).filter(id => brief.caseFeedback?.[id] === "avoid"),
  });
  const picked = Object.keys(brief.caseFeedback ?? {});
  const board = moodQuery || moodMaterial
    ? searchDesignCases(moodQuery, moodMaterial || undefined)
    : [...inspiration, ...designCases.filter((item) => brief.caseFeedback?.[item.id] && !inspiration.some((x) => x.id === item.id))];
  const [review, setReview] = useState(false);
  useEscapeToClose(() => review ? setReview(false) : onClose(brief));
  const [active, setActive] = useState<BriefField | null>(initial?.audience ? null : "audience");
  const [custom, setCustom] = useState("");
  const [moreOpen, setMoreOpen] = useState(Boolean(initial?.details));
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  // Reference pictures (up to five): read locally at once and kept with the project (a local asset
  // plus its record in the draft); the AI looks at them only when the site is generated.
  const [references, setReferences] = useState<{ id: string; asset: string; jpeg: string; preview: string; style: ReferenceStyle; purposes: ReferencePurpose[]; note?: string; enabled: boolean }[]>([]);
  const savedRefs = draft.metadata.references ?? [];
  useEffect(() => {
    let live = true;
    void openReferences(savedRefs).then(({ open, broken }) => {
      if (!live) return;
      setReferences(open.map((o) => ({ ...o, asset: savedRefs.find((s) => s.id === o.id)!.asset })));
      if (broken) setRefNote(`${broken} 張參考圖讀不到了，請重新加入`);
    });
    return () => { live = false; };
    // Opened once per panel; later changes come from this panel itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [refBusy, setRefBusy] = useState<"" | "reading" | "asking">("");
  const [refNote, setRefNote] = useState("");
  const pictureInput = useRef<HTMLInputElement>(null);
  const keepReferences = (next: typeof references) => {
    setReferences(next);
    onReferences?.(toSaved(next, savedRefs));
    // Kept per picture as well as merged: what each one taught, with its source number.
    const referenceEvidence = next.flatMap((r, i) => evidenceOf(r.style, r.purposes, i + 1));
    setBrief(b => ({ ...b, ...mergeReferencePurposes(next), referenceEvidence: referenceEvidence.length ? referenceEvidence.slice(0, 25) : undefined }));
  };
  const generate = async () => {
    const enabled = references.filter((r) => r.enabled);
    if (enabled.length && aiReady) {
      setRefBusy("asking");
      try {
        // The same pictures with the same purposes were read before: reuse it, no new AI call.
        const key = await analysisKey(toSaved(enabled, savedRefs));
        const cached = draft.metadata.referenceAnalysis?.key === key ? draft.metadata.referenceAnalysis.style : undefined;
        const style = cached ?? await requestReferenceStyle(enabled.map(r => r.jpeg), undefined,
          enabled.every(r => r.purposes.includes("overall")) ? undefined : enabled.map(r => r.purposes));
        if (!cached) onReferenceAnalysis?.({ key, style, at: new Date().toISOString() });
        onGenerate(withTaste({ ...brief, style }));
        return;
      } catch {
        setRefNote("AI 這次沒看到參考圖，先用你電腦上讀出的風格");
      } finally {
        setRefBusy("");
      }
    }
    onGenerate(withTaste(brief));
  };
  const scopedStyle = brief.style && {
    ...brief.style, principles: referenceHints(brief.style, brief.referencePurposes)?.principles ?? [],
  };
  const setPurpose = (index: number, purpose: ReferencePurpose) => {
    const current = references[index].purposes;
    const selected = current.includes(purpose) ? current.filter(id => id !== purpose) : [...current.filter(id => id !== "overall"), purpose];
    const purposes: ReferencePurpose[] = purpose === "overall" || !selected.length ? ["overall"] : selected;
    keepReferences(references.map((reference, i) => i === index ? { ...reference, purposes } : reference));
  };
  const set = (field: keyof Brief, value: string) => setBrief((b) => ({ ...b, [field]: value }));
  const ask: Ask = brief.ask ?? {};
  const extrasCount = [Object.keys(ask).length > 0, references.length > 0, (brief.moodLinks?.length ?? 0) + picked.length > 0, Boolean(brief.inspiration)].filter(Boolean).length;
  useEffect(() => { if (references.length) setExtrasOpen(true); }, [references.length]);
  const [habitsWithAsk] = useState(() => readHabits().filter((h) => h.ask));
  const setAsk = (patch: Partial<Ask>) => setBrief((b) => {
    const next = { ...(b.ask ?? {}), ...patch };
    for (const k of Object.keys(next) as (keyof Ask)[]) if (next[k] === undefined || (Array.isArray(next[k]) && k === "lightness" && !(next[k] as unknown[]).length)) delete next[k];
    return { ...b, ask: Object.keys(next).length ? next : undefined };
  });
  const choose = (field: BriefField, value: string) => {
    set(field, value.trim().slice(0, 20));
    setCustom("");
    const next = order[order.indexOf(field) + 1];
    setActive(next && !brief[next] ? next : null);
  };
  const blank = (field: BriefField) => (
    <button
      ref={field === "audience" ? first : undefined}
      type="button"
      className={"brief-blank" + (brief[field] ? " filled" : "") + (active === field ? " active" : "")}
      aria-expanded={active === field}
      aria-controls="brief-choices"
      onClick={() => setActive(active === field ? null : field)}
    >
      <span>{brief[field] || blankLabels[field]}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
  );
  // Opens just below the app's top bar, however many rows it wraps into (2026-12-01: at 768px the
  // bar wraps and the panel covered 品牌 and 描述網站). Phones use the bottom sheet instead.
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = root.current, bar = document.querySelector(".topbar");
      if (!el || !bar) return;
      const top = Math.round(bar.getBoundingClientRect().bottom + 8);
      el.style.top = window.innerWidth > 760 ? top + "px" : "";
      el.style.maxHeight = window.innerWidth > 760 ? `calc(100vh - ${top + 16}px)` : "";
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);
  return (
    <div ref={root} className="brief-panel" role="dialog" aria-label="描述你的網站">
      <div className="brief-head">
        <h2>描述你的網站</h2>
        <button type="button" className="brief-close" aria-label="關閉" onClick={() => onClose(brief)}><svg className="x-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
      {review ? <>
        <FillModeChooser mode={brief.mode ?? "faithful"}
          onChange={(m) => setBrief((b) => { const { mode: _m, ...rest } = b; return m === "faithful" ? rest : { ...rest, mode: m }; })} />
        <LayoutModeChooser mode={draft.metadata.layoutMode ?? "preserve"} onChange={(m) => onDraftChange?.({ ...draft, metadata: { ...draft.metadata, layoutMode: m } })} />
        <GenerationReview draft={withGenerationBrief(draft, brief)} aiReady={aiReady} savedSite={savedSite} onDraftChange={onDraftChange}
          pendingReferenceAnalysis={aiReady && references.length > 0} />
        {refBusy === "asking" && <p role="status">AI 正在看參考圖…</p>}
        <div className="brief-actions">
          <button type="button" disabled={refBusy !== ""} onClick={() => setReview(false)}>返回修改</button>
          <button type="button" className="primary" disabled={refBusy !== "" || !draft.nodes.length} onClick={() => void generate()}>確認生成</button>
        </div>
      </> : <>
      {/* The four answers read as one sentence with blanks (2026-12-01: the owner missed the first
          fill-in version); the blank being answered opens its choices below the sentence. */}
      <p className="brief-sentence">
        {/* Each blank stays with the punctuation after it, so no line starts with a comma. */}
        這是一個給 {blank("audience")} 看的 {blank("purpose")} 網站，感覺要 <span className="brief-keep">{blank("mood")}，</span>最想讓人注意到 <span className="brief-keep">{blank("focus")}。</span>
      </p>
      {active && (
        <div className="brief-choices" id="brief-choices" role="group" aria-label={"選擇" + blankLabels[active]}>
          <span className="brief-q">{questions[active]}</span>
          {briefOptions[active].map((option) => (
            <button key={option} type="button" aria-pressed={brief[active] === option} onClick={() => choose(active, option)}>{option}</button>
          ))}
          <form className="brief-custom" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) choose(active, custom); }}>
            <input aria-label={"自己輸入" + blankLabels[active]} placeholder="自己輸入…" maxLength={20} value={custom} onChange={(e) => setCustom(e.target.value)} />
          </form>
          {brief[active] && <button type="button" className="brief-clear" onClick={() => { set(active, ""); setActive(null); }}>清除</button>}
        </div>
      )}
      <GhostField id="brief-note" label="一句話補充（選填）" value={brief.note} purpose={brief.purpose} maxLength={100} placeholder="例如：主色想用學校的藍色" onChange={(v) => set("note", v)} onEscape={() => onClose(brief)} />
      {moreOpen ? (
        <GhostField id="brief-details" label="詳細說明（選填）" multiline value={brief.details ?? ""} purpose={brief.purpose} maxLength={600} placeholder="例如：目標、喜歡的風格、想強調的內容" onChange={(v) => set("details", v)} onEscape={() => onClose(brief)} />
      ) : (
        <button type="button" className="brief-more" onClick={() => setMoreOpen(true)}>想寫更多？展開詳細說明</button>
      )}
      <StylePickRow value={brief.look} onChange={(id) => setBrief((b) => { const { look: _l, ...rest } = b; return id ? { ...rest, look: id } : rest; })} />
      <button type="button" className="brief-extras-toggle" aria-expanded={extrasOpen} aria-controls="brief-extras" aria-label="更多選項" onClick={() => setExtrasOpen((v) => !v)}>
        <span>更多選項</span><small>先問清楚、參考圖片、靈感板、上網找靈感{extrasCount ? `・已設定 ${extrasCount} 項` : ""}</small>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {extrasOpen && <div className="brief-extras" id="brief-extras">
      <section className="brief-ask" aria-label="先問清楚">
        <div className="brief-reference-head">
          <strong>先問清楚（選填）</strong>
          <small>答得越具體，三個方向越準</small>
        </div>
        {habitsWithAsk.length > 0 && (
          <div className="brief-ask-row" role="group" aria-label="帶入我的風格">
            <span>帶入我的風格（之後還能改）</span>
            <div className="brief-ask-chips">
              {habitsWithAsk.map((h) => <button key={h.id} type="button" onClick={() => setBrief((b) => ({ ...b, ask: h.ask }))}>{h.name}</button>)}
            </div>
          </div>
        )}
        <label className="brief-ask-row">
          <span>喜歡哪些網站或品牌</span>
          <input aria-label="喜歡哪些網站或品牌" maxLength={80} placeholder="例如：無印良品、蔦屋書店、某個學校網站" value={ask.refs ?? ""} onChange={(e) => setAsk({ refs: e.target.value || undefined })} />
        </label>
        <div className="brief-ask-row" role="group" aria-label="想要的感覺">
          <span>想要的感覺（可複選）</span>
          <div className="brief-ask-chips">
            {lightnessIds.map((id) => {
              const on = ask.lightness?.includes(id) ?? false;
              return <button key={id} type="button" aria-pressed={on} onClick={() => setAsk({ lightness: on ? ask.lightness!.filter((x) => x !== id) : [...(ask.lightness ?? []), id] })}>{lightnessLabels[id]}</button>;
            })}
          </div>
        </div>
        <div className="brief-ask-row" role="radiogroup" aria-label="首屏怎麼講">
          <span>首屏怎麼講</span>
          <div className="brief-ask-chips">
            {heroIds.map((id) => <button key={id} type="button" role="radio" aria-checked={ask.hero === id} onClick={() => setAsk({ hero: ask.hero === id ? undefined : id })}>{heroLabels[id]}</button>)}
          </div>
        </div>
        <div className="brief-ask-row" role="group" aria-label="一定不要">
          <span>一定不要（點掉就允許）</span>
          <div className="brief-ask-chips">
            {avoidIds.map((id) => {
              const on = (ask.avoid ?? avoidIds).includes(id);
              return <button key={id} type="button" aria-pressed={on} onClick={() => { const cur = ask.avoid ?? [...avoidIds]; setAsk({ avoid: on ? cur.filter((x) => x !== id) : [...cur, id] }); }}>{avoidLabels[id]}</button>;
            })}
          </div>
        </div>
      </section>
      <section className="brief-reference" aria-label="參考圖片">
        <div className="brief-reference-head">
          <strong>參考圖片（選填）</strong>
        </div>
        {references.length > 0 && (
          <ul className="brief-reference-thumbs" aria-label="已選的參考圖">
            {references.map((r, i) => (
              <li key={i + r.preview}>
                <img src={r.preview} alt={`參考圖片縮圖 ${i + 1}`} />
                <details className="reference-purpose">
                  <summary>用途：{r.purposes.map(id => referencePurposeLabels[id]).join("、")}</summary>
                  <fieldset><legend>第 {i + 1} 張參考圖用途</legend>
                    {referencePurposeIds.map(id => <label key={id}>
                      <input type="checkbox" checked={r.purposes.includes(id)} onChange={() => setPurpose(i, id)} />{referencePurposeLabels[id]}
                    </label>)}
                  </fieldset>
                </details>
                <ul className="reference-evidence" aria-label={`第 ${i + 1} 張教了什麼`}>
                  {evidenceOf(r.style, r.purposes, i + 1).map((e) => <li key={e.field} data-confidence={e.confidence} title={confidenceLabels[e.confidence]}>{evidenceText(e)}<small>{e.confidence === "high" ? "高" : e.confidence === "medium" ? "中" : "低"}</small></li>)}
                </ul>
                <button type="button" className="brief-clear" aria-label={`移除第 ${i + 1} 張參考圖`} onClick={() => { keepReferences(references.filter((_, k) => k !== i)); setRefNote(""); }}>×</button>
              </li>
            ))}
          </ul>
        )}
        {references.length > 0 && scopedStyle && (
          <div className="brief-reference-card">
            {describeStyle(scopedStyle).length ? (
              <ul className="brief-reference-principles" aria-label="看到的設計手法">
                {describeStyle(scopedStyle).map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong>
                    <span>{p.why}</span>
                    <small>用在你的網站：{p.use}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{references.length > 1 ? "這幾張圖看不出共同的設計手法，換更有特色的試試" : "這張圖看不出明顯的設計手法，換一張更有特色的試試"}</p>
            )}
          </div>
        )}
        {references.length < maxReferences && (
          <button type="button" className="brief-reference-add" disabled={refBusy === "reading"} onClick={() => pictureInput.current?.click()}>
            {refBusy === "reading" ? "讀取中…" : references.length ? `＋ 再加一張（${references.length}/${maxReferences}）` : `＋ 上傳參考圖（最多 ${maxReferences} 張）`}
          </button>
        )}
        {!aiReady && <small className="brief-reference-privacy">這些手法是在你的電腦上讀出的，圖片不會上傳；字體、構圖要開啟 AI 才看得出來</small>}
        {refNote && <p className="brief-reference-msg" role="status">{refNote}</p>}
        <input
          ref={pictureInput}
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          aria-label="選參考圖"
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])].slice(0, maxReferences - references.length);
            const skipped = (e.target.files?.length ?? 0) - files.length;
            e.target.value = "";
            if (!files.length) return;
            setRefBusy("reading");
            setRefNote("");
            const read = (await Promise.all(files.map((f) => prepareReference(f)))).filter((x): x is NonNullable<typeof x> => !!x);
            // Each picture is stored with the project as soon as it is read.
            const kept = (await Promise.all(read.map(async (reference) => {
              try { const saved = await saveReference(reference, ["overall"], new Set(savedRefs.map((r) => r.asset))); return { ...reference, id: saved.id, asset: saved.asset, purposes: ["overall"] as ReferencePurpose[], enabled: true }; } catch { return null; }
            }))).filter((x): x is NonNullable<typeof x> => !!x);
            setRefBusy("");
            const failed = files.length - kept.length;
            keepReferences([...references, ...kept].slice(0, maxReferences));
            if (failed || skipped) setRefNote([failed ? `${failed} 張讀不到，換 PNG 或 JPG 試試` : "", skipped ? `最多 ${maxReferences} 張，多的沒有加入` : ""].filter(Boolean).join("；"));
          }}
        />
      </section>
      <details className="brief-reference moodboard" open={moodOpen} onToggle={(e) => setMoodOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>靈感板（Moodboard）{picked.length + (brief.moodLinks?.length ?? 0) > 0 ? `・已選 ${picked.length + (brief.moodLinks?.length ?? 0)}` : ""}</summary>
        <div className="mood-search">
          <input type="search" aria-label="搜尋靈感" placeholder="搜尋：留白、大字、作品、人像…" value={moodQuery} onChange={(e) => setMoodQuery(e.target.value)} />
          <div className="brief-ask-chips" role="group" aria-label="素材">
            {([["", "全部"], ["image", "有照片"], ["text", "以文字為主"]] as const).map(([v, label]) => (
              <button key={v || "all"} type="button" aria-pressed={moodMaterial === v} onClick={() => setMoodMaterial(v)}>{label}</button>
            ))}
          </div>
        </div>
        <p className="mood-hint">{moodQuery || moodMaterial ? `找到 ${board.length} 個做法` : "依你的素材與用途先挑出最適合的做法；按「偏好」的會優先參考，「避開」的不會用"}</p>
        <div className="mood-grid" role="list" aria-label="靈感做法">
          {board.length === 0 && <p>沒有符合的做法，換個關鍵字試試</p>}
          {board.map(item => (
            <article key={item.id} role="listitem" className={"mood-card" + (brief.caseFeedback?.[item.id] ? " is-" + brief.caseFeedback[item.id] : "")}>
              <a href={item.url} target="_blank" rel="noreferrer noopener">{item.name}</a>
              <p className="mood-observe">{item.observation}</p>
              <p>{item.guidance}</p>
              <div className="brief-ask-chips" role="group" aria-label={item.name}>
                {(["prefer", "avoid"] as const).map(choice => (
                  <button key={choice} type="button" aria-pressed={brief.caseFeedback?.[item.id] === choice}
                    onClick={() => setBrief(current => {
                      const caseFeedback = { ...current.caseFeedback };
                      if (caseFeedback[item.id] === choice) delete caseFeedback[item.id];
                      else caseFeedback[item.id] = choice;
                      return { ...current, caseFeedback };
                    })}>
                    {choice === "prefer" ? "偏好這個做法" : "避開這個做法"}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
        <section className="mood-links" aria-label="我的靈感網址">
          <strong>我的靈感網址</strong>
          <small>貼上喜歡的網站，說說喜歡哪裡。只存網址和你的說明，不會去抓那個網站；AI 只看到你的說明</small>
          <ul>
            {(brief.moodLinks ?? []).map((l, i) => (
              <li key={l.url + i}>
                <a href={l.url} target="_blank" rel="noreferrer noopener">{(() => { try { return new URL(l.url).hostname; } catch { return l.url; } })()}</a>
                <span>{[l.note, ...l.likes.map((k) => likeLabels[k])].filter(Boolean).join("・")}</span>
                <button type="button" aria-label={"移除 " + l.url} onClick={() => setBrief((c) => ({ ...c, moodLinks: (c.moodLinks ?? []).filter((_, k) => k !== i) }))}>×</button>
              </li>
            ))}
          </ul>
          {(brief.moodLinks?.length ?? 0) < 8 && (
            <form className="mood-link-form" onSubmit={(e) => {
              e.preventDefault();
              const url = linkDraft.url.trim();
              if (!/^https:\/\/[^\s/$.?#][^\s]*$/i.test(url)) { setLinkNote("請貼上 https:// 開頭的網址"); return; }
              setBrief((c) => ({ ...c, moodLinks: [...(c.moodLinks ?? []), { url, note: linkDraft.note.trim().slice(0, 40), likes: linkDraft.likes }] }));
              setLinkDraft({ url: "", note: "", likes: [] });
              setLinkNote("");
            }}>
              <input type="url" aria-label="靈感網址" placeholder="https://" value={linkDraft.url} onChange={(e) => setLinkDraft({ ...linkDraft, url: e.target.value })} />
              <input type="text" aria-label="喜歡的地方" placeholder="喜歡的地方，例如：首屏大字" maxLength={40} value={linkDraft.note} onChange={(e) => setLinkDraft({ ...linkDraft, note: e.target.value })} />
              <div className="brief-ask-chips" role="group" aria-label="喜歡它的">
                {(Object.keys(likeLabels) as (keyof typeof likeLabels)[]).map((k) => (
                  <button key={k} type="button" aria-pressed={linkDraft.likes.includes(k)} onClick={() => setLinkDraft({ ...linkDraft, likes: linkDraft.likes.includes(k) ? linkDraft.likes.filter((x) => x !== k) : [...linkDraft.likes, k] })}>{likeLabels[k]}</button>
                ))}
              </div>
              <button type="submit">加入靈感板</button>
              {linkNote && <p role="status">{linkNote}</p>}
            </form>
          )}
        </section>
      </details>
      <WebInspiration
        query={{
          purpose: brief.purpose.slice(0, 20), audience: brief.audience.slice(0, 20), mood: brief.mood.slice(0, 20),
          ...(brief.note.trim() ? { note: brief.note.trim().slice(0, 100) } : {}),
          // What the draft holds, in counts only (never its text), and the learned taste.
          content: draftContent(draft),
          ...(brief.mood ? { personality: brief.mood.slice(0, 40) } : {}),
          ...(describeTaste().length ? { taste: describeTaste().slice(0, 4).map((t) => t.slice(0, 40)) } : {}),
        }}
        aiReady={aiReady}
        saved={draft.metadata.inspirationBoard}
        words={draft.metadata.name}
        onBoard={onInspirationBoard}
        hints={brief.inspiration}
        onHints={(inspiration) => setBrief((b) => ({ ...b, inspiration }))}
      />
      </div>}
      {!aiReady && <p className="brief-note">選的感覺會換成搭配的顏色，想被注意的區塊會放前面</p>}
      <div className="brief-actions">
        <button type="button" className="brief-reset" onClick={() => { setBrief(emptyBrief); setReferences([]); setRefNote(""); setActive("audience"); }}>全部清除</button>
        <button type="button" className="primary" disabled={refBusy !== ""} onClick={() => setReview(true)}>查看生成計畫</button>
      </div>
      </>}
    </div>
  );
}
