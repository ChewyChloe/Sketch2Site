import { useState } from "react";
import { aiPost } from "./aiRequest";
import { GenerationError } from "./generation";
import {
  hintsFrom, inspirationDimensionLabels, inspirationDimensions, pickBoard,
  type CaseAnalysis, type CaseChoice, type FoundCase, type InspirationDimension, type InspirationHints, type InspirationQuery,
} from "./inspiration";

// 上網找靈感: real web search (only addresses the search tool cited), real screenshots (robots.txt
// respected), and an analysis of those screenshots. The 3 to 5 most relevant become a board the
// author can like, exclude, or use for some aspects only. Screenshots stay in this panel's
// memory; only what they teach (fixed choices and the site names) goes into the brief.

type Shot = { url: string; jpeg?: string; skipped?: string };
type Board = { cases: FoundCase[]; shots: Shot[]; analyses: CaseAnalysis[] };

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

/** Words for what the board teaches, for the author to read before generating. */
export function describeHints(h: InspirationHints) {
  return [h.composition, h.focal && words[h.focal] + "先抓眼", h.typeFamily, h.typeScale, h.space, h.colorMode && words[h.colorMode] + "配色", h.lightness, h.imageRatio]
    .filter((x): x is string => !!x).map((x) => words[x] ?? x);
}

export function WebInspiration({ query, aiReady, hints, onHints }: {
  query: InspirationQuery;
  aiReady: boolean;
  hints?: InspirationHints;
  onHints(hints: InspirationHints | undefined): void;
}) {
  const [step, setStep] = useState<"" | "search" | "capture" | "analyse">("");
  const [note, setNote] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [found, setFound] = useState<Board | null>(null);
  const [choices, setChoices] = useState<Record<number, CaseChoice>>({});
  const ready = !!(query.purpose && (query.mood || query.audience));

  const apply = (b: Board, c: Record<number, CaseChoice>) => {
    const board = pickBoard(b.analyses, c);
    const hosts = Object.fromEntries(b.cases.map((x, i) => [i + 1, x.host]));
    onHints(board.length ? hintsFrom(board, c, hosts) : undefined);
  };
  const choose = (n: number, patch: CaseChoice) => {
    const next = { ...choices, [n]: { ...choices[n], ...patch } };
    setChoices(next);
    if (found) apply(found, next);
  };
  const run = async () => {
    setNote(""); setFound(null); setChoices({}); setKeywords([]);
    try {
      setStep("search");
      const s = await aiPost<{ keywords: string[]; cases: FoundCase[] }>("/api/generation/inspiration/search", { requestId: crypto.randomUUID(), query, seen: [] });
      setKeywords(s.keywords);
      if (!s.cases.length) { setNote("搜尋沒有找到可信的網站，換個描述再試一次"); return; }
      setStep("capture");
      const c = await aiPost<{ shots: Shot[] }>("/api/generation/inspiration/capture", { urls: s.cases.slice(0, 6).map((x) => x.url) });
      const images = c.shots.map((x, i) => ({ n: i + 1, jpeg: x.jpeg })).filter((x): x is { n: number; jpeg: string } => !!x.jpeg).slice(0, 5);
      if (!images.length) { setNote("找到的網站都打不開或不允許截圖，請稍後再試"); return; }
      setStep("analyse");
      const a = await aiPost<{ cases: CaseAnalysis[] }>("/api/generation/inspiration/analyse", { requestId: crypto.randomUUID(), owner: query, images });
      const b = { cases: s.cases, shots: c.shots, analyses: a.cases };
      setFound(b);
      apply(b, {});
      const skipped = c.shots.filter((x) => x.skipped).length;
      setNote(`找到 ${s.cases.length} 個網站，截到 ${images.length} 張${skipped ? `（${skipped} 個打不開或不允許截圖）` : ""}`);
    } catch (e) {
      setNote(failText(e));
    } finally {
      setStep("");
    }
  };
  const board = found ? pickBoard(found.analyses, choices) : [];
  const excluded = found ? found.analyses.filter((a) => choices[a.n]?.exclude) : [];
  const shown = [...board, ...excluded];

  return (
    <section className="web-inspiration" aria-label="上網找靈感">
      <div className="brief-reference-head">
        <strong>上網找靈感</strong>
        <small>AI 依你的描述搜尋真實網站、截圖並分析；會用 2 次 AI</small>
      </div>
      <button type="button" className="web-inspiration-go" disabled={!aiReady || !ready || step !== ""} onClick={() => void run()}>
        {step === "search" ? "搜尋中…" : step === "capture" ? "截圖中…" : step === "analyse" ? "分析中…" : found ? "重新搜尋" : "上網找靈感"}
      </button>
      {!aiReady && <small className="brief-reference-privacy">需要開啟 AI 才能上網搜尋</small>}
      {aiReady && !ready && <small className="brief-reference-privacy">先選好用途和感覺，搜尋才找得準</small>}
      {keywords.length > 0 && <p className="web-inspiration-keywords">搜尋：{keywords.join("、")}</p>}
      {note && <p className="brief-reference-msg" role="status">{note}</p>}
      {shown.length > 0 && found && (
        <ul className="web-inspiration-board" aria-label="靈感板">
          {shown.map((a) => {
            const c = found.cases[a.n - 1], shot = found.shots[a.n - 1], mine = choices[a.n] ?? {};
            const dims = mine.dims ?? [];
            return (
              <li key={a.n} className={mine.exclude ? "excluded" : mine.like ? "liked" : ""}>
                {shot?.jpeg && <img src={shot.jpeg} alt={`${c?.title ?? "網站"} 的截圖`} loading="lazy" />}
                <div>
                  <a href={c?.url} target="_blank" rel="noopener noreferrer">{c?.title}</a>
                  <small>{c?.host}・相關度 {a.relevance}/3</small>
                  <p>{a.pattern}</p>
                  <p className="web-inspiration-tags">{[a.composition, a.typeFamily, a.space, a.imageRatio].map((x) => words[x] ?? x).join("・")}</p>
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
          <button type="button" className="brief-clear" onClick={() => { onHints(undefined); setFound(null); setChoices({}); setNote(""); }}>不用了</button>
        </p>
      )}
    </section>
  );
}
