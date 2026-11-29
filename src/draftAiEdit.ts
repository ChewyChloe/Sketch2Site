import { drawnTextSize } from "./textDefaults";
import { aspectLabels, unmet, type Aspect } from "./noteChecks";
import { allSections, type PageNode, type PageSpec } from "./pageSpec";
import { applyPatchBatch, createPageSession } from "./patch";
import { createSiteCandidate } from "./siteGeneration";
import { processNotes, requestSectionRewrite, type NoteBrief, type StagedNote } from "./NoteBatch";
import { sectionOf } from "./sectionRewrite";
import { indexNodes } from "./patch";
import { layoutHost } from "./sectionLayout";
import { syncSiteChange } from "./siteSync";
import { CanvasSchema, canvasMaxHeight, createNode, type CanvasNode, type CanvasSpec } from "./spec";
import { rowsOf } from "./layoutIntent";

// AI edits on the draft canvas (no site needed). The draft is built into a site locally (same ids),
// the existing note pipeline changes the site section (local reader first, then the AI rewrite,
// with locks and scope checked by patch.ts), and the change is written back onto the canvas here:
// - text, links, pictures, photo adjustments, text styles and motion: via syncSiteChange;
// - elements the AI removed are removed (locked ones stay and are reported);
// - elements it added become canvas elements placed in that part of the page;
// - a new arrangement (「三張並排」) moves those elements into that many columns.
// What cannot be drawn on a free canvas is listed, never claimed as done.

export type DraftEditResult = { draft: CanvasSpec; done: string[]; skipped: string[] };

const ids = (n: PageNode): string[] => [n.id, ...(n.children ?? []).flatMap(ids)];
const leafTexts = (n: PageNode): string[] => (n.children?.length ? n.children.flatMap(leafTexts) : n.type === "paragraph" ? [n.content ?? ""] : []);
const union = (list: readonly CanvasNode[]) => {
  const x = Math.min(...list.map((n) => n.x)), y = Math.min(...list.map((n) => n.y));
  return { x, y, right: Math.max(...list.map((n) => n.x + n.width)), bottom: Math.max(...list.map((n) => n.y + n.height)) };
};

/** A canvas element for an element the AI added to the site (null when it has no canvas form). */
function toCanvas(n: PageNode, pageId: string | undefined): CanvasNode | null {
  const base = (type: CanvasNode["type"], content: string, extra: Partial<CanvasNode> = {}): CanvasNode => ({ ...createNode(type, 0, 0, canvasMaxHeight), id: n.id, content, ...(pageId ? { pageId } : {}), ...extra });
  const text = n.text ? { textStyle: n.text } : {};
  switch (n.type) {
    case "heading": return base("heading", n.content ?? "", text);
    case "paragraph": return base("text", n.content ?? "", text);
    case "button": return base("button", n.content ?? "", { ...text, href: n.href ?? null });
    case "image": return n.src ? base("image", n.alt ?? "", { assetId: n.src, ...(n.look ? { look: n.look } : {}) }) : null;
    case "card": return base("card", leafTexts(n).join("\n") || n.content || "", text);
    case "media": return n.media ? base("media", n.content ?? "", { media: n.media, width: 480, height: 300 }) : null;
    default: return null;
  }
}

/** The draft element a site child stands for (itself, or the first draft element inside it). */
const draftOf = (n: PageNode, own: ReadonlyMap<string, CanvasNode>): CanvasNode | undefined =>
  own.get(n.id) ?? (n.children ?? []).map((c) => draftOf(c, own)).find(Boolean);

/** Columns the site draws for a section's main group. */
function columnsOf(section: PageNode): number {
  const host = layoutHost(section), a = section.sectionLayout?.arrangement;
  if (a?.mode === "split") return 2;
  if (a?.mode === "stack") return 1;
  if (a && "columns" in a) return a.columns;
  return host.type === "grid" ? host.columns ?? 1 : 1;
}

export function applySiteEditToDraft(draft: CanvasSpec, before: PageSpec, after: PageSpec, sectionIds: readonly string[]): DraftEditResult {
  const done: string[] = [], skipped: string[] = [];
  let next = syncSiteChange(draft, before, after) ?? draft;
  if (next !== draft) {
    const changed = (k: keyof CanvasNode) => next.nodes.some((n) => { const o = draft.nodes.find((x) => x.id === n.id); return o && JSON.stringify(o[k]) !== JSON.stringify(n[k]); });
    if (changed("content")) done.push("文字");
    if (changed("textStyle")) done.push("文字樣式");
    if (changed("effects")) done.push("動畫");
    if (changed("assetId") || changed("look")) done.push("圖片");
    if (changed("href")) done.push("連結");
  }
  const beforeSections = allSections(before).filter((s) => sectionIds.includes(s.id));
  const afterSections = allSections(after).filter((s) => sectionIds.includes(s.id));
  const beforeIds = new Set(beforeSections.flatMap(ids)), afterIndex = indexNodes(after);
  let nodes = [...next.nodes];
  // Removed by the edit.
  const removed = nodes.filter((n) => beforeIds.has(n.id) && !afterIndex.has(n.id));
  const locked = removed.filter((n) => n.locked);
  if (locked.length) skipped.push(`${locked.length} 個鎖定的元件沒有刪除`);
  const gone = new Set(removed.filter((n) => !n.locked).map((n) => n.id));
  if (gone.size) { nodes = nodes.filter((n) => !gone.has(n.id)); done.push(`刪除 ${gone.size} 個元件`); }
  for (const section of afterSections) {
    const own = new Map(nodes.map((n) => [n.id, n]));
    const prior = beforeSections.find((s) => s.id === section.id);
    const was = prior ? ids(prior).map((id) => draft.nodes.find((n) => n.id === id)).filter((n): n is CanvasNode => !!n) : [];
    if (!was.length) continue;
    const area = union(was), pageId = was[0].pageId;
    // Added by the edit: top-level new elements only (a new card's lines belong to the card).
    const added: CanvasNode[] = [];
    const walk = (n: PageNode) => {
      if (beforeIds.has(n.id) || own.has(n.id)) { n.children?.forEach(walk); return; }
      const c = toCanvas(n, pageId);
      if (c) added.push(c);
      else if (["section", "container", "grid", "stack"].includes(n.type)) n.children?.forEach(walk);
      else skipped.push("一個草稿畫不出的元件（" + n.type + "）");
    };
    section.children?.forEach(walk);
    for (const a of added) own.set(a.id, a);
    // The section's main group, in the site's order, as canvas elements.
    const host = layoutHost(section);
    const items = (host.children ?? []).map((c) => draftOf(c, own)).filter((n): n is CanvasNode => !!n);
    const cols = Math.min(3, columnsOf(section));
    const rowsNow = rowsOf(items.filter((n) => !added.includes(n)));
    const across = rowsNow.length ? Math.max(...rowsNow.map((r) => r.length)) : 0;
    const order = items.map((n) => n.id).join(), drawn = [...rowsNow.flat()].map((n) => n.id).join();
    const moved = new Map<string, CanvasNode>();
    if (items.length >= 2 && (across !== Math.min(cols, items.length) || order !== drawn || items.some((n) => added.includes(n)))) {
      // Lay the group out again inside its own area: that many columns, the site's order.
      const box = union(items.filter((n) => !added.includes(n)).length ? items.filter((n) => !added.includes(n)) : was);
      const gap = 24, width = Math.max(80, Math.floor((box.right - box.x - gap * (cols - 1)) / cols));
      let y = box.y;
      for (let i = 0; i < items.length; i += cols) {
        const row = items.slice(i, i + cols);
        // Pictures keep their shape when they get narrower; text boxes keep their height.
        const sized = row.map((n) => ({ ...n, x: 0, width, height: n.type === "image" ? Math.max(40, Math.round(n.height * width / n.width)) : n.height }));
        sized.forEach((n, j) => moved.set(n.id, { ...n, x: box.x + j * (width + gap), y }));
        y += Math.max(...sized.map((n) => n.height)) + gap;
      }
      done.push(`排列：一排 ${cols} 個`);
    }
    // New elements outside the main group go below the section's own area.
    let below = Math.max(area.bottom, ...[...moved.values()].map((n) => n.y + n.height)) + 24;
    const extra = added.filter((a) => !moved.has(a.id));
    // As wide as the section's area (a readable measure at most), tall enough for its lines: a new
    // element at its default size was a narrow column wrapping every few characters (2026-12-01).
    for (const a of extra) {
      const width = a.type === "image" ? a.width : Math.max(160, Math.min(640, area.right - area.x));
      const size = a.textStyle?.size ?? drawnTextSize[a.type] ?? 16, perLine = Math.max(1, Math.floor((width - 32) / size));
      const lines = a.content.split("\n").reduce((t, l) => t + Math.max(1, Math.ceil([...l].length / perLine)), 0);
      const height = a.type === "image" ? a.height : Math.max(a.height, Math.ceil(lines * size * 1.5 + 32));
      moved.set(a.id, { ...a, x: area.x, y: below, width, height }); below += height + 16;
    }
    if (added.length) done.push(`新增 ${added.length} 個元件`);
    const bottom = Math.max(area.bottom, ...[...moved.values()].map((n) => n.y + n.height));
    const grow = bottom - area.bottom;
    nodes = nodes.map((n) => moved.get(n.id) ?? (grow > 0 && n.y >= area.bottom && n.pageId === pageId && !was.includes(n) ? { ...n, y: n.y + grow } : n));
    nodes.push(...added.map((a) => moved.get(a.id)!));
  }
  const height = Math.min(canvasMaxHeight, Math.max(next.metadata.height, ...nodes.map((n) => Math.ceil((n.y + n.height + 40) / 10) * 10)));
  next = { ...next, nodes, metadata: { ...next.metadata, height } };
  const checked = CanvasSchema.safeParse(next);
  if (!checked.success) return { draft, done: [], skipped: ["這個修改放不進草稿（超出畫布或格式不符），沒有套用"] };
  return { draft: checked.data, done: [...new Set(done)], skipped };
}

export type DraftAiAnswer =
  | { kind: "ask"; question: string; options: string[] }
  | { kind: "none"; message: string }
  | { kind: "ready"; result: DraftEditResult; summary: string; before: PageSpec; after: PageSpec; sections: string[] };

/**
 * The draft as a site to edit: kept composition, and placeholders for what a launch needs but an
 * edit does not (a button link, a form address, a video). Placeholders never reach the draft:
 * only what the edit changes is written back.
 */
function editable(draft: CanvasSpec): CanvasSpec {
  return { ...draft, metadata: { ...draft.metadata, layoutMode: "keep" }, nodes: draft.nodes.map((n) =>
    n.type === "button" && !n.href ? { ...n, href: "https://example.com/" }
    : n.type === "form" && (!n.href || n.href.startsWith("#")) ? { ...n, href: "https://example.com/form" }
    : n.media?.kind === "video" && !n.media.videoId ? { ...n, media: { ...n.media, videoId: "aaaaaaaaaaa" } as typeof n.media }
    // The size the draft draws, so a size change starts from what the owner sees.
    : drawnTextSize[n.type] && n.textStyle?.size === undefined ? { ...n, textStyle: { ...n.textStyle, size: drawnTextSize[n.type] } }
    : n) };
}

const typeWords: Partial<Record<PageNode["type"], string>> = { heading: "標題", paragraph: "文字", image: "圖片", button: "按鈕", card: "卡片", form: "表單" };
/** "標題「作品」、6 張圖片": what a multi-element selection holds, in words. */
export function selectionWords(nodes: readonly (PageNode | undefined)[]) {
  const counts = new Map<string, number>(), named: string[] = [];
  for (const n of nodes) {
    if (!n) continue;
    const word = typeWords[n.type] ?? "元件";
    if (n.type === "heading" && n.content) named.push(`標題「${n.content.slice(0, 12)}」`);
    else counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...named, ...[...counts].map(([w, c]) => `${c} 個${w}`)].join("、");
}

/** Runs one AI edit on draft elements: local reader first, then the AI rewrite; nothing is applied here. */
export async function runDraftAiEdit(draft: CanvasSpec, nodeIds: readonly string[], text: string, signal: AbortSignal, brief?: NoteBrief, ask: typeof requestSectionRewrite = requestSectionRewrite): Promise<DraftAiAnswer> {
  let page: PageSpec;
  try { page = createSiteCandidate(editable(draft)).page; } catch { return { kind: "none", message: "這些元件現在還不能交給 AI，請先檢查草稿內容" }; }
  // One note per section the selection touches (a group or a box selection can span several).
  const bySection = new Map<string, string[]>();
  for (const id of nodeIds) { const s = sectionOf(page, id); if (s) bySection.set(s.id, [...(bySection.get(s.id) ?? []), id]); }
  if (!bySection.size) return { kind: "none", message: "找不到選取的元件" };
  // A note is tied to one element; when several are selected, say which, or the AI reads the words
  // as being about the first one only (a real group "作品 + 6 張圖" came back unchanged that way).
  const byId = indexNodes(page);
  const notes: StagedNote[] = [...bySection.values()].map((ids, i) => ({ key: "draft-" + i, nodeId: ids[0], text, ...(ids.length > 1 ? { selection: selectionWords(ids.map((id) => byId.get(id))), scope: ids.slice(1) } : {}) }));
  const out = await processNotes(page, notes, ask, signal, brief);
  const question = out.outcomes.find((o) => o.by === "ask" && o.ask);
  if (question?.ask) return { kind: "ask", question: question.ask.question, options: question.ask.options };
  const usable = out.outcomes.filter((o) => o.patches.length);
  if (!usable.length) return { kind: "none", message: out.aiError ?? (out.outcomes.map((o) => o.summary).filter(Boolean).join("；") || "這句還沒辦法改，換個說法試試") };
  const session = createPageSession(page), sections = [...new Set(usable.flatMap((o) => o.scope))];
  const applied = applyPatchBatch(session, { schemaVersion: 1, sessionId: session.sessionId, baseRevision: session.revision, patches: usable.flatMap((o) => o.patches) }, [...new Set([...sections, ...usable.flatMap((o) => o.patches.map((p) => (p as { targetId: string }).targetId))])]);
  if (!applied.ok) return { kind: "none", message: "這個修改套用不了，草稿沒有變動" };
  const topSections = [...new Set(sections.map((id) => sectionOf(page, id)?.id ?? id))];
  const result = applySiteEditToDraft(draft, page, applied.after, topSections);
  if (!result.done.length) return { kind: "none", message: ["改完在草稿上看不出變化", ...result.skipped].join("；") };
  // Asked for and not changed on the draft: listed as 無法完成, never claimed.
  const changed = new Set<Aspect>([...(result.done.includes("文字樣式") ? ["style" as const] : []), ...(result.done.includes("動畫") ? ["motion" as const] : []), ...(result.done.some((d) => d.startsWith("排列") || d.startsWith("新增") || d.startsWith("刪除")) ? ["layout" as const] : [])]);
  for (const a of unmet(text, changed)) result.skipped.push(`${aspectLabels[a]}沒有改到，可以再說一次，或直接用工具列調整`);
  const summary = usable.map((o) => o.summary.replace(/；但[^；]*沒有改到$/, "")).filter(Boolean).join("；");
  return { kind: "ready", result, summary, before: page, after: applied.after, sections: topSections };
}
