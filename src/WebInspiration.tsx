import { designSystemLines } from "./designSystem";
import { useEffect, useState } from "react";
import { readStudy, shrinkJpeg, storeStudy } from "./studyStore";
import { hintsFromLooks, lookOfImage, type Look } from "./screenshotLook";
import { post as freePost, token as freeToken } from "./pictureSearch";
import { aiPost } from "./aiRequest";
import { GenerationError } from "./generation";
import {
  hintsFrom, inspirationDimensionLabels, inspirationDimensions, pickBoard, qualityDimensions, qualityLabels,
  choicesOf, cuesFromMotion, observedLines, type MotionObserved, type StyleObserved, type CaseAnalysis, type CaseChoice, type InspirationBoard, type FoundCase, type InspirationDimension, type InspirationHints, type InspirationQuery,
} from "./inspiration";
import { classifyEvidence, designSources, evidenceLabels, sourceOf, type EvidenceType } from "./designSources";
import { facetDimensions } from "./motionFacets";
import { interactionGap, matchInteraction, type InteractionBrief } from "./interactionMatch";

// 上網找靈感: real web search (only addresses the search tool cited) in several languages and across
// industries, ranked by evidence and the author's preferred sources; gallery entries and case
// studies are followed to the real site; desktop and phone screenshots (robots.txt respected) are
// analysed for relevance, design quality and reusable principles. The author can like, exclude,
// keep some dimensions only, and paste their own links. Screenshots stay in this panel's memory;
// only what they teach (settings, principles, site names) goes into the brief.

type Shot = { url: string; jpeg?: string; phone?: string; skipped?: string; evidence?: EvidenceType; capturedUrl?: string; motion?: MotionObserved; style?: StyleObserved };
type Board = { cases: FoundCase[]; shots: Shot[]; analyses: CaseAnalysis[]; looks?: Look[] };
type Gallery = "muuuuu" | "awwwards" | "io3000" | "responsive-jp";
type Found = { source: Gallery; title: string; caseUrl: string; originalUrl: string | null; date?: string };
type Discovery = { cases: Found[]; sources: { source: Gallery; status: "ok" | "robots" | "unreachable" | "changed" | "empty"; listing: string; found: number }[] };
const galleryNames: Record<Gallery, string> = { muuuuu: "MUUUUU", awwwards: "Awwwards", io3000: "I/O 3000", "responsive-jp": "Responsive Web Design JP" };
const galleryStatus = { ok: "已讀取", robots: "網站不允許讀取", unreachable: "連不上", changed: "頁面格式變了，讀不到案例", empty: "沒有案例" } as const;
const cueWords: Record<string, string> = { "sticky-nav": "固定導覽列", "reveal-on-scroll": "捲動時逐一出現", marquee: "持續循環的動態", "hover-zoom": "滑過圖片放大", carousel: "輪播", parallax: "捲動視差" };
const SeenMotion = ({ m }: { m?: MotionObserved }) => { const c = cuesFromMotion(m); return c.length ? <p className="web-inspiration-motion">實際捲動與滑過時看到：{c.map((x) => cueWords[x]).join("、")}</p> : null; };
// What the page's own styles say, as the same role, name, #hex and use lines a direction shows.
const SeenStyle = ({ st }: { st?: StyleObserved }) => { const lines = designSystemLines(st); return lines.length ? <p className="web-inspiration-motion">從網頁讀到的設計：{lines.map((x) => x.replace(/(頁面背景|標題與內文|按鈕與重點)$/, "")).join("；")}</p> : null; };
const lookWords = { light: "淺色", dark: "深色", mono: "單色", duo: "雙色", multi: "多色", airy: "大量留白", balanced: "留白適中", dense: "緊湊" } as const;

const words: Record<string, string> = {
  "split-image-right": "左文右圖", "split-image-left": "左圖右文", "full-bleed-hero": "滿版首屏", "type-led": "大字主導", "grid-index": "格狀索引",
  "editorial-column": "雜誌窄欄", "centered-stack": "置中堆疊", photo: "照片", headline: "標題", product: "商品", pattern: "圖樣", number: "數字",
  serif: "襯線字", sans: "黑體", mono: "等寬字", mixed: "混搭字體", modest: "字級克制", large: "大字", huge: "超大字",
  airy: "大量留白", balanced: "留白適中", dense: "緊湊", duo: "雙色", multi: "多色", light: "淺色", dark: "深色",
  wide: "寬幅圖", landscape: "橫幅圖", square: "方形圖", portrait: "直幅圖",
};
const failText = (e: unknown) => {
  const code = e instanceof GenerationError ? e.code : "UNAVAILABLE";
  return code === "NOT_CONFIGURED" ? "AI 尚未開啟，請先用擁有者帳號登入" : code === "LIMIT" ? "本輪 AI 次數或預算已用完" : code === "BUSY" ? "AI 正在處理別的要求，請稍候" : "這次沒找到，請稍後再試";
};
const skipText: Record<string, string> = { robots: "網站不允許 AI 擷取", unreachable: "打不開", blank: "畫面空白", unsafe: "網址不安全", timeout: "太久沒回應" };

/** Words for what the board teaches, for the author to read before generating. */
export function describeHints(h: InspirationHints) {
  return [h.composition, h.focal && words[h.focal] + "先抓眼", h.typeFamily, h.typeScale, h.space, h.colorMode && words[h.colorMode] + "配色", h.lightness, h.imageRatio]
    .filter((x): x is string => !!x).map((x) => words[x] ?? x);
}
const crawlable = designSources.filter((s) => s.access === "crawl" && s.kind !== "article");

export function WebInspiration({ query, aiReady, hints, onHints, saved, onBoard, words: siteWords }: {
  query: InspirationQuery;
  aiReady: boolean;
  hints?: InspirationHints;
  onHints(hints: InspirationHints | undefined): void;
  /** The board kept with the project (screenshots in the study store). */
  saved?: InspirationBoard;
  onBoard?(board: InspirationBoard | undefined): void;
  /** The site's own words (name, note) for finding cases in the right category. */
  words?: string;
}) {
  const [step, setStep] = useState<"" | "discover" | "search" | "capture" | "analyse">("");
  const [note, setNote] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [found, setFound] = useState<Board | null>(null);
  const [choices, setChoices] = useState<Record<number, CaseChoice>>({});
  const [focus, setFocus] = useState<InspirationDimension[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [pasted, setPasted] = useState<string[]>([]);
  const [draftUrl, setDraftUrl] = useState("");
  const [interaction, setInteraction] = useState<{ url: string; brief: InteractionBrief } | null>(null);
  // Free path (no AI): cases from design galleries, picked by the author, then captured and measured.
  const [galleries, setGalleries] = useState<Gallery[]>(["muuuuu", "awwwards", "io3000"]);
  const [discovered, setDiscovered] = useState<Discovery | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // Reopen the kept board: its screenshots come back from the study store.
  useEffect(() => {
    if (!saved) return;
    let live = true;
    void (async () => {
      const shots: Shot[] = await Promise.all(saved.shots.map(async (x) => ({
        url: x.url, evidence: x.evidence, capturedUrl: x.capturedUrl, skipped: x.skipped, motion: x.motion, style: x.style,
        jpeg: x.shot ? (await readStudy(x.shot).catch(() => null)) ?? undefined : undefined,
        phone: x.phone ? (await readStudy(x.phone).catch(() => null)) ?? undefined : undefined,
      })));
      if (!live) return;
      setFound({ cases: saved.cases, shots, analyses: saved.analyses, looks: saved.looks });
      setChoices(choicesOf(saved));
      setKeywords(saved.keywords);
      const lost = saved.shots.filter((x, i) => x.shot && !shots[i].jpeg).length;
      if (lost) setNote(`${lost} 張畫面讀不到了，分析結果仍保留`);
    })();
    return () => { live = false; };
    // Opened once per panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const keep = async (b: Board, c: Record<number, CaseChoice>, words: string[], refs?: { shot?: string; phone?: string }[]) => {
    if (!onBoard) return;
    const at = new Date().toISOString();
    onBoard({
      id: saved?.id ?? crypto.randomUUID(), keywords: words.slice(0, 10), cases: b.cases.slice(0, 8),
      shots: b.shots.slice(0, 8).map((x, i) => ({ url: x.url, ...(refs?.[i]?.shot ? { shot: refs[i].shot } : saved?.shots[i]?.shot ? { shot: saved.shots[i].shot } : {}), ...(refs?.[i]?.phone ? { phone: refs[i].phone } : saved?.shots[i]?.phone ? { phone: saved.shots[i].phone } : {}), ...(x.skipped ? { skipped: x.skipped as never } : {}), ...(x.evidence ? { evidence: x.evidence } : {}), ...(x.capturedUrl ? { capturedUrl: x.capturedUrl } : {}), ...(x.motion ? { motion: x.motion } : {}), ...(x.style ? { style: x.style } : {}) })),
      analyses: b.analyses.slice(0, 8),
      ...(b.looks?.length ? { looks: b.looks.slice(0, 8) } : {}),
      choices: Object.fromEntries(Object.entries(c).filter(([k]) => Number(k) >= 1 && Number(k) <= 8)),
      createdAt: saved?.createdAt ?? at, updatedAt: at,
    });
  };
  /** Stores the screenshots in the study store (shrunk, metadata dropped); a failed one is just not kept. */
  const storeShots = async (shots: Shot[]) => {
    const one = async (d?: string) => { if (!d) return undefined; try { return await storeStudy(await shrinkJpeg(d, 1280, 0.72)); } catch { return undefined; } };
    const out: { shot?: string; phone?: string }[] = [];
    for (const x of shots) out.push({ shot: await one(x.jpeg), phone: await one(x.phone) });
    return out;
  };
  const ready = !!(query.purpose && (query.mood || query.audience));
  const fullQuery: InspirationQuery = { ...query, ...(focus.length ? { focus } : {}), ...(sources.length ? { sources } : {}) };

  const apply = (b: Board, c: Record<number, CaseChoice>) => {
    const board = pickBoard(b.analyses, c);
    const hosts = Object.fromEntries(b.cases.map((x, i) => [i + 1, x.host]));
    // Cases the AI did not analyse still teach what their pixels show (light, colours, space).
    const measured = (b.looks ?? []).filter((l) => !b.analyses.some((a) => a.n === l.n));
    const fromLooks = measured.length ? hintsFromLooks(measured, c) : {};
    const used = measured.filter((l) => !c[l.n]?.exclude).map((l) => hosts[l.n]).filter(Boolean);
    const ai = board.length ? hintsFrom(board, c, hosts) : undefined;
    // Motion actually seen on the studied sites (scrolled and hovered while capturing).
    const seen = [...new Set(b.shots.flatMap((x, i) => (choices[i + 1]?.exclude ? [] : cuesFromMotion(x.motion))))];
    const interaction = [...new Set([...(ai?.interaction ?? []), ...seen])].slice(0, 3);
    // Colours and type read from the rendered pages (not from the screenshot, not by AI).
    const read = observedLines(b.shots, hosts, (n) => !!c[n]?.exclude);
    const merged = ai || Object.keys(fromLooks).length || seen.length || read.length ? { ...fromLooks, ...(ai ?? {}), ...(interaction.length ? { interaction } : {}), ...(read.length ? { observed: read } : {}), ...(used.length || ai?.sources ? { sources: [...(ai?.sources ?? []), ...used].slice(0, 5) } : {}) } : undefined;
    onHints(merged);
  };
  const choose = (n: number, patch: CaseChoice) => {
    const next = { ...choices, [n]: { ...choices[n], ...patch } };
    setChoices(next);
    if (found) { apply(found, next); void keep(found, next, keywords); }
  };
  // Capture and analyse a list of cases (found by search or pasted by the author).
  let keywordsNow: string[] = [];
  const study = async (cases: FoundCase[], words: string[] = [], withAi = true) => {
    keywordsNow = words;
    setStep("capture");
    // Screenshots are free (no AI): this machine's browser, or Cloudflare Browser Run in production.
    const c = await freePost<{ shots: Shot[] }>("/api/generation/inspiration/capture", { urls: cases.slice(0, 6).map((x) => x.workUrl ?? x.url) }, await freeToken());
    const images = c.shots.flatMap((x, i) => x.jpeg ? [{ n: i + 1, view: "desktop" as const, jpeg: x.jpeg }, ...(x.phone ? [{ n: i + 1, view: "phone" as const, jpeg: x.phone }] : [])] : []).slice(0, 8);
    if (!images.length) { setNote("選的網站都打不開或不允許擷取：" + [...new Set(c.shots.map((x) => skipText[x.skipped ?? ""] ?? x.skipped))].join("、")); return; }
    // Stage 4 without AI: what each desktop screenshot's pixels show.
    const looks = (await Promise.all(c.shots.map((x, i) => (x.jpeg ? lookOfImage(i + 1, x.jpeg) : Promise.resolve(null))))).filter((l): l is Look => !!l);
    let analyses: CaseAnalysis[] = [];
    if (withAi && aiReady) {
      setStep("analyse");
      const observed = c.shots.flatMap((x, i) => { const cues = cuesFromMotion(x.motion); return x.jpeg && cues.length ? [{ n: i + 1, cues }] : []; });
      try { analyses = (await aiPost<{ cases: CaseAnalysis[] }>("/api/generation/inspiration/analyse", { requestId: crypto.randomUUID(), owner: fullQuery, images, ...(observed.length ? { observed } : {}) })).cases; }
      catch (e) { setNote(failText(e) + "；先用畫面量到的顏色與留白"); }
    }
    const marked = cases.map((x, i) => ({ ...x, stages: { discovered: true, original: x.evidence === "work-site" || !!x.workUrl || !!c.shots[i]?.capturedUrl, captured: !!c.shots[i]?.jpeg, analysed: analyses.some((a) => a.n === i + 1) || looks.some((l) => l.n === i + 1) } }));
    const b = { cases: marked, shots: c.shots, analyses, looks };
    setFound(b); setChoices({});
    apply(b, {});
    void storeShots(c.shots).then((refs) => keep(b, {}, keywordsNow, refs));
    const skipped = c.shots.filter((x) => x.skipped).length;
    setNote((n) => (n ? n + "。" : "") + `擷取 ${c.shots.length - skipped} 個網站${skipped ? `（${skipped} 個${[...new Set(c.shots.filter((x) => x.skipped).map((x) => skipText[x.skipped!] ?? x.skipped))].join("、")}）` : ""}`);
  };
  const run = async () => {
    setNote(""); setFound(null); setChoices({}); setKeywords([]);
    try {
      setStep("search");
      const s = await aiPost<{ keywords: string[]; cases: FoundCase[] }>("/api/generation/inspiration/search", { requestId: crypto.randomUUID(), query: fullQuery, seen: [] });
      setKeywords(s.keywords);
      const mine = pasted.map((url) => ({ url, title: new URL(url).hostname, why: "你貼上的網址", host: new URL(url).hostname, evidence: classifyEvidence(url) }));
      if (!s.cases.length && !mine.length) { setNote("搜尋沒有找到夠好的網站，換個描述再試一次"); return; }
      await study([...mine, ...s.cases].slice(0, 6), s.keywords);
    } catch (e) {
      setNote(failText(e));
    } finally {
      setStep("");
    }
  };
  const studyPasted = async (withAi: boolean) => {
    setNote(""); setFound(null);
    try { await study(pasted.map((url) => ({ url, title: new URL(url).hostname, why: "你貼上的網址", host: new URL(url).hostname, evidence: classifyEvidence(url) })), [], withAi); }
    catch (e) { setNote(failText(e)); }
    finally { setStep(""); }
  };
  const discover = async () => {
    setNote(""); setStep("discover");
    try {
      const words = [siteWords, query.purpose, query.mood, query.note].filter(Boolean).join(" ").slice(0, 60) || "website";
      const d = await freePost<Discovery>("/api/generation/inspiration/discover", { words, sources: galleries }, await freeToken());
      setDiscovered(d);
      setPicked(d.cases.filter((x) => x.originalUrl).slice(0, 3).map((x) => x.caseUrl));
      if (!d.cases.length) setNote("設計網站這次沒有可用的案例");
    } catch (e) { setNote(failText(e)); }
    finally { setStep(""); }
  };
  const studyPicked = async (withAi: boolean) => {
    if (!discovered) return;
    const chosen = discovered.cases.filter((x) => picked.includes(x.caseUrl)).slice(0, 6);
    setNote(""); setFound(null);
    try {
      await study(chosen.map((x) => {
        const real = x.originalUrl ?? x.caseUrl;
        return { url: x.caseUrl, workUrl: x.originalUrl ?? undefined, title: x.title, why: `${galleryNames[x.source]} 收錄`, host: new URL(real).hostname, evidence: x.originalUrl ? "work-site" as const : "gallery-entry" as const, sourceId: x.source };
      }), [], withAi);
    } catch (e) { setNote(failText(e)); }
    finally { setStep(""); }
  };
  const addPasted = () => {
    let u: URL;
    try { u = new URL(draftUrl.trim()); } catch { setNote("請貼上完整網址（https:// 開頭）"); return; }
    if (u.protocol !== "https:") { setNote("只接受 https 網址"); return; }
    const src = sourceOf(u.toString());
    setDraftUrl("");
    // Interaction demos whose site bars AI agents are not captured: the author describes the effect.
    if (classifyEvidence(u.toString()) === "interaction-demo") { setInteraction({ url: u.toString(), brief: { target: "image", trigger: "hover", expression: "mask", purpose: "attention" } }); return; }
    if (src?.access === "link-only") setNote(`${src.name}：${src.accessNote}；仍會加入，但只有網站允許時才擷取`);
    setPasted((p) => [...new Set([...p, u.toString()])].slice(0, 4));
  };
  const board = found ? pickBoard(found.analyses, choices) : [];
  const excluded = found ? found.analyses.filter((a) => choices[a.n]?.exclude) : [];
  const shown = [...board, ...excluded];
  const measuredOnly = found ? (found.looks ?? []).filter((l) => !found.analyses.some((a) => a.n === l.n)) : [];
  const busy = step !== "";

  return (
    <section className="web-inspiration" aria-label="上網找靈感">
      <div className="brief-reference-head">
        <strong>上網找靈感</strong>
        <small>從設計網站找真實案例，打開原始網站擷取桌面與手機畫面，量出顏色與留白；不用 AI。也可以讓 AI 搜尋與分析。</small>
      </div>
      <div className="web-inspiration-discover" role="group" aria-label="從設計網站找案例">
        <div className="brief-ask-chips" role="group" aria-label="設計網站">
          {(["muuuuu", "awwwards", "io3000", "responsive-jp"] as const).map((g) => (
            <button key={g} type="button" aria-pressed={galleries.includes(g)} onClick={() => setGalleries((x) => x.includes(g) ? (x.length > 1 ? x.filter((y) => y !== g) : x) : [...x, g])}>{galleryNames[g]}</button>
          ))}
        </div>
        <button type="button" disabled={busy || !ready} onClick={() => void discover()}>{step === "discover" ? "找案例中…" : discovered ? "再找一次" : "找案例"}</button>
        {discovered && (
          <>
            <ul className="web-inspiration-stages" aria-label="各設計網站的情況">
              {discovered.sources.map((x) => <li key={x.source}>{galleryNames[x.source]}：{galleryStatus[x.status]}{x.status === "ok" ? `，${x.found} 個案例` : x.status !== "empty" && aiReady ? "；可以改用下方的「AI 搜尋與分析」，從公開搜尋結果找它的案例" : x.status !== "empty" ? "；其他來源照常可用，也可以直接貼上網址" : ""}</li>)}
            </ul>
            {discovered.cases.length > 0 && (
              <ul className="web-inspiration-found" aria-label="找到的案例">
                {discovered.cases.slice(0, 12).map((x) => (
                  <li key={x.caseUrl}>
                    <label>
                      <input type="checkbox" checked={picked.includes(x.caseUrl)} disabled={!picked.includes(x.caseUrl) && picked.length >= 6} onChange={() => setPicked((p) => p.includes(x.caseUrl) ? p.filter((y) => y !== x.caseUrl) : [...p, x.caseUrl].slice(0, 6))} />
                      <span>{x.title}</span>
                    </label>
                    <small>
                      <a href={x.caseUrl} target="_blank" rel="noopener noreferrer">{galleryNames[x.source]}</a>
                      {" → "}{x.originalUrl ? <a href={x.originalUrl} target="_blank" rel="noopener noreferrer">{new URL(x.originalUrl).hostname}</a> : "沒有原始網址"}
                    </small>
                  </li>
                ))}
              </ul>
            )}
            {picked.length > 0 && (
              <div className="web-inspiration-actions">
                <button type="button" disabled={busy} onClick={() => void studyPicked(false)}>擷取畫面並量測（{picked.length} 個，不用 AI）</button>
                {aiReady && <button type="button" disabled={busy} onClick={() => void studyPicked(true)}>擷取並用 AI 分析（1 次 AI）</button>}
              </div>
            )}
          </>
        )}
      </div>
      {aiReady && <>
      <strong className="web-inspiration-sub">AI 搜尋與分析</strong>
      <div className="brief-ask-chips" role="group" aria-label="想學的面向">
        {inspirationDimensions.map((d) => (
          <button key={d} type="button" aria-pressed={focus.includes(d)} onClick={() => setFocus((f) => f.includes(d) ? f.filter((x) => x !== d) : [...f, d].slice(-4))}>{inspirationDimensionLabels[d]}</button>
        ))}
      </div>
      <div className="brief-ask-chips" role="group" aria-label="偏好的設計來源">
        {crawlable.map((s) => (
          <button key={s.id} type="button" aria-pressed={sources.includes(s.id)} onClick={() => setSources((x) => x.includes(s.id) ? x.filter((y) => y !== s.id) : [...x, s.id])}>{s.name}</button>
        ))}
      </div>
      </>}
      <form className="web-inspiration-paste" onSubmit={(e) => { e.preventDefault(); addPasted(); }}>
        <input type="url" aria-label="貼上網站、CodePen 或作品網址" placeholder="貼上網站、CodePen 或作品網址" value={draftUrl} onChange={(e) => setDraftUrl(e.target.value)} />
        <button type="submit">加入</button>
      </form>
      {pasted.length > 0 && (
        <ul className="web-inspiration-pasted" aria-label="你貼上的網址">
          {pasted.map((u) => <li key={u}><span>{u}</span><small>{evidenceLabels[classifyEvidence(u)]}</small><button type="button" aria-label={"移除 " + u} onClick={() => setPasted((p) => p.filter((x) => x !== u))}>×</button></li>)}
        </ul>
      )}
      {interaction && (
        <div className="web-inspiration-interaction" role="group" aria-label="描述這個互動">
          <p>這個平台不允許 AI 代理擷取。請描述你想參考的互動，會先從現有動畫找出相近的效果：</p>
          {(["target", "trigger", "expression", "purpose"] as const).map((d) => (
            <label key={d}>{facetDimensions[d].label}
              <select value={interaction.brief[d]} onChange={(e) => setInteraction({ ...interaction, brief: { ...interaction.brief, [d]: e.target.value } })}>
                {Object.entries(facetDimensions[d].values).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          ))}
          <ul aria-label="相近的現有動畫">
            {matchInteraction(interaction.brief).map((m) => <li key={m.id}><strong>{m.name}</strong><small>{m.touch}；減少動態時：{m.reduced}</small></li>)}
          </ul>
          {interactionGap(interaction.brief) && <p className="web-inspiration-gap">{interactionGap(interaction.brief)}</p>}
          <small>來源：<a href={interaction.url} target="_blank" rel="noopener noreferrer">{interaction.url}</a>（只記錄網址與你的描述，不複製或執行它的程式碼）</small>
          <button type="button" className="brief-clear" onClick={() => setInteraction(null)}>關閉</button>
        </div>
      )}
      <div className="web-inspiration-actions">
        {aiReady && <button type="button" className="web-inspiration-go" disabled={!ready || busy} onClick={() => void run()}>
          {step === "search" ? "搜尋中…" : step === "capture" ? "擷取畫面中…" : step === "analyse" ? "分析中…" : found ? "重新搜尋" : "上網找靈感"}
        </button>}
        {pasted.length > 0 && <button type="button" disabled={busy} onClick={() => void studyPasted(aiReady)}>{aiReady ? "只分析我貼的網址（1 次 AI）" : "擷取並量測我貼的網址（不用 AI）"}</button>}
      </div>
      {aiReady && !ready && <small className="brief-reference-privacy">先選好用途和感覺，搜尋才找得準</small>}
      {keywords.length > 0 && <p className="web-inspiration-keywords">搜尋：{keywords.join("、")}</p>}
      {note && <p className="brief-reference-msg" role="status">{note}</p>}
      {(shown.length > 0 || measuredOnly.length > 0) && found && (
        <ul className="web-inspiration-board" aria-label="靈感板">
          {measuredOnly.map((l) => {
            const c = found.cases[l.n - 1], shot = found.shots[l.n - 1], mine = choices[l.n] ?? {};
            const real = shot?.capturedUrl ?? c?.workUrl ?? c?.url;
            return (
              <li key={"m" + l.n} className={mine.exclude ? "excluded" : mine.like ? "liked" : ""}>
                <div className="web-inspiration-shots">
                  {shot?.jpeg && <img src={shot.jpeg} alt={`${c?.title ?? "網站"} 的桌面畫面`} loading="lazy" />}
                  {shot?.phone && <img className="phone" src={shot.phone} alt={`${c?.title ?? "網站"} 的手機畫面`} loading="lazy" />}
                </div>
                <div>
                  <a href={real} target="_blank" rel="noopener noreferrer">{c?.title}</a>
                  <small>{evidenceLabels[shot?.evidence ?? c?.evidence ?? "work-site"]}・{real && new URL(real).hostname}</small>
                  {real !== c?.url && c?.url && <small>發現於 <a href={c.url} target="_blank" rel="noopener noreferrer">{new URL(c.url).hostname}</a></small>}
                  <ol className="web-inspiration-stage-list" aria-label={`${c?.title} 的進度`}>
                    <li data-done="">發現</li>
                    <li data-done={c?.stages?.original ? "" : undefined}>原始網址</li>
                    <li data-done={shot?.jpeg ? "" : undefined}>畫面</li>
                    <li data-done="">量測</li>
                  </ol>
                  <SeenMotion m={shot?.motion} />
                  <SeenStyle st={shot?.style} />
                  <p className="web-inspiration-tags">{[lookWords[l.lightness], lookWords[l.colorMode], lookWords[l.space]].join("・")}（由畫面量出，未經 AI）</p>
                  <span className="web-inspiration-palette" aria-label="主要顏色">{l.palette.map((p) => <i key={p} style={{ background: p }} title={p} />)}</span>
                  <div className="brief-ask-chips" role="group" aria-label={`${c?.title} 的選擇`}>
                    <button type="button" aria-pressed={!!mine.like} onClick={() => choose(l.n, { like: !mine.like, exclude: false })}>喜歡</button>
                    <button type="button" aria-pressed={!!mine.exclude} onClick={() => choose(l.n, { exclude: !mine.exclude, like: false })}>排除</button>
                  </div>
                </div>
              </li>
            );
          })}
          {shown.map((a) => {
            const c = found.cases[a.n - 1], shot = found.shots[a.n - 1], mine = choices[a.n] ?? {};
            const dims = mine.dims ?? [];
            const real = shot?.capturedUrl ?? c?.workUrl ?? c?.url;
            return (
              <li key={a.n} className={mine.exclude ? "excluded" : mine.like ? "liked" : ""}>
                <div className="web-inspiration-shots">
                  {shot?.jpeg && <img src={shot.jpeg} alt={`${c?.title ?? "網站"} 的桌面畫面`} loading="lazy" />}
                  {shot?.phone && <img className="phone" src={shot.phone} alt={`${c?.title ?? "網站"} 的手機畫面`} loading="lazy" />}
                </div>
                <div>
                  <a href={real} target="_blank" rel="noopener noreferrer">{c?.title}</a>
                  <small>{evidenceLabels[shot?.evidence ?? c?.evidence ?? "work-site"]}・{real && new URL(real).hostname}{c?.angle === "cross-industry" ? "・跨產業" : ""}・相關度 {a.relevance}/3</small>
                  {real !== c?.url && <small>發現於 <a href={c?.url} target="_blank" rel="noopener noreferrer">{c && new URL(c.url).hostname}</a></small>}
                  <p>{a.pattern}</p>
                  <SeenMotion m={shot?.motion} />
                  <SeenStyle st={shot?.style} />
                  <p className="web-inspiration-tags">{[a.composition, a.typeFamily, a.space, a.imageRatio].map((x) => words[x] ?? x).join("・")}</p>
                  {a.quality && (
                    <details className="web-inspiration-quality">
                      <summary>設計品質（AI 主觀評分，只用來篩選）</summary>
                      <ul>{qualityDimensions.map((d) => <li key={d}>{qualityLabels[d]} {a.quality![d]}/5</li>)}</ul>
                    </details>
                  )}
                  {a.principles && a.principles.length > 0 && (
                    <ul className="web-inspiration-principles" aria-label={`從 ${c?.title} 學到的原則`}>
                      {a.principles.map((p, i) => (
                        <li key={i}>
                          <strong>{p.text}</strong>
                          <small>{p.why}</small>
                          <small>適用：{p.when}；不適用：{p.whenNot}</small>
                          <small>{p.param ? `對應設定：${p.param.kind} = ${p.param.value}` : "目前的版面還無法表達這個手法"}</small>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="brief-ask-chips" role="group" aria-label={`${c?.title} 的選擇`}>
                    <button type="button" aria-pressed={!!mine.like} onClick={() => choose(a.n, { like: !mine.like, exclude: false })}>喜歡</button>
                    <button type="button" aria-pressed={!!mine.exclude} onClick={() => choose(a.n, { exclude: !mine.exclude, like: false })}>排除</button>
                  </div>
                  {!mine.exclude && (
                    <div className="brief-ask-chips" role="group" aria-label={`只參考 ${c?.title} 的`}>
                      {inspirationDimensions.map((d: InspirationDimension) => (
                        <button key={d} type="button" aria-pressed={dims.includes(d)} onClick={() => choose(a.n, { dims: dims.includes(d) ? dims.filter((x) => x !== d) : [...dims, d] })}>{inspirationDimensionLabels[d]}</button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {hints && (
        <p className="web-inspiration-learned" role="status">
          生成時會參考：{describeHints(hints).join("、") || "整體感覺"}
          {hints.params && hints.params.length > 0 && `；設定：${hints.params.map((p) => `${p.kind}=${p.value}`).join("、")}`}
          <button type="button" className="brief-clear" onClick={() => { onHints(undefined); onBoard?.(undefined); setFound(null); setChoices({}); setNote(""); }}>不用了</button>
        </p>
      )}
    </section>
  );
}
