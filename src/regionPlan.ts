import { toJSONSchema, z } from "zod";
import { CanvasSchema, createNode, pageOfNode, type CanvasNode, type CanvasSpec } from "./spec";
import { createMotion, combinationReason, targetReason } from "./motion";
import { motionIds, type MotionId } from "./motionCatalog";
import { localAssets } from "./pageSpec";
import { compactSchema, withDefs } from "./outline";
import { expandBrief, factKinds, inventedFacts, ModelBriefSchema } from "./smartFill";

// 圈選生成 (draw to generate). The author circles or drags an area of the draft and says what
// should go there. The model answers in fixed choices and short text for that area only; trusted
// code turns the answer into ordinary draft elements (new ids), checks every one, and never touches
// anything outside the area or anything locked. The author sees a preview and accepts it as one
// undo step. Areas can also be saved and sent together in one request.

export { RegionSchema, type Region } from "./regionSchema";
import { RegionSchema, type Region } from "./regionSchema";

/** Elements an area covers: at least 40% of the element lies inside it. */
export function nodesIn(spec: CanvasSpec, box: Pick<Region, "x" | "y" | "width" | "height" | "pageId">) {
  return spec.nodes.filter((n) => {
    if (spec.metadata.pages && pageOfNode(spec, n) !== box.pageId) return false;
    const w = Math.min(n.x + n.width, box.x + box.width) - Math.max(n.x, box.x);
    const h = Math.min(n.y + n.height, box.y + box.height) - Math.max(n.y, box.y);
    return w > 0 && h > 0 && (w * h) / (n.width * n.height) >= 0.4;
  });
}

/** An area from a stroke: its bounding box (a loose circle, a line or a dragged rectangle all work). */
export function regionFrom(spec: CanvasSpec, points: [number, number][], pageId: string | null, instruction = "x"): Omit<Region, "instruction"> & { instruction: string } | null {
  if (points.length < 2) return null;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.max(0, Math.round(Math.min(...xs))), y = Math.max(0, Math.round(Math.min(...ys)));
  const right = Math.min(1440, Math.round(Math.max(...xs))), bottom = Math.min(spec.metadata.height, Math.round(Math.max(...ys)));
  if (right - x < 24 || bottom - y < 24) return null;
  const step = Math.max(1, Math.ceil(points.length / 48));
  const box = { x, y, width: right - x, height: bottom - y, pageId };
  return { id: crypto.randomUUID(), ...box, points: points.filter((_, i) => i % step === 0).slice(0, 48).map(([a, b]) => [Math.round(a), Math.round(b)] as [number, number]), nodeIds: nodesIn(spec, box).map((n) => n.id), instruction };
}

/** "empty", "existing" or "mixed": what the author's area holds. */
export function regionKind(spec: CanvasSpec, r: Region) {
  const inside = nodesIn(spec, r);
  if (!inside.length) return "empty" as const;
  const covered = inside.reduce((s, n) => s + Math.min(n.width * n.height, r.width * r.height), 0);
  return covered / (r.width * r.height) > 0.55 ? "existing" as const : "mixed" as const;
}

const short = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);

/** What the model sees: per area its size, kind, the elements in it (refs, no ids) and neighbours. */
export function regionInput(spec: CanvasSpec, regions: Region[]) {
  const brief = spec.metadata.brief;
  return {
    canvas: { width: 1440, height: spec.metadata.height },
    ...(brief ? { brief: Object.fromEntries(Object.entries({ audience: brief.audience, purpose: brief.purpose, mood: brief.mood, focus: brief.focus, taste: brief.taste?.slice(0, 4), art: brief.inspiration?.params?.slice(0, 6) }).filter(([, v]) => v && (!Array.isArray(v) || v.length))) } : {}),
    regions: regions.map((r, i) => {
      const inside = nodesIn(spec, r);
      const near = spec.nodes.filter((n) => !inside.includes(n) && (!spec.metadata.pages || pageOfNode(spec, n) === r.pageId) && n.y + n.height > r.y - 320 && n.y < r.y + r.height + 320).slice(0, 8);
      return {
        n: i + 1,
        box: { x: r.x, y: r.y, w: r.width, h: r.height },
        kind: regionKind(spec, r),
        instruction: r.instruction,
        elements: inside.map((n, k) => ({ ref: `e${k + 1}`, type: n.type, x: n.x - r.x, y: n.y - r.y, w: n.width, h: n.height, ...(n.type !== "image" && n.type !== "media" ? { text: short(n.content, 40) } : {}), ...(n.locked ? { locked: true } : {}), ...(n.effects.length ? { motions: n.effects.map((e) => e.presetId) } : {}) })),
        nearby: near.map((n) => ({ type: n.type, above: n.y < r.y, ...(n.type !== "image" ? { text: short(n.content, 20) } : {}) })),
      };
    }),
  };
}

const MotionSchema = z.enum(motionIds).nullable();
const AddSchema = z.object({
  type: z.enum(["heading", "text", "button", "image", "card"]),
  // Position and size inside the area, in canvas pixels from its top-left corner.
  x: z.number().int().min(0).max(1440), y: z.number().int().min(0).max(4800),
  w: z.number().int().min(24).max(1440), h: z.number().int().min(24).max(4800),
  text: z.string().trim().max(300),
  size: z.enum(["large", "medium", "small"]).nullable(),
  image: ModelBriefSchema.omit({ ref: true }).nullable(),
  motion: MotionSchema,
}).strict();
const ChangeSchema = z.object({
  ref: z.string().regex(/^e\d{1,2}$/),
  x: z.number().int().min(0).max(1440), y: z.number().int().min(0).max(4800),
  w: z.number().int().min(24).max(1440), h: z.number().int().min(24).max(4800),
  align: z.enum(["start", "center", "end"]).nullable(),
  motion: MotionSchema,
}).strict();
export const RegionPlanSchema = z.object({
  n: z.number().int().min(1).max(12),
  // One Traditional Chinese line saying what was made.
  summary: z.string().trim().max(60),
  // When the request does not fit the area: the size it needs (the author decides).
  grow: z.object({ w: z.number().int().min(24).max(1440), h: z.number().int().min(24).max(4800), why: z.string().trim().max(60) }).strict().nullable(),
  add: z.array(AddSchema).max(12),
  change: z.array(ChangeSchema).max(12),
  pending: z.array(z.enum(factKinds)).max(6),
}).strict();
export const RegionAnswerSchema = z.object({ regions: z.array(RegionPlanSchema).max(12) }).strict();
export type RegionPlan = z.infer<typeof RegionPlanSchema>;
export const regionJSONSchema = withDefs(compactSchema(toJSONSchema(RegionAnswerSchema, { target: "draft-7" }))) as Record<string, unknown>;

export const RegionRequestSchema = z.object({
  requestId: z.string().uuid(),
  canvasSpec: CanvasSchema,
  // One request for one area, or up to six saved areas together.
  regions: z.array(RegionSchema).min(1).max(6),
}).strict();

const headingSize = { large: 56, medium: 40, small: 28 } as const;

export type RegionResult = { spec: CanvasSpec; added: string[]; changed: string[]; refused: string[]; grow: RegionPlan["grow"]; summary: string };

/**
 * Applies one area's plan to the draft. New elements get new ids, stay inside the area, never
 * cover a locked element, and invented facts are refused. Changes reach only unlocked elements
 * that are inside the area, and keep them inside it. Everything else stays exactly as it was.
 */
export function applyRegionPlan(spec: CanvasSpec, region: Region, plan: RegionPlan): RegionResult {
  const inside = nodesIn(spec, region);
  const refused: string[] = [];
  const box = { x: region.x, y: region.y, r: region.x + region.width, b: region.y + region.height };
  const fit = (x: number, y: number, w: number, h: number) => {
    const width = Math.min(w, region.width), height = Math.min(h, region.height);
    return { x: Math.min(Math.max(box.x, box.x + x), box.r - width), y: Math.min(Math.max(box.y, box.y + y), box.b - height), width, height };
  };
  const locked = inside.filter((n) => n.locked);
  const overlaps = (a: { x: number; y: number; width: number; height: number }, n: CanvasNode) => a.x < n.x + n.width && a.x + a.width > n.x && a.y < n.y + n.height && a.y + a.height > n.y;
  const groupId = crypto.randomUUID();
  const added: CanvasNode[] = [];
  const ai: NonNullable<CanvasSpec["metadata"]["aiContent"]> = {};
  for (const a of plan.add) {
    const place = fit(a.x, a.y, a.w, a.h);
    if (locked.some((n) => overlaps(place, n))) { refused.push(`${a.type}：會蓋住鎖定的元件`); continue; }
    const facts = a.type === "image" ? inventedFacts(a.image?.alt ?? "") : inventedFacts(a.text);
    if (facts.length) { refused.push(`${a.type}：寫了沒提供的資訊`); continue; }
    const base = createNode(a.type, place.x, place.y, spec.metadata.height);
    const node: CanvasNode = {
      ...base, ...place, groupId,
      ...(region.pageId && spec.metadata.pages ? { pageId: region.pageId } : {}),
      content: a.type === "image" ? (a.image?.alt || "圖片") : a.text || base.content,
      ...(a.type === "heading" && a.size ? { textStyle: { size: headingSize[a.size] } } : {}),
    } as CanvasNode;
    if (a.type === "image") { node.assetId = localAssets[0]; if (a.image) ai[node.id] = { kind: "image-brief", brief: expandBrief({ ref: "b1", ...a.image }) }; }
    else ai[node.id] = { kind: "proposed" };
    if (a.motion) {
      if (targetReason(node, a.motion as MotionId) || combinationReason([{ presetId: a.motion }])) refused.push(`${a.motion}：不適合這個元件`);
      else node.effects = [createMotion(a.motion as MotionId, node.id)];
    }
    added.push(node);
  }
  // Buttons start linked to the area's first heading (the author can change it).
  const heading = added.find((n) => n.type === "heading");
  for (const n of added) if (n.type === "button") n.href = heading ? "#" + heading.id : null;
  const byRef = new Map(inside.map((n, k) => [`e${k + 1}`, n]));
  const changes = new Map<string, CanvasNode>();
  for (const c of plan.change) {
    const n = byRef.get(c.ref);
    if (!n) { refused.push(`${c.ref}：不在圈選範圍內`); continue; }
    if (n.locked) { refused.push(`${c.ref}：已鎖定，沒有修改`); continue; }
    let next: CanvasNode = { ...n, ...fit(c.x, c.y, c.w, c.h) };
    if (c.align && ["heading", "text", "button", "card"].includes(n.type)) next = { ...next, textStyle: { ...(n.textStyle ?? {}), align: c.align } } as CanvasNode;
    if (c.motion && !n.effects.some((e) => e.presetId === c.motion)) {
      if (targetReason(n, c.motion as MotionId) || combinationReason([...n.effects, { presetId: c.motion }])) refused.push(`${c.motion}：不適合這個元件`);
      else next = { ...next, effects: [...n.effects, createMotion(c.motion as MotionId, n.id)] };
    }
    changes.set(n.id, next);
  }
  const candidate = {
    ...spec,
    nodes: [...spec.nodes.map((n) => changes.get(n.id) ?? n), ...added],
    metadata: { ...spec.metadata, ...(Object.keys(ai).length ? { aiContent: { ...(spec.metadata.aiContent ?? {}), ...ai } } : {}) },
  };
  const checked = CanvasSchema.safeParse(candidate);
  if (!checked.success) return { spec, added: [], changed: [], refused: [...refused, "結果不符合畫布規則，沒有套用"], grow: plan.grow, summary: plan.summary };
  return { spec: checked.data, added: added.map((n) => n.id), changed: [...changes.keys()], refused, grow: plan.grow, summary: plan.summary };
}

/** Everything outside the areas is unchanged (checked before the preview is shown). */
export function onlyInside(before: CanvasSpec, after: CanvasSpec, regions: Region[]) {
  const allowed = new Set(regions.flatMap((r) => nodesIn(before, r).filter((n) => !n.locked).map((n) => n.id)));
  const was = new Map(before.nodes.map((n) => [n.id, n]));
  const same = (a: unknown, b: unknown): boolean => {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined), kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  };
  return after.nodes.every((n) => !was.has(n.id) || allowed.has(n.id) || same(n, was.get(n.id))) && before.nodes.every((n) => after.nodes.some((m) => m.id === n.id));
}
