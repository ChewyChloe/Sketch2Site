import { layoutHost } from "./sectionLayout";
import { aspectLabels, changedAspects, keepOutside, sizeTowardAsk, unmet } from "./noteChecks";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { interpretAnnotation } from "./annotate";
import { GenerationError, generationCodes } from "./generation";
import { compactSite, intoContainer, RewriteResponseSchema, sectionOf } from "./sectionRewrite";
import { allSections, type PageNode, type PageSpec } from "./pageSpec";
import { clarifyNote, type Clarify } from "./clarify";
import { layoutAsk, pinLayout, type RenderExpect } from "./noteLayout";

// Batch notes: leave notes on several parts of the site, then send them together.
// Each note is read locally first (free). Notes it does not fully understand go to the AI in
// one request with the whole site; the AI returns new versions of those notes' sections
// (it may restructure them), checked by sectionRewrite.ts and the patch rules.
// Nothing changes until the user presses 套用 on the summary.

/** What 描述網站 says about the site, so a rewrite fits who it is for. */
export type NoteBrief = { audience?: string; purpose?: string; mood?: string; aesthetic?: import("./taste").Taste };
const short = (v?: string) => (v && v.trim() ? v.trim().slice(0, 20) : undefined);
// selection: words for what else is selected with nodeId (a group), sent to the AI only.
// scope: ids of every element selected with it; the server keeps the edit inside them.
export type StagedNote = { key: string; nodeId: string; text: string; selection?: string; scope?: string[] };
// shared: the AI rewrote this note's section together with an earlier note's (one patch for both).
// ask: the note does not say what to change; the person picks from concrete choices first.
// expect: what the drawn page must show after applying for this note to count as done.
export type NoteOutcome = { n: number; note: StagedNote; by: "local" | "ai" | "ask" | "none"; summary: string; patches: unknown[]; scope: string[]; shared?: boolean; ask?: Clarify; expect?: RenderExpect };
export type RewriteAnswer = {
  sections: PageNode[];
  notes: { n: number; summary: string; question?: string; options?: string[] }[];
  requirements?: { n: number; kind: string; detail: string; targets: string[] }[];
  refused?: { n: number; op: string; ref?: string; reason: string }[];
};

const typeNames: Record<string, string> = { heading: "標題", paragraph: "文字", button: "按鈕", card: "卡片", image: "圖片", form: "表單", media: "媒體", grid: "網格", section: "區塊", stack: "群組" };
const nodeOf = (page: PageSpec, id: string): PageNode | undefined => {
  const stack = [...allSections(page)];
  while (stack.length) { const n = stack.pop()!; if (n.id === id) return n; stack.push(...(n.children ?? [])); }
  return undefined;
};
export const noteLabel = (page: PageSpec, id: string) => typeNames[nodeOf(page, id)?.type ?? ""] ?? "元件";
/** Sends the notes the local reader could not handle, with the whole site, to the AI in one request. */
export async function requestSectionRewrite(
  page: PageSpec,
  notes: { n: number; nodeId: string; note: string; scope?: string[] }[],
  signal: AbortSignal,
  brief?: NoteBrief,
): Promise<RewriteAnswer> {
  if (import.meta.env.VITE_SITES_FRONTEND_ONLY === "true") throw new GenerationError("NOT_CONFIGURED");
  let config: { configured?: boolean; csrfToken?: string };
  try {
    config = await (await fetch("/api/generation/status", { signal, credentials: "same-origin", cache: "no-store" })).json();
  } catch {
    throw new GenerationError("UNAVAILABLE");
  }
  if (!config.configured) throw new GenerationError("NOT_CONFIGURED");
  if (!/^[a-f0-9]{64}$/.test(config.csrfToken ?? "")) throw new GenerationError("CSRF_INVALID");
  const requestId = crypto.randomUUID();
  let response: Response;
  try {
    response = await fetch("/api/generation/rewrite", {
      method: "POST",
      credentials: "same-origin",
      signal,
      headers: { "Content-Type": "application/json", "X-Sketch-CSRF": config.csrfToken! },
      body: JSON.stringify({ requestId, page, notes, audience: short(brief?.audience), purpose: short(brief?.purpose), mood: short(brief?.mood), ...(brief?.aesthetic ? { aesthetic: brief.aesthetic } : {}) }),
    });
  } catch {
    throw new GenerationError("UNAVAILABLE");
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new GenerationError("INVALID_OUTPUT");
  }
  if (!response.ok) {
    const code = (data as { code?: unknown })?.code;
    throw new GenerationError(generationCodes.includes(code as never) ? (code as (typeof generationCodes)[number]) : "UNAVAILABLE");
  }
  const d = data as { requestId?: unknown; sections?: unknown; notes?: unknown; requirements?: unknown; refused?: unknown };
  const parsed = RewriteResponseSchema.safeParse({ requestId: d.requestId, sections: d.sections, notes: d.notes, ...(d.requirements ? { requirements: d.requirements } : {}), ...(d.refused ? { refused: d.refused } : {}) });
  if (!parsed.success || parsed.data.requestId !== requestId) throw new GenerationError("INVALID_OUTPUT");
  return { sections: parsed.data.sections, notes: parsed.data.notes, requirements: parsed.data.requirements, refused: parsed.data.refused };
}

/**
 * Reads every note locally. Notes it fully understands become local edits; the others, plus
 * any local note in the same section, go to the AI once, which rewrites those sections.
 * Returns one outcome per note.
 */
export async function processNotes(
  page: PageSpec,
  notes: StagedNote[],
  ask: typeof requestSectionRewrite,
  signal: AbortSignal,
  brief?: NoteBrief,
  // The size each element is drawn at now (px), when a page is on screen, and the most it can take.
  drawn?: (id: string) => number | null,
  fits?: (id: string) => number | null,
): Promise<{ outcomes: NoteOutcome[]; aiError?: string }> {
  const outcomes: NoteOutcome[] = notes.map((note, i) => ({ n: i + 1, note, by: "none", summary: "", patches: [], scope: [] }));
  const reads = notes.map((note) => interpretAnnotation(page, note.nodeId, note.text));
  const needsAi = (i: number) => { const r = reads[i]; return !r.ok || !r.patches.length || r.skipped.some((x) => x.trim()); };
  // Unclear notes are asked about first (free): they are not sent to the AI to guess.
  outcomes.forEach((o, i) => {
    if (!needsAi(i)) return;
    const ask = clarifyNote(o.note.text, nodeOf(page, o.note.nodeId)?.type ?? "");
    if (ask) { o.by = "ask"; o.ask = ask; o.summary = ask.question; }
  });
  const aiSections = new Set(outcomes.filter((o, i) => needsAi(i) && o.by !== "ask").map((o) => sectionOf(page, o.note.nodeId)?.id).filter(Boolean) as string[]);
  const toAi = outcomes.filter((o) => o.by !== "ask" && aiSections.has(sectionOf(page, o.note.nodeId)?.id ?? ""));
  outcomes.forEach((o, i) => {
    if (toAi.includes(o) || o.by === "ask") return;
    const r = reads[i];
    if (r.ok && r.patches.length) { o.by = "local"; o.patches = r.patches; o.scope = r.scope; o.summary = r.summary.join("、"); }
    else o.summary = r.ok ? "看不懂，換個說法試試" : r.message;
  });
  let aiError: string | undefined;
  if (toAi.length) {
    try {
      // A box selection stages the same words on several elements of one section: each note's
      // scope is all of them, so the server keeps the edit inside the selection.
      const peers = (o: NoteOutcome) => toAi.filter((x) => x.note.text === o.note.text && sectionOf(page, x.note.nodeId)?.id === sectionOf(page, o.note.nodeId)?.id).map((x) => x.note.nodeId);
      const answer = await ask(page, toAi.map((o) => {
        const scope = [...new Set([...(o.note.scope ?? []), ...(peers(o).length > 1 ? peers(o) : [])])].filter((id) => id !== o.note.nodeId);
        return { n: o.n, nodeId: o.note.nodeId, note: (o.note.selection ? `${o.note.text}（選取了這區的${o.note.selection}，一起改）` : o.note.text).slice(0, 300), ...(scope.length ? { scope: scope.slice(0, 40) } : {}) };
      }), signal, brief);
      const refsToIds = compactSite(page);
      for (const o of toAi) {
        const sectionId = sectionOf(page, o.note.nodeId)!.id;
        let section = answer.sections.find((s) => s.id === sectionId);
        // Elements beside the section's container belong inside it (also checked on the server).
        if (section) { section = structuredClone(section); intoContainer(section); }
        const reply = answer.notes.find((x) => x.n === o.n), said = reply?.summary;
        if (reply?.question && reply.options?.length) { o.by = "ask"; o.ask = { question: reply.question, options: reply.options }; o.summary = reply.question; continue; }
        // Operations the server refused, said in plain words (never hidden behind the AI's summary).
        const refusedHere = [...new Set((answer.refused ?? []).filter((r) => r.n === o.n).map((r) => r.reason))];
        if (!section || JSON.stringify(section) === JSON.stringify(sectionOf(page, sectionId))) { o.summary = (said ? `AI 回答「${said}」，但畫面沒有變化` : "AI 沒有改這則") + (refusedHere.length ? `（${refusedHere.join("、")}）` : "") + "。換個說法再試，或用工具列直接調整"; continue; }
        o.by = "ai";
        o.scope = [sectionId];
        o.summary = said ?? "改好了這一區";
        o.expect = { n: o.n, sectionId, ids: (function all(x: PageNode): string[] { return [x.id, ...(x.children ?? []).flatMap(all)]; })(section).slice(1) };
        // Each requirement the AI listed becomes a check on the drawn page where it can be seen there.
        const reqs = (answer.requirements ?? []).filter((r) => r.n === o.n);
        const ids = (refs: string[]) => refs.map((r) => refsToIds.idOf(r)).filter((x): x is string => !!x);
        const imageIds = (refs: string[]) => ids(refs).flatMap((id) => { const n = nodeOf(page, id); return !n ? [] : n.type === "image" ? [id] : (function all(x: PageNode): string[] { return x.type === "image" ? [x.id] : (x.children ?? []).flatMap(all); })(n); });
        const larger = reqs.filter((r) => r.kind === "image_size" && /大|larger|bigger/.test(r.detail)).flatMap((r) => imageIds(r.targets));
        if (larger.length) o.expect.larger = [...new Set(larger)];
        const motionIds = reqs.filter((r) => r.kind === "motion").flatMap((r) => ids(r.targets).flatMap((id) => { const n = (function find(x: PageNode): PageNode | undefined { return x.id === id ? x : x.children?.map(find).find(Boolean); })(section!) ?? nodeOf(page, id); return n?.children?.length && /依序|一個一個|one/i.test(r.detail) ? n.children.map((c) => c.id) : [id]; }));
        if (motionIds.length) o.expect.moving = [...new Set(motionIds)];
        // More room above and below: the section itself must show more space (a smaller ask is not checked here).
        if (reqs.some((r) => r.kind === "spacing" && /(增加|加大|更多|多一點|多一些|拉開|寬鬆|more|increase)/i.test(r.detail) && /上下|上方|下方|區塊|留白|vertical/i.test(r.detail))) o.expect.roomier = [sectionId];
        if (refusedHere.length) o.summary += `；未套用：${refusedHere.join("、")}`;
        if (drawn) section = sizeTowardAsk(sectionOf(page, sectionId)!, section, o.note.text, drawn, fits);
        // An asked-for arrangement becomes the section's explicit layout (above the theme).
        const asked = layoutAsk(o.note.text);
        if (asked) {
          // The lock is the author's, on the section as it is now (not the AI's copy).
          const pin = pinLayout({ ...section, lock: sectionOf(page, sectionId)?.lock }, asked);
          if ("issue" in pin) o.summary += `；但排列沒改：${pin.issue}`;
          else { section = pin.section; o.expect.columns = pin.columns; o.expect.items = (layoutHost(pin.section).children ?? []).map((c) => c.id); }
        }
        // A box selection (the same words on several elements of this section): only the
        // selected elements, and the cards they sit in, may change; the rest stays as it was.
        const batch = toAi.filter((x) => x.note.text === o.note.text && sectionOf(page, x.note.nodeId)?.id === sectionId);
        if (batch.length > 1) {
          const kept = keepOutside(sectionOf(page, sectionId)!, section, batch.map((x) => x.note.nodeId));
          section = kept.section;
          if (kept.reverted) o.summary += "；選取範圍外的元件保留原樣";
        }
        // Asked for and not changed: said, not claimed (size, colour, motion, arrangement).
        let missing = unmet(o.note.text, changedAspects(sectionOf(page, sectionId)!, section));
        // A motion that every asked-for item already had is said as such, not as "not done".
        const had = (id: string) => (function find(x: PageNode): PageNode | undefined { return x.id === id ? x : x.children?.map(find).find(Boolean); })(sectionOf(page, sectionId)!)?.effects.some((e) => /^(fade-in|slide-up|scale-in|blur-in|stagger-reveal)$/.test(e.presetId));
        if (missing.includes("motion") && o.expect.moving?.length && o.expect.moving.every(had)) { missing = missing.filter((a) => a !== "motion"); o.summary += "；動畫原本就有"; }
        if (missing.length) o.summary += `；但${missing.map((a) => aspectLabels[a]).join("、")}沒有改到`;
        const first = toAi.find((x) => sectionOf(page, x.note.nodeId)?.id === sectionId);
        if (first === o) o.patches = [{ operation: "replace-section", targetId: sectionId, payload: { section } }];
        else o.shared = true;
      }
    } catch (e) {
      const code = e instanceof GenerationError ? e.code : "UNAVAILABLE";
      aiError = code === "NOT_CONFIGURED" || code === "UNAVAILABLE" ? "AI 目前未連線，這些註解尚未由 AI 處理" : code === "LIMIT" ? "AI 次數已用完，這些註解尚未處理" : "AI 這次沒有完成註解處理";
      // Without the AI, notes the reader fully understood still work on their own.
      for (const o of toAi) {
        const r = reads[o.n - 1];
        if (r.ok && r.patches.length && !needsAi(o.n - 1)) { o.by = "local"; o.patches = r.patches; o.scope = r.scope; o.summary = r.summary.join("、"); }
        // The AI answered but failed: for a note only it could do, that is the reason (not that the
        // words were unclear). Without AI at all, the local reader's hint stays.
        else o.summary = r.ok || (needsAi(o.n - 1) && !["NOT_CONFIGURED", "UNAVAILABLE"].includes(code)) ? aiError : r.message;
      }
    }
  }
  return { outcomes, aiError };
}

/** Numbered dots over the elements that have notes. */
export function NoteMarkers({ notes, stage, page }: { notes: StagedNote[]; stage: RefObject<HTMLElement | null>; page: PageSpec }) {
  const [spots, setSpots] = useState<{ key: string; n: number; top: number; left: number }[]>([]);
  useLayoutEffect(() => {
    const host = stage.current;
    if (!host) return;
    const place = () => {
      const s = host.getBoundingClientRect();
      setSpots(notes.flatMap((note, i) => {
        const el = host.querySelector<HTMLElement>(`[data-page-id="${note.nodeId}"]`);
        if (!el) return [];
        // Sit at the start of the visible text (a centred heading spans the whole row).
        const range = document.createRange();
        range.selectNodeContents(el);
        const t = el.textContent?.trim() ? range.getBoundingClientRect() : null;
        const r = t && t.width > 0 ? t : el.getBoundingClientRect();
        return [{ key: note.key, n: i + 1, top: Math.max(2, r.top - s.top - 12), left: Math.max(2, r.left - s.left - 14) }];
      }));
    };
    place();
    const scroller = host.querySelector(".preview-scroll") ?? host;
    scroller.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    ro?.observe(host);
    return () => { scroller.removeEventListener("scroll", place); window.removeEventListener("resize", place); ro?.disconnect(); };
  }, [notes, page, stage]);
  return (
    <>
      {spots.map((s) => <span key={s.key} className="note-marker" style={{ top: s.top, left: s.left }} aria-hidden="true">{s.n}</span>)}
    </>
  );
}

/** The list of staged notes, sending, and the summary to apply or cancel. */
/** Where each note stands before applying: ready, partly possible, needs an answer, or not possible. */
const stateOf = (o: NoteOutcome) => o.by === "ask" ? "ask" : o.patches.length || o.shared ? (o.summary.includes("但排列沒改") ? "partial" : "ok") : "none";
const stateText = { ok: "可套用", partial: "部分完成", ask: "要先確認", none: "無法完成" } as const;
export function NoteTray({
  page,
  notes,
  brief,
  onRemove,
  onClear,
  onApply,
  onEdit,
  sendToken,
}: {
  /** Changes when the notes should be sent now (without pressing 送出修改). */
  sendToken?: number;
  page: PageSpec;
  notes: StagedNote[];
  brief?: NoteBrief;
  onRemove: (key: string) => void;
  onClear: () => void;
  /** Applies, then checks the drawn page; resolves false (and nothing stays changed) when it did not come out as asked. */
  onApply: (patches: unknown[], scope: string[], expects: RenderExpect[]) => Promise<boolean>;
  /** Replaces a note's words (after answering a question about it). */
  onEdit?: (key: string, text: string) => void;
}) {
  const [phase, setPhase] = useState<"list" | "working" | "review">("list");
  const [result, setResult] = useState<{ outcomes: NoteOutcome[]; aiError?: string } | null>(null);
  const [error, setError] = useState("");
  const [own, setOwn] = useState<Record<string, string>>({});
  const sent = useRef(sendToken ?? 0);
  useEffect(() => {
    if (!sendToken || sendToken === sent.current || phase !== "list" || !notes.length) return;
    sent.current = sendToken;
    void send();
  });
  if (!notes.length && phase === "list") return null;
  // Answering a question: the note gets the clearer words and goes back to the list to send again.
  const answer = (key: string, text: string) => {
    if (!text.trim() || !onEdit) return;
    onEdit(key, text.trim().slice(0, 300));
    setPhase("list");
    setResult(null);
    setOwn({});
  };
  const usable = result?.outcomes.filter((o) => o.patches.length || o.shared) ?? [];
  const send = async () => {
    setPhase("working");
    setError("");
    const controller = new AbortController();
    const out = await processNotes(page, notes, requestSectionRewrite, controller.signal, brief, (id) => {
      // Sizes are written for a 1440px page and drawn smaller on a narrower one (clamp with cqi),
      // so the drawn size is turned back into its 1440px equivalent before comparing.
      const el = document.querySelector<HTMLElement>(`.rendered-page [data-page-id="${CSS.escape(id)}"]`);
      const px = el ? parseFloat(getComputedStyle(el).fontSize) : NaN;
      const width = el?.closest(".rendered-page")?.getBoundingClientRect().width ?? 1440;
      return px > 0 ? px * Math.max(1, 1440 / Math.max(320, width)) : null;
    }, (id) => {
      // The largest size (1440px equivalent) at which the element's longest phrase still fits its width.
      const el = document.querySelector<HTMLElement>(`.rendered-page [data-page-id="${CSS.escape(id)}"]`);
      if (!el) return null;
      const longest = Math.max(...(el.textContent ?? "").split(/[，,。、！？；：\s]+/).map((p) => p.length));
      const width = el.closest(".rendered-page")?.getBoundingClientRect().width ?? 1440;
      return longest > 0 ? (el.getBoundingClientRect().width / (longest + 1.2)) * Math.max(1, 1440 / Math.max(320, width)) : null;
    });
    setResult(out);
    setPhase("review");
  };
  const apply = async () => {
    const patches = usable.flatMap((o) => o.patches), scope = [...new Set(usable.flatMap((o) => o.scope))];
    if (!patches.length) return;
    setError("");
    if (!(await onApply(patches, scope, usable.flatMap((o) => (o.expect ? [o.expect] : []))))) { setError("這些修改沒有照說的出現在畫面上，已復原"); return; }
    setPhase("list");
    setResult(null);
    onClear();
  };
  return (
    <section className="note-tray" aria-label="待送出的修改">
      <header>
        <strong>{phase === "review" ? "修改結果" : "待送出的修改"}</strong>
        <small>{phase === "review" ? `可以改 ${usable.length} / ${notes.length} 則` + (result?.outcomes.some((o) => o.by === "ask") ? `，${result.outcomes.filter((o) => o.by === "ask").length} 則要先確認` : "") : `${notes.length} 則`}</small>
      </header>
      <ol>
        {(phase === "review" && result ? result.outcomes : notes.map((note, i): NoteOutcome => ({ n: i + 1, note, by: "none", summary: "", patches: [], scope: [] }))).map((o) => (
          <li key={o.note.key} className={phase === "review" ? "is-" + (o.by === "ask" ? "ask" : o.patches.length || o.shared ? o.by : "none") : undefined}>
            <span className="note-no">{o.n}</span>
            <span className="note-body">
              <small>{noteLabel(page, o.note.nodeId)}：{o.note.text}</small>
              {phase === "review" && o.by !== "ask" && <span className="note-result">{o.patches.length || o.shared ? (o.by === "ai" ? "AI：" : "") + o.summary : o.summary}</span>}
              {phase === "review" && o.by === "ask" && o.ask && (
                <span className="note-ask" role="group" aria-label={`第 ${o.n} 則：${o.ask.question}`}>
                  <span className="note-result">{o.ask.question}</span>
                  <span className="note-ask-options">
                    {o.ask.options.map((opt) => <button key={opt} type="button" onClick={() => answer(o.note.key, opt)}>{opt}</button>)}
                  </span>
                  <span className="note-ask-own">
                    <input aria-label={`第 ${o.n} 則自己寫`} placeholder="或自己寫清楚一點" maxLength={300} value={own[o.note.key] ?? ""} onChange={(e) => setOwn((v) => ({ ...v, [o.note.key]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") answer(o.note.key, own[o.note.key] ?? ""); }} />
                    <button type="button" disabled={!(own[o.note.key] ?? "").trim()} onClick={() => answer(o.note.key, own[o.note.key] ?? "")}>用這句</button>
                  </span>
                </span>
              )}
            </span>
            {phase === "review" && <small className={"note-state is-" + stateOf(o)}>{stateText[stateOf(o)]}</small>}
            {phase === "list" && <button type="button" className="note-remove" aria-label={`刪除第 ${o.n} 則註解`} onClick={() => onRemove(o.note.key)}><svg className="x-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>}
          </li>
        ))}
      </ol>
      {result?.aiError && phase === "review" && <p className="note-tray-msg" role="status">{result.aiError}</p>}
      {error && <p className="note-tray-msg bad" role="alert">{error}</p>}
      <footer>
        {phase === "review" ? (
          <>
            <button type="button" onClick={() => { setPhase("list"); setResult(null); }}>回去修改</button>
            <button type="button" className="primary" disabled={!usable.length} onClick={() => void apply()}>套用 {usable.length} 則</button>
          </>
        ) : (
          <>
            <button type="button" disabled={phase === "working"} onClick={onClear}>全部清除</button>
            <button type="button" className="primary" disabled={phase === "working"} onClick={() => void send()}>{phase === "working" ? "處理中…" : "送出修改"}</button>
          </>
        )}
      </footer>
    </section>
  );
}
