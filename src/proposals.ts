import { blockTemplateInfo, createBlock, templateParts } from "./blockTemplates";
import { inventedFacts, type Proposal, proposalTemplates } from "./smartFill";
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
