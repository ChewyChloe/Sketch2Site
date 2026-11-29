import { z } from "zod";
import { templatePlaceholders } from "./blockTemplates";
import type { CanvasNode, CanvasSpec } from "./spec";
import { localAssets } from "./pageSpec";
import { compatibleMotion } from "./motion";

// AI material fill (智慧補全). The author picks how free the AI may be:
//   faithful (忠實還原): nothing is added or filled; the original contract (the model never writes prose).
//   fill (智慧補全): empty elements, or elements still holding template placeholder text, get copy;
//                   empty image frames get an asset brief (what picture is needed), never a picture.
//   create (自由創作): fill, plus proposed new sections the author reviews (proposals.ts).
// Filled text keeps the element's own id; anything the author wrote, and locked elements, are
// never touched. Facts the author did not give (address, phone, e-mail, hours, prices, dates,
// links, reviews, awards…) are never invented: the copy carries a ［待確認：…］ marker instead,
// which the pre-launch check lists.

export * from "./smartFillSchema";
import { AiContentSchema, AssetBriefSchema, expandBrief, factKinds, FillAnswerSchema, type AiContent, type FillAnswer, type GenerationMode } from "./smartFillSchema";
void AiContentSchema; void AssetBriefSchema; void FillAnswerSchema;

const textual = new Set(["heading", "text", "button", "card"]);
/** An element the author has not filled yet: empty, or still the template's placeholder text. */
export function isBlank(n: CanvasNode, canvas?: CanvasSpec) {
  if (n.locked) return false;
  // An empty frame holds the placeholder graphic (the editor shows it as 空相框).
  // Built-in sample photos are the starter's stand-ins, not the author's pictures: still to fill.
  if (n.type === "image") return !n.assetId || n.assetId === localAssets[0] || n.assetId.startsWith("/assets/samples/");
  if (!textual.has(n.type)) return false;
  const t = n.content.trim();
  if (t === "") return true;
  if (!templatePlaceholders.has(t)) return false;
  // A short word such as 立即報名 or a title such as 常見問題 is also what authors really write: it
  // is only a placeholder while every other text of its group is still the starter's text
  // (2026-11-29: an author's 常見問題 above real questions was "filled" with 立即報名).
  if (canvas)
    return canvas.nodes.filter((x) => x.id !== n.id && textual.has(x.type) && (n.groupId ? x.groupId === n.groupId : true)).every((x) => { const v = x.content.trim(); return v === "" || templatePlaceholders.has(v); });
  return true;
}

export type Blank = { ref: string; id: string; type: CanvasNode["type"]; budget: number; lines?: number; size: [number, number] };
/** The blanks the model may fill, with short handles (the model never sees element ids) and a length budget. */
export function blanksOf(canvas: CanvasSpec): Blank[] {
  const size = (n: CanvasNode) => n.textStyle?.size ?? (n.type === "heading" ? 40 : n.type === "button" ? 16 : 18);
  return canvas.nodes.filter((n) => isBlank(n, canvas)).slice(0, 60).map((n, i) => {
    const s = size(n);
    // Characters that fit the box: per line (CJK about 1em) times lines (1.6 leading).
    const perLine = Math.max(4, Math.floor(n.width / s)), lines = Math.max(1, Math.floor(n.height / (s * 1.6)));
    const budget = n.type === "image" ? 0 : n.type === "button" ? Math.min(10, perLine) : Math.min(400, perLine * lines);
    return { ref: "b" + (i + 1), id: n.id, type: n.type, budget, ...(n.type === "card" ? { lines: 2 } : {}), size: [Math.round(n.width), Math.round(n.height)] };
  });
}

// Facts look like these; a ［待確認：…］ marker is the only allowed way to mention them.
const factPatterns: [RegExp, (typeof factKinds)[number]][] = [
  [/https?:\/\/|www\.|\.(com|tw|net|org|jp)\b/i, "link"],
  [/[\w.+-]+@[\w-]+\.\w+/, "email"],
  [/(\+?\d[\d\s-]{6,}\d)/, "phone"],
  [/(NT\$|\$|＄|元|円|¥)\s?\d|\d+\s?(元|円)/, "price"],
  [/\d{1,2}\s?[:：]\s?\d{2}/, "hours"],
  [/\d{1,4}\s?[/／.年]\s?\d{1,2}\s?[/／.月]/, "date"],
  [/\d+\s?(號|路|街|巷|弄|樓)/, "address"],
  [/\d+(\.\d+)?\s?(%|％|萬|億|人次|位顧客|年經驗)/, "numbers"],
  [/(榮獲|得獎|獲獎|冠軍|award)/i, "award"],
  [/(顧客|客人|網友)(說|好評|推薦)|★/, "review"],
];
const marker = /［待確認：[^］]{1,20}］/g;
/** Facts written as if real (outside a ［待確認：…］ marker). */
export function inventedFacts(text: string) {
  const bare = text.replace(marker, "");
  return [...new Set(factPatterns.filter(([re]) => re.test(bare)).map(([, k]) => k))];
}

export type FillResult = { canvas: CanvasSpec; applied: string[]; rejected: { ref: string; reason: string }[]; siteName?: string };

/**
 * Applies a checked fill to the draft (the same on the server and in the browser, so both can
 * verify the generated site against the same draft). Only blanks are filled, in their own
 * elements; text that states facts as if real is refused; image frames keep no picture and get a
 * brief and an alt text. Records where each AI piece came from in metadata.aiContent.
 */
export function applyFill(canvas: CanvasSpec, answer: FillAnswer | undefined, mode: GenerationMode): FillResult {
  if (!answer || mode === "faithful") return { canvas, applied: [], rejected: [] };
  const blanks = new Map(blanksOf(canvas).map((b) => [b.ref, b]));
  const texts = new Map<string, string>(), briefs = new Map<string, FillAnswer["imageBriefs"][number]>();
  const ai: Record<string, AiContent> = { ...(canvas.metadata.aiContent ?? {}) };
  const rejected: FillResult["rejected"] = [];
  for (const f of answer.fill) {
    const b = blanks.get(f.ref);
    if (!b || b.type === "image") { rejected.push({ ref: f.ref, reason: "不是空白的文字元素" }); continue; }
    if (!f.text.trim()) { rejected.push({ ref: f.ref, reason: "沒有寫內容" }); continue; }
    const text = b.type === "card" ? f.text.split("\n").slice(0, 3).join("\n") : f.text.replace(/\n+/g, b.type === "heading" || b.type === "button" ? "" : "\n");
    if (text.replace(/\s/g, "").length > Math.ceil(b.budget * 1.2) + 1) { rejected.push({ ref: f.ref, reason: "太長，會破壞版面" }); continue; }
    const facts = inventedFacts(text);
    if (facts.length) { rejected.push({ ref: f.ref, reason: "寫出了沒有提供的資訊：" + facts.join("、") }); continue; }
    // The author's animations stay: text that one of them cannot play (e.g. too long for the
    // typewriter, no number for count-up) is refused for this element.
    const node = canvas.nodes.find((n) => n.id === b.id)!;
    if (node.effects.some((e) => !compatibleMotion({ ...node, content: text }, e))) { rejected.push({ ref: f.ref, reason: "和這個元件的動畫不相容" }); continue; }
    texts.set(b.id, text);
    ai[b.id] = { kind: "text", ...(f.pending.length || marker.test(text) ? { pending: f.pending } : {}) };
  }
  for (const i of answer.imageBriefs) {
    const b = blanks.get(i.ref);
    if (!b || b.type !== "image") { rejected.push({ ref: i.ref, reason: "不是空白的圖片框" }); continue; }
    if (inventedFacts(i.alt).length) { rejected.push({ ref: i.ref, reason: "替代文字寫出了沒有提供的資訊" }); continue; }
    briefs.set(b.id, i);
    ai[b.id] = { kind: "image-brief", brief: expandBrief(i) };
  }
  const nodes = canvas.nodes.map((n) => {
    const t = texts.get(n.id), img = briefs.get(n.id);
    if (t !== undefined) return { ...n, content: t };
    if (img) return { ...n, content: img.alt };
    return n;
  });
  const applied = [...texts.keys(), ...briefs.keys()];
  const name = answer.siteName && /^(未命名|untitled)/i.test(canvas.metadata.name) && !inventedFacts(answer.siteName).length ? answer.siteName : undefined;
  return {
    canvas: { ...canvas, nodes, metadata: { ...canvas.metadata, ...(applied.length ? { aiContent: ai } : {}) } },
    applied, rejected, ...(name ? { siteName: name } : {}),
  };
}

/** Pending facts left in AI copy, for the plan and the pre-launch check. */
export function pendingFacts(ai: Record<string, AiContent> | undefined, contentOf: (id: string) => string | undefined) {
  return Object.entries(ai ?? {}).flatMap(([id, a]) => {
    const text = contentOf(id) ?? "";
    const marks = [...text.matchAll(/［待確認：([^］]{1,20})］/g)].map((m) => m[1]);
    return marks.length || a.pending?.length ? [{ id, marks, kinds: a.pending ?? [] }] : [];
  });
}

/** Brings accepted AI copy into the current draft: only elements that are still blank take it. */
export function mergeFill(draft: CanvasSpec, filled: CanvasSpec): CanvasSpec {
  const ai = filled.metadata.aiContent ?? {};
  const from = new Map(filled.nodes.filter((n) => ai[n.id]).map((n) => [n.id, n]));
  const taken: string[] = [];
  const nodes = draft.nodes.map((n) => {
    const f = from.get(n.id);
    if (!f || !isBlank(n, draft) || f.type !== n.type) return n;
    taken.push(n.id);
    // A licensed picture found for this frame comes along with its alt text.
    return { ...n, content: f.content, ...(n.type === "image" && f.assetId && f.assetId !== n.assetId ? { assetId: f.assetId } : {}) };
  });
  if (!taken.length) return draft;
  const refs = new Set(nodes.map((n) => n.assetId));
  const credits = Object.fromEntries(Object.entries(filled.metadata.assetCredits ?? {}).filter(([ref]) => refs.has(ref)));
  return { ...draft, nodes, metadata: { ...draft.metadata, aiContent: { ...(draft.metadata.aiContent ?? {}), ...Object.fromEntries(taken.map((id) => [id, ai[id]])) }, ...(Object.keys(credits).length ? { assetCredits: { ...(draft.metadata.assetCredits ?? {}), ...credits } } : {}) } };
}
