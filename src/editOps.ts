import { toJSONSchema, z } from "zod";
import { combinationReason, createMotion, targetReason, type MotionId } from "./motion";
import { fontIds, type PageNode, type PageSpec } from "./pageSpec";
import { compactSite, finishSection, RewriteError, rewriteMotions } from "./sectionRewrite";
import { layoutHost } from "./sectionLayout";

// AI edits as explicit operations (2026-11-29 acceptance). The model used to return whole section
// trees in free JSON; shape slips (fields in the wrong place, summaries mixed into children, empty
// sections) made answers fail or silently change nothing. Now the model answers a strict schema —
// the same one it is sent — with one operation per change, each naming its note, its target and the
// fields it may set. Trusted code applies them within the note's scope and the owner's locks, and
// reports every operation it refused, with the reason.

const ref = z.string().regex(/^e\d{1,4}$/);
const note = z.number().int().min(1).max(20);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const picture = z.string().regex(/^P\d{1,3}$/);
const words = (max: number) => z.string().min(1).max(max);
const gap = z.enum(["none", "small", "medium", "large"]);

export const EditOpSchema = z.union([
  z.object({ op: z.literal("set_text"), n: note, ref, content: words(400) }).strict(),
  z.object({ op: z.literal("set_text_style"), n: note, ref, size: z.number().int().min(12).max(120).nullable(), color: hex.nullable(), bold: z.boolean().nullable(), italic: z.boolean().nullable(), font: z.enum(fontIds).nullable(), align: z.enum(["start", "center", "end"]).nullable() }).strict(),
  z.object({ op: z.literal("set_image"), n: note, ref, image: picture, alt: z.string().max(120).nullable() }).strict(),
  z.object({ op: z.literal("set_columns"), n: note, ref, columns: z.number().int().min(1).max(3) }).strict(),
  // Pictures larger or smaller on the page, keeping how many share a row and each frame's shape.
  z.object({ op: z.literal("set_image_size"), n: note, ref, size: z.enum(["larger", "smaller"]) }).strict(),
  z.object({ op: z.literal("set_style"), n: note, ref, gap: gap.nullable(), padding: gap.nullable(), align: z.enum(["start", "center", "end"]).nullable(), tone: z.enum(["plain", "soft", "accent"]).nullable(), width: z.enum(["full", "content", "narrow"]).nullable() }).strict(),
  // Questions and answers that open and close: the existing 詳情收合 component on each card.
  z.object({ op: z.literal("set_disclosure"), n: note, ref, on: z.boolean() }).strict(),
  z.object({ op: z.literal("set_motion"), n: note, ref, motion: z.enum(rewriteMotions).nullable(), order: z.enum(["together", "one_by_one"]) }).strict(),
  z.object({ op: z.literal("add"), n: note, parent: ref, after: ref.nullable(), type: z.enum(["heading", "paragraph", "button", "image", "card"]), content: words(200), level: z.number().int().min(1).max(3).nullable(), image: picture.nullable(), link: z.string().max(12).nullable() }).strict(),
  z.object({ op: z.literal("remove"), n: note, ref }).strict(),
  z.object({ op: z.literal("move"), n: note, ref, parent: ref, after: ref.nullable() }).strict(),
]);
export type EditOp = z.infer<typeof EditOpSchema>;
/** What a note asks for, one item per change, as the model understood it; each is checked after applying. */
export const requirementKinds = ["text", "text_size", "text_color", "text_style", "image", "image_size", "columns", "spacing", "motion", "add", "remove", "move", "interaction", "other"] as const;
// already: the page already does this (no operation needed), so it is not reported as left undone.
export const RequirementSchema = z.object({ n: note, kind: z.enum(requirementKinds), detail: words(60), targets: z.array(ref).max(24), already: z.boolean() }).strict();
/** Which operations can satisfy each kind of requirement. */
const opsFor: Record<(typeof requirementKinds)[number], string[]> = {
  text: ["set_text"], text_size: ["set_text_style"], text_color: ["set_text_style"], text_style: ["set_text_style"], image: ["set_image"],
  image_size: ["set_image_size", "set_columns"], columns: ["set_columns"], spacing: ["set_style"], motion: ["set_motion"], interaction: ["set_disclosure"], add: ["add"], remove: ["remove"], move: ["move"], other: [],
};
/**
 * Requirements the answer lists but does nothing about (no operation of a fitting kind for that note,
 * applied or not, and not marked as already true): reported to the owner as not done, never dropped.
 */
/** A request to change by an amount (more room, bigger, smaller) is never already done. */
export const relativeAsk = /(增加|加大|加寬|更多|多一點|多一些|放大|大一點|大一些|更大|縮小|小一點|小一些|更小|減少|拉開|寬鬆|more|larger|bigger|smaller|increase|decrease)/i;
// A requirement is handled by an operation of its kind for the same note, for a note with the same
// words (a box selection sends one note per element; 2026-12-01 the model did both cards under note 1
// and note 2 was wrongly reported), or on one of its own targets.
export function unmetRequirements(answer: EditAnswer, applied: { n: number; op: string; id?: string }[], context: { instructions?: Record<number, string>; idOf?: (ref: string) => string | undefined } = {}): Requirement[] {
  const asked = new Set(answer.notes.filter((x) => x.question).map((x) => x.n));
  const words = (n: number) => context.instructions?.[n]?.trim();
  const sameNote = (a: number, b: number) => a === b || (!!words(a) && words(a) === words(b));
  return answer.requirements.filter((r) => {
    // "other": a part no operation can do; it is said (目前做不到), never silently dropped.
    if ((r.already && !relativeAsk.test(r.detail)) || asked.has(r.n)) return false;
    const targets = new Set(r.targets.map((t) => context.idOf?.(t)).filter(Boolean));
    return !applied.some((a) => opsFor[r.kind].includes(a.op) && (sameNote(a.n, r.n) || (a.id !== undefined && targets.has(a.id))));
  });
}
export type Requirement = z.infer<typeof RequirementSchema>;
export const EditAnswerSchema = z.object({
  requirements: z.array(RequirementSchema).max(40),
  ops: z.array(EditOpSchema).max(60),
  notes: z.array(z.object({ n: note, summary: words(40), question: z.string().max(40).nullable(), options: z.array(words(16)).max(4) }).strict()).max(20),
}).strict();
export type EditAnswer = z.infer<typeof EditAnswerSchema>;
/** The exact schema the model receives (strict structured output). */
export const editJSONSchema = toJSONSchema(EditAnswerSchema, { target: "draft-7" }) as Record<string, unknown>;

export type Refused = { n: number; op: string; ref?: string; reason: string };
type Scope = { n: number; sectionId: string; nodeIds?: string[] };

const plain = (s: string) => !/<\s*\/?[a-z!]|https?:|www\.|javascript:|\bon[a-z]+\s*=|[\u0000-\u0008\u000b-\u001f\u007f]/i.test(s);
const squash = (s: string) => s.replace(/[\s，。、！？「」『』：；,.!?:;"'()（）]/g, "");
/** Text that only repeats the owner's instruction is not copy (「這裡放一句社員的心得」 is not a quote). */
/** Words the owner dictated: after a colon, or in quotes (「…」, “…”, "…"). */
export function dictated(instruction: string): string[] {
  const quoted = [...instruction.matchAll(/[「『“"]([^」』”"]{2,200})[」』”"]/g)].map((m) => m[1]);
  const afterColon = instruction.split(/[：:]/).slice(1).map((x) => x.replace(/[「『“"」』”"]/g, ""));
  return [...quoted, ...afterColon].map((x) => x.trim()).filter((x) => x.length >= 2);
}
export function echoesInstruction(content: string, instruction: string) {
  const a = squash(content), b = squash(instruction);
  if (!a || !b) return false;
  // Copy the owner dictated is the owner's copy, not an echo (2026-12-01: 「加一張卡片說明外帶：所有飲品都能
  // 外帶，自備杯子折五元」 lost its body). Only the instruction around it can be echoed.
  const own = dictated(instruction).map(squash).filter(Boolean);
  if (own.some((d) => d.includes(a) || (a.includes(d) && d.length >= 4))) return false;
  if (a === b || b.includes(a) && a.length >= 6 || a.includes(b) && b.length >= 6) return true;
  return /^(這裡|此處|請|幫我|改成|加上|放一句|放一段)/.test(a) && [...b].filter((ch) => a.includes(ch)).length / b.length > 0.7;
}

const textTypes = new Set(["heading", "paragraph", "button"]);
const boxTypes = new Set(["container", "stack", "grid", "card"]);

/**
 * Applies the operations to copies of the target sections. Each operation must name a note, stay in
 * that note's section (and, for a selection, its selected elements — layout operations may also
 * reach the containers holding them), and fit the element's type. A section whose result breaks the
 * trusted checks (finishSection) is refused as a whole, with the reason.
 */
export function applyEditOps(page: PageSpec, scopes: Scope[], answer: EditAnswer, instructions: Record<number, string> = {}, newId: () => string = () => crypto.randomUUID()) {
  const site = compactSite(page);
  const refused: Refused[] = [], applied: { n: number; op: string; id: string }[] = [];
  const originals = new Map<string, PageNode>();
  const working = new Map<string, PageNode>();
  for (const s of scopes) {
    const original = [...page.sections, ...(page.subpages ?? []).flatMap((p) => p.sections)].find((x) => x.id === s.sectionId);
    if (original && !working.has(s.sectionId)) { originals.set(s.sectionId, original); working.set(s.sectionId, structuredClone(original)); }
  }
  const index = (root: PageNode) => {
    const byId = new Map<string, { node: PageNode; parent?: PageNode }>();
    (function walk(n: PageNode, parent?: PageNode) { byId.set(n.id, { node: n, parent }); n.children?.forEach((c) => walk(c, n)); })(root);
    return byId;
  };
  const within = (ids: Set<string>, byId: Map<string, { node: PageNode; parent?: PageNode }>, id: string, upward: boolean) => {
    // Selected, inside a selected element, or (for layout) a container holding a selected element.
    for (let cur: string | undefined = id; cur; cur = byId.get(cur)?.parent?.id) if (ids.has(cur)) return true;
    if (upward) { const inside = new Set<string>(); for (const sel of ids) for (let cur: string | undefined = sel; cur; cur = byId.get(cur)?.parent?.id) inside.add(cur); return inside.has(id); }
    return false;
  };
  for (const op of answer.ops) {
    const scope = scopes.find((s) => s.n === op.n);
    const refuse = (reason: string) => { refused.push({ n: op.n, op: op.op, ref: "ref" in op ? op.ref : undefined, reason }); };
    if (!scope) { refuse("沒有對應的註解"); continue; }
    const root = working.get(scope.sectionId)!;
    const byId = index(root);
    const idOf = (r: string) => { const id = site.idOf(r); return id && byId.has(id) ? id : undefined; };
    const targetRef = "ref" in op ? op.ref : op.parent;
    const id = idOf(targetRef);
    if (!id) { refuse("不在這一區"); continue; }
    const layoutOp = op.op === "set_columns" || op.op === "set_style" || op.op === "set_motion" || op.op === "set_image_size" || op.op === "set_disclosure";
    if (scope.nodeIds?.length && !within(new Set(scope.nodeIds), byId, id, layoutOp || op.op === "add")) { refuse("超出選取範圍"); continue; }
    const { node, parent } = byId.get(id)!;
    const lock = originals.get(scope.sectionId)!.lock;
    const ask = instructions[op.n] ?? "";
    switch (op.op) {
      case "set_text": {
        if (!textTypes.has(node.type)) { refuse("這個元件沒有可改的文字"); continue; }
        if (!plain(op.content)) { refuse("文字含有不允許的內容"); continue; }
        if (echoesInstruction(op.content, ask)) { refuse("內容只是重複你的指示，不是文案"); continue; }
        node.content = op.content.trim();
        break;
      }
      case "set_text_style": {
        if (!textTypes.has(node.type) && node.type !== "card") { refuse("這個元件沒有文字樣式"); continue; }
        const next = { ...(node.text ?? {}) } as NonNullable<PageNode["text"]>;
        if (op.size !== null) {
          // The size must move the way the note asked, from the size on screen (when it is known).
          const asked = answer.requirements.filter((r) => r.n === op.n && r.kind === "text_size").map((r) => r.detail).join(" ") || instructions[op.n] || "";
          const now = node.text?.size;
          const up = /(放大|大一點|大一些|加大|更大|larger|bigger)/i.test(asked), down = /(縮小|小一點|小一些|更小|smaller)/i.test(asked);
          next.size = now !== undefined && up && !down && op.size <= now ? Math.min(120, Math.round(now * 1.2))
            : now !== undefined && down && !up && op.size >= now ? Math.max(12, Math.round(now / 1.2))
            : op.size;
        }
        if (op.color !== null) next.color = op.color;
        if (op.bold !== null) next.bold = op.bold;
        if (op.italic !== null) next.italic = op.italic;
        if (op.font !== null) next.font = op.font;
        if (op.align !== null) next.align = op.align;
        node.text = next;
        break;
      }
      case "set_image": {
        if (node.type !== "image") { refuse("不是圖片"); continue; }
        const src = site.pictureOf(op.image);
        if (!src) { refuse("沒有這張圖片"); continue; }
        node.src = src;
        if (op.alt) node.alt = op.alt;
        break;
      }
      case "set_columns": {
        if (node.type !== "grid") { refuse("只有網格可以改欄數"); continue; }
        if (lock?.layout) { refuse("這一區的排版已鎖定"); continue; }
        node.columns = op.columns as 1 | 2 | 3;
        // A section laid out from the draft draws its own arrangement: change it there too, or the
        // new column count would never show (2026-11-29: "two per row" stayed three per row).
        const arrangement = root.sectionLayout?.arrangement;
        if (arrangement && layoutHost(root).id === node.id)
          root.sectionLayout = { ...root.sectionLayout!, arrangement: op.columns === 1 ? { mode: "stack", gap: "gap" in arrangement ? arrangement.gap : "medium" } : { mode: "grid", columns: op.columns as 2 | 3, gap: "gap" in arrangement ? arrangement.gap : "medium", mobile: "stack" } };
        break;
      }
      case "set_image_size": {
        if (lock?.layout) { refuse("這一區的排版已鎖定"); continue; }
        // The pictures concerned: the image itself, or the images inside the grid / box named.
        const pics: PageNode[] = [];
        (function walk(n: PageNode) { if (n.type === "image") pics.push(n); n.children?.forEach(walk); })(node);
        if (!pics.length) { refuse("這裡沒有圖片"); continue; }
        const grid = node.type === "grid" ? node : node.type === "image" && parent?.type === "grid" ? parent : undefined;
        // The content area that holds them: its width decides how large a row of pictures can be.
        let box: PageNode | undefined = grid ?? parent;
        for (let cur = box; cur; cur = byId.get(cur.id)?.parent) if (cur.type === "container") { box = cur; break; }
        // A section laid out from the draft draws the row from its arrangement: its gap and width
        // are the ones that show (2026-11-30: changing only the grid's gap changed nothing on screen).
        const arranged = grid && root.sectionLayout?.arrangement && layoutHost(root).id === grid.id ? root.sectionLayout : undefined;
        if (op.size === "larger" && arranged) {
          const a = arranged.arrangement!;
          // A tighter gap alone grows a three-up row by about 5% (40 → 12 px), too little to see, so
          // the row also spans the page; a row that already does needs fewer per row to grow.
          const tighter = "gap" in a && a.gap !== "small";
          if (tighter || !arranged.fullBleed) { root.sectionLayout = { ...arranged, fullBleed: true, arrangement: (tighter ? { ...a, gap: "small" } : a) as typeof a }; break; }
          refuse("圖片已經是這個排列下最大的了；要更大需要減少每排的張數"); continue;
        }
        if (op.size === "larger") {
          let grew = false;
          if (grid && grid.children!.length > 1 && (grid.style?.gap ?? "medium") !== "small" && grid.style?.gap !== "none") { grid.style = { ...grid.style, gap: "small" }; grew = true; }
          if (box && box.style?.width !== "full") { box.style = { ...box.style, width: box.style?.width === "narrow" ? "content" : "full" }; grew = true; }
          // A single picture (not in a shared row) grows its drawn frame, keeping the shape.
          if (!grid && pics.length === 1 && pics[0].frame) { const f = pics[0].frame; const k = Math.min(1.3, 1400 / f.w); if (k > 1.02) { pics[0].frame = { w: Math.round(f.w * k), h: Math.round(f.h * k) }; grew = true; } }
          if (!grew) { refuse("圖片已經是這個排列下最大的了；要更大需要減少每排的張數"); continue; }
        } else {
          let shrank = false;
          if (box && box.style?.width !== "narrow") { box.style = { ...box.style, width: box.style?.width === "full" ? "content" : "narrow" }; shrank = true; }
          if (!grid && pics.length === 1 && pics[0].frame) { const f = pics[0].frame; pics[0].frame = { w: Math.max(8, Math.round(f.w * 0.8)), h: Math.max(8, Math.round(f.h * 0.8)) }; shrank = true; }
          if (!shrank) { refuse("圖片已經是最小的寬度"); continue; }
        }
        break;
      }
      case "set_style": {
        const style = { ...node.style };
        if (op.gap !== null) style.gap = op.gap;
        if (op.padding !== null) style.padding = op.padding;
        if (op.align !== null) style.align = op.align;
        if (op.tone !== null) style.tone = op.tone;
        if (op.width !== null) style.width = op.width;
        // "More room" on a section already at the largest step: real pixels above the theme's
        // largest (about 104-120 px), in steps, up to the limit; past it, said plainly.
        if (op.padding === "large" && node.style?.padding === "large" && node.type === "section") {
          const now = node.space?.padBlock;
          if (now !== undefined && now >= 240) { refuse("上下留白已經是最大了"); continue; }
          node.space = { ...node.space, padBlock: now === undefined ? 140 : Math.min(240, now + 36) };
        }
        node.style = style;
        break;
      }
      case "set_disclosure": {
        if (lock?.motion) { refuse("這一區的動畫已鎖定"); continue; }
        const cards = (function all(x: PageNode): PageNode[] { return x.type === "card" ? [x] : (x.children ?? []).flatMap(all); })(node).filter((c) => (c.children?.length ?? 0) >= 2);
        if (!cards.length) { refuse("這裡沒有「標題加內容」的卡片可以展開收合"); continue; }
        let changed = 0;
        for (const c of cards) {
          const has = c.effects.some((e) => e.presetId === "disclosure-panel");
          if (!op.on) { if (has) { c.effects = c.effects.filter((e) => e.presetId !== "disclosure-panel"); changed++; } continue; }
          if (has) continue;
          // A card opens and closes on its own; other card motions would fight it.
          const kept = c.effects.filter((e) => !combinationReason([{ presetId: e.presetId }, { presetId: "disclosure-panel" }]));
          if (targetReason(c, "disclosure-panel", 1)) continue;
          c.effects = [...kept, createMotion("disclosure-panel", c.id)]; changed++;
        }
        if (!changed) { refuse(op.on ? "這些卡片已經可以展開收合" : "這些卡片本來就沒有收合"); continue; }
        break;
      }
      case "set_motion": {
        if (lock?.motion) { refuse("這一區的動畫已鎖定"); continue; }
        const entrance = (n: PageNode) => n.effects.filter((e) => !(rewriteMotions as readonly string[]).includes(e.presetId));
        if (op.motion === null) { node.effects = entrance(node); node.children?.forEach((c) => (c.effects = entrance(c))); break; }
        const kids = boxTypes.has(node.type) ? node.children ?? [] : [];
        if (op.order === "one_by_one" && kids.length >= 2) {
          // One after another: each item enters with a growing delay (works inside any layout).
          const motion: MotionId = op.motion === "stagger-reveal" || op.motion === "float-idle" ? "fade-in" : op.motion;
          kids.forEach((c, i) => {
            const m = createMotion(motion, c.id);
            if ("delayMs" in m.validatedControls) m.validatedControls = { ...m.validatedControls, delayMs: Math.min(1000, i * 120) };
            c.effects = [...entrance(c), m];
          });
        } else {
          const m = op.motion as MotionId;
          if (targetReason(node, m, 1)) { refuse("這個動畫不適合這個元件"); continue; }
          node.effects = [...entrance(node), createMotion(m, node.id)];
        }
        break;
      }
      case "add": {
        if (!boxTypes.has(node.type) && node.type !== "section") { refuse("只能加進容器裡"); continue; }
        if (lock?.text && op.type !== "image") { refuse("這一區的文字已鎖定"); continue; }
        if (!plain(op.content)) { refuse("文字含有不允許的內容"); continue; }
        if (echoesInstruction(op.content, ask)) { refuse("內容只是重複你的指示，不是文案"); continue; }
        let host = node.type === "section" ? node.children?.find((c) => c.type === "container") ?? node : node;
        // A new card goes where the other cards are, and looks like them (2026-12-01: 「加一張卡片」 could
        // only become a bare paragraph squeezed into the card grid).
        const cardRow = (n: PageNode): PageNode | undefined => n.children?.some((c) => c.type === "card") ? n : n.children?.map(cardRow).find(Boolean);
        if (op.type === "card") host = cardRow(host) ?? cardRow(root) ?? host;
        const made: Record<string, unknown> = { id: newId(), type: op.type, style: { gap: "medium", padding: "none", align: "start", tone: "plain", width: "full" }, effects: [] };
        if (op.type === "card") {
          const sibling = host.children?.find((c) => c.type === "card");
          const [title, ...rest] = op.content.trim().split(/\n+/);
          const line = (content: string): PageNode => ({ id: newId(), type: "paragraph", content: content.trim(), style: { gap: "medium", padding: "none", align: "start", tone: "plain", width: "full" }, effects: [] }) as PageNode;
          Object.assign(made, { style: sibling ? { ...sibling.style } : { gap: "medium", padding: "medium", align: "start", tone: "soft", width: "full" }, children: [line(title), ...(rest.join(" ").trim() ? [line(rest.join(" "))] : [])] });
        } else if (op.type === "image") {
          const src = op.image && site.pictureOf(op.image);
          if (!src) { refuse("新圖片需要網站上已有的圖片"); continue; }
          Object.assign(made, { src, alt: op.content });
        } else {
          made.content = op.content.trim();
          if (op.type === "heading") made.level = op.level ?? 2;
          if (op.type === "button") {
            const href = op.link?.startsWith("#e") ? (site.idOf(op.link.slice(1)) && "#" + site.idOf(op.link.slice(1))) : op.link ? site.linkOf(op.link) : undefined;
            if (!href) { refuse("按鈕需要網站上已有的連結"); continue; }
            made.href = href;
          }
        }
        const kids = host.children ?? (host.children = []);
        const at = op.after ? kids.findIndex((c) => c.id === idOf(op.after!)) : -1;
        kids.splice(at >= 0 ? at + 1 : kids.length, 0, made as unknown as PageNode);
        applied.push({ n: op.n, op: op.op, id: made.id as string });
        continue;
      }
      case "remove": {
        if (node.id === root.id || !parent) { refuse("不能刪掉整個區塊"); continue; }
        if (lock?.text && textTypes.has(node.type) || lock?.assets && node.type === "image") { refuse("這個元件已鎖定"); continue; }
        parent.children = parent.children!.filter((c) => c.id !== node.id);
        break;
      }
      case "move": {
        const to = idOf(op.parent);
        const dest = to && byId.get(to)?.node;
        if (!dest || !boxTypes.has(dest.type) || !parent || node.id === root.id) { refuse("不能移到那裡"); continue; }
        if (lock?.layout) { refuse("這一區的排版已鎖定"); continue; }
        parent.children = parent.children!.filter((c) => c.id !== node.id);
        const kids = dest.children ?? (dest.children = []);
        const at = op.after ? kids.findIndex((c) => c.id === idOf(op.after!)) : -1;
        kids.splice(at >= 0 ? at + 1 : kids.length, 0, node);
        break;
      }
    }
    applied.push({ n: op.n, op: op.op, id });
  }
  const sections: PageNode[] = [];
  for (const [sectionId, built] of working) {
    const touched = applied.some((a) => scopes.find((s) => s.n === a.n)?.sectionId === sectionId);
    if (!touched) continue;
    try { sections.push(finishSection(page, originals.get(sectionId)!, built)); }
    catch (e) {
      if (!(e instanceof RewriteError)) throw e;
      // The whole section stays as it was; its operations are reported as not applied.
      for (const a of applied.filter((x) => scopes.find((s) => s.n === x.n)?.sectionId === sectionId)) refused.push({ n: a.n, op: a.op, reason: "套用後不符合規則：" + e.message.slice(0, 40) });
    }
  }
  return { sections, refused, applied: applied.filter((a) => sections.some((s) => s.id === scopes.find((x) => x.n === a.n)?.sectionId)) };
}
