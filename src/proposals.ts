import { blockTemplateInfo, createBlock, templateParts } from "./blockTemplates";
import { inventedFacts, type Proposal, proposalTemplates } from "./smartFill";
import { echoesInstruction } from "./editOps";
import type { CanvasNode, CanvasSpec } from "./spec";

// 自由創作: the AI may propose up to two new sections, each built by trusted code from a starter
// section (never from model markup), with the AI's text checked like any fill. Nothing joins the
// draft until the author accepts that one proposal; it then gets its own new ids, is one undo
// step, and from there is an ordinary draft section (lock, history, generation, React export).

const textual = new Set(["heading", "text", "button", "card"]);
const budgetOf = (p: { type: string; width: number; height: number }) => {
  const s = p.type === "heading" ? 40 : p.type === "button" ? 16 : 18;
  const perLine = Math.max(4, Math.floor(p.width / s)), lines = Math.max(1, Math.floor(p.height / (s * 1.6)));
  return p.type === "button" ? Math.min(10, perLine) : Math.min(200, perLine * lines);
};

/** What the model sees for each proposable section: its text slots in order, as type letter + budget
 * (h heading, t text, b button, c card), e.g. "h16 c44 c44 c44". */
export const proposalSlots = () => Object.fromEntries(proposalTemplates.map((id) => [id,
  templateParts(id).filter((p) => textual.has(p.type)).map((p) => ({ heading: "h", text: "t", button: "b", card: "c" } as Record<string, string>)[p.type] + budgetOf(p)).join(" ")]));

export type BuiltProposal = { key: string; template: Proposal["template"]; label: string; why: string; nodes: CanvasNode[]; refused: number; pending: Proposal["pending"] };

/**
 * Builds the proposed sections below the current draft (new ids, made once, so the preview and
 * the accepted section are the same). Text that is too long or states facts the author did not
 * give is refused; that slot keeps the starter's placeholder text.
 */
export function buildProposals(draft: CanvasSpec, proposals: Proposal[]): BuiltProposal[] {
  return proposals.slice(0, 2).flatMap((p, i) => {
    const block = createBlock(draft, p.template);
    if (!block) return [];
    let k = 0, refused = 0;
    const nodes = block.nodes.map((n) => {
      if (!textual.has(n.type)) return n;
      const text = p.texts[k++];
      if (!text) return n;
      const clean = n.type === "card" ? text.split("\n").slice(0, 3).join("\n") : text.replace(/\n+/g, n.type === "text" ? "\n" : "");
      if (clean.replace(/\s/g, "").length > Math.ceil(budgetOf(n) * 1.2) + 1 || inventedFacts(clean).length) { refused++; return n; }
      return { ...n, content: clean };
    });
    return [{ key: "p-" + (block.nodes[0]?.id ?? i), template: p.template, label: blockTemplateInfo(p.template).label, why: p.why, nodes, refused, pending: p.pending }];
  });
}

/** Adds one accepted proposal to the draft (below everything); nothing else changes. */
export function acceptProposal(draft: CanvasSpec, built: BuiltProposal): CanvasSpec | null {
  if (built.nodes.some((n) => draft.nodes.some((d) => d.id === n.id))) return null;
  const fresh = createBlock(draft, built.template);
  if (!fresh) return null;
  // Same ids as the preview; placed where a new block goes now (the draft may have changed).
  const top = Math.min(...fresh.nodes.map((n) => n.y)), oldTop = Math.min(...built.nodes.map((n) => n.y));
  const nodes = built.nodes.map((n) => ({ ...n, y: n.y - oldTop + top }));
  const ai = Object.fromEntries(nodes.map((n) => [n.id, { kind: "proposed" as const, ...(built.pending.length && textual.has(n.type) ? { pending: built.pending } : {}) }]));
  return {
    ...draft,
    nodes: [...draft.nodes, ...nodes],
    metadata: { ...draft.metadata, height: fresh.height, aiContent: { ...(draft.metadata.aiContent ?? {}), ...ai } },
  };
}

// ---- Kept proposals (2026-11-29): stored with the project, checked again every time they show ----

export type SavedProposal = NonNullable<CanvasSpec["metadata"]["proposals"]>[number];

const squash = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
const bigrams = (s: string) => { const t = squash(s), out = new Set<string>(); for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2)); if (t.length === 1) out.add(t); return out; };
/** How alike two short texts are (0 to 1), by shared character pairs; works for Chinese and English. */
export function similarity(a: string, b: string) {
  const x = bigrams(a), y = bigrams(b);
  if (!x.size || !y.size) return 0;
  let both = 0; for (const g of x) if (y.has(g)) both++;
  return (2 * both) / (x.size + y.size);
}
const headingOf = (nodes: CanvasNode[]) => nodes.find((n) => n.type === "heading")?.content ?? "";
const bodyOf = (nodes: CanvasNode[]) => nodes.filter((n) => textual.has(n.type) && n.type !== "heading").flatMap((n) => (n.content ?? "").split("\n")).map((t) => t.trim()).filter((t) => t.length >= 4);
const shapeOf = (nodes: CanvasNode[]) => nodes.map((n) => n.type).sort().join();

/** Why these nodes would repeat what the draft already has, or "" when they would not. */
export function duplicateReason(draft: CanvasSpec, nodes: CanvasNode[], ignore: ReadonlySet<string> = new Set()): string {
  const own = draft.nodes.filter((n) => !ignore.has(n.id));
  const groups = new Map<string, CanvasNode[]>();
  for (const n of own) { const k = n.groupId ?? n.id; groups.set(k, [...(groups.get(k) ?? []), n]); }
  const heading = headingOf(nodes);
  for (const g of groups.values()) {
    const h = headingOf(g);
    if (heading && h && similarity(heading, h) >= 0.6) return `草稿已有類似的「${h.slice(0, 16)}」`;
    if (shapeOf(g) === shapeOf(nodes) && heading && h && similarity(heading, h) >= 0.5) return `草稿已有相同的區塊「${h.slice(0, 16)}」`;
  }
  // A picture gallery when the page already shows one (three or more pictures): another set of empty
  // frames adds nothing (2026-12-01: two 「圖片展示」 proposals next to 「上學期的作品」).
  const pics = (list: CanvasNode[]) => list.filter((n) => n.type === "image").length;
  const page = nodes.find((n) => n.pageId)?.pageId;
  if (pics(nodes) >= 2 && pics(own.filter((n) => (n.pageId ?? undefined) === page)) >= 3) return "這一頁已經有圖片展示";
  const body = bodyOf(nodes), existing = own.filter((n) => textual.has(n.type)).flatMap((n) => (n.content ?? "").split("\n"));
  if (body.length && body.filter((t) => existing.some((e) => similarity(t, e) >= 0.7)).length * 2 >= body.length) return "內容和草稿重複";
  return "";
}

/** Why a proposal is not worth showing, or "" when it is. */
export function lowValueReason(p: BuiltProposal, instructions: string[]): string {
  const slots = p.nodes.filter((n) => textual.has(n.type)).length;
  if (slots && p.refused >= slots) return "沒有可用的文字";
  if (!p.why.trim()) return "沒有說明為什麼要加";
  const texts = p.nodes.filter((n) => textual.has(n.type)).map((n) => n.content ?? "");
  if (instructions.some((i) => texts.some((t) => echoesInstruction(t, i)))) return "只是重複你的指示";
  return "";
}

/**
 * Adds a generation's proposals to the kept ones. A new one that repeats the draft, an earlier
 * proposal (including one the author turned down), or another new one is left out, as is one with
 * nothing useful in it. Returns the list to keep (newest first, at most 8) and what was left out.
 */
export function keepProposals(draft: CanvasSpec, before: SavedProposal[], built: BuiltProposal[], instructions: string[], basis: string, now = new Date().toISOString()) {
  const kept = [...before];
  const skipped: { label: string; reason: string }[] = [];
  const fresh: SavedProposal[] = [];
  for (const p of built) {
    const reason = lowValueReason(p, instructions) || duplicateReason(draft, p.nodes)
      || ([...kept, ...fresh].some((k) => k.template === p.template && (similarity(headingOf(k.nodes), headingOf(p.nodes)) >= 0.5 || (k.nodes.filter((n) => n.type === "image").length >= 2 && p.nodes.filter((n) => n.type === "image").length >= 2))) ? "和先前的提議重複" : "");
    if (reason) { skipped.push({ label: p.label, reason }); continue; }
    fresh.push({ id: crypto.randomUUID(), template: p.template, label: p.label, why: p.why.slice(0, 80), nodes: p.nodes, refused: p.refused, pending: p.pending, status: "pending", basis, createdAt: now });
  }
  return { proposals: [...fresh, ...kept].slice(0, 8), skipped };
}

/**
 * The kept proposals as they stand against the draft now: an accepted one whose section was undone
 * is offered again; a waiting one the draft has since made redundant is marked stale.
 */
export function reviewProposals(draft: CanvasSpec, saved: SavedProposal[]): SavedProposal[] {
  const ids = new Set(draft.nodes.map((n) => n.id));
  return saved.map((p) => {
    if (p.status === "accepted" && !p.nodes.some((n) => ids.has(n.id))) return { ...p, status: "pending" as const, decidedAt: undefined };
    if (p.status === "pending" || p.status === "stale") {
      const why = p.nodes.some((n) => ids.has(n.id)) ? "已經在草稿裡" : duplicateReason(draft, p.nodes);
      if (why) return p.status === "stale" && p.staleReason === why ? p : { ...p, status: "stale" as const, staleReason: why };
      if (p.status === "stale") { const { staleReason: _s, ...rest } = p; return { ...rest, status: "pending" as const }; }
    }
    return p;
  });
}

export const asBuilt = (p: SavedProposal): BuiltProposal => ({ key: p.id, template: p.template, label: p.label, why: p.why, nodes: p.nodes, refused: p.refused, pending: p.pending });

/** Accepts one kept proposal, once: refused when it is not waiting or would repeat the draft. */
export function acceptSaved(draft: CanvasSpec, saved: SavedProposal[], id: string, now = new Date().toISOString()): { draft: CanvasSpec; proposals: SavedProposal[] } | { error: string } {
  const current = reviewProposals(draft, saved).find((p) => p.id === id);
  if (!current) return { error: "找不到這個提議" };
  if (current.status === "accepted") return { error: "這個提議已經加入了" };
  if (current.status === "stale") return { error: current.staleReason ?? "這個提議已經不適用" };
  const next = acceptProposal(draft, asBuilt(current));
  if (!next) return { error: "草稿放不下這個區塊，先刪掉一些元件再試" };
  return { draft: next, proposals: saved.map((p) => (p.id === id ? { ...p, status: "accepted" as const, decidedAt: now } : p)) };
}
export const decideProposal = (saved: SavedProposal[], id: string, status: "rejected" | "pending", now = new Date().toISOString()) =>
  saved.map((p) => (p.id === id ? (status === "rejected" ? { ...p, status, decidedAt: now } : (({ decidedAt: _d, ...rest }) => ({ ...rest, status }))(p)) : p));
