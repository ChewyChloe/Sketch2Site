import { z } from "zod";
import { combinationReason, createMotion, targetReason, type MotionInstance } from "./motion";
import { libraryMotionIds, motionCatalog, type MotionId } from "./motionCatalog";
import { navStyles, type NavStyle, type PageNode, type PageSpec } from "./pageSpec";
import { stageSceneLabels, stageScenes, stageSceneSection } from "./stageScenes";
import { ixBuilds, ixCuts, ixMarks, ixOpens, IxCarrySchema, IxScreenSchema, IxShotSchema } from "./ixStaging";
import { WorldFillSchema, WorldPropSchema, worldLightLabels, worldLights, worldShelfLabels, worldShelves, worldWallLabels, worldWalls } from "./worlds";

// Motion and interaction per design direction (2026-12-01). Each direction decides how its site
// moves: a preset from the library, or a motion the AI designs itself ("ai-motion": a start pose
// in plain numbers that trusted code plays; no model output ever runs as code). Picks name a
// slot (which elements), say why, and may cite the reference they learned it from. Trusted code
// places them only where the element allows it and the owner has not set a motion; a pick that
// reaches nothing is reported, never claimed.

export const motionSlots = ["hero-title", "hero-image", "headings", "buttons", "images", "cards", "card-groups", "gallery", "sections"] as const;
export type MotionSlot = (typeof motionSlots)[number];
export const slotLabels: Record<MotionSlot, string> = {
  "hero-title": "首屏標題", "hero-image": "首屏照片", headings: "各區標題", buttons: "按鈕", images: "照片",
  cards: "卡片", "card-groups": "卡片群組", gallery: "照片展示區", sections: "各個區塊",
};
// Library presets the AI may place (finished ones). ai-motion is chosen through `custom`.
export const pickableMotionIds = libraryMotionIds.filter((id) => motionCatalog[id].status === "DONE") as [MotionId, ...MotionId[]];

// Interactive set pieces, one per section (2026-12-01, owner: "why is only the opening an
// interactive piece?"). Each works on a whole section: a group of cards or pictures, the pictures
// one by one, or the section itself.
export const sectionPieces = ["pinned-story-panels", "card-stack-shuffle", "horizontal-scroll-gallery", "card-deck-fan", "sticky-section-morph", "grid-diagonal-turn", "layered-parallax", "perspective-tilt", "dolly-frame", "cinematic-image-pan", "cursor-trail-particles"] as const satisfies readonly MotionId[];
export type SectionPiece = (typeof sectionPieces)[number];
const pieceOnImages = new Set<SectionPiece>(["perspective-tilt", "dolly-frame", "cinematic-image-pan"]);
const pieceOnSection = new Set<SectionPiece>(["cursor-trail-particles"]);
// Every site gets all three kinds, in this order (owner, 2026-12-01): a whole-site 3D world, a flat
// site with interactive pieces and motion, and a flat site with motion only.
export const directionKinds = ["world", "interactive", "motion"] as const;
export type DirectionKind = (typeof directionKinds)[number];
export const directionKindLabels: Record<DirectionKind, string> = { world: "3D 世界", interactive: "互動＋動畫", motion: "純動畫" };
const num = (min: number, max: number) => z.number().min(min).max(max);
/** A motion the AI designs: the start pose (or, for hover and loop, the pose it moves to). */
export const AiMotionAnswerSchema = z
  .object({
    name: z.string().trim().min(1).max(12),
    trigger: z.enum(["load", "in-view", "scroll", "hover", "loop"]),
    fromX: num(-200, 200), fromY: num(-200, 200), fromScale: num(0.3, 2), fromRotate: num(-60, 60),
    fromRotateX: num(-90, 90), fromRotateY: num(-90, 90), fromOpacity: num(0, 1), fromBlur: num(0, 24),
    clip: z.enum(["none", "up", "down", "left", "right", "center", "circle"]),
    origin: z.enum(["center", "top", "bottom", "left", "right"]),
    durationMs: num(150, 4000), delayMs: num(0, 2000),
    easing: z.enum(["smooth", "linear", "ease-out", "back", "spring", "steps"]),
    staggerMs: num(0, 400),
  })
  .strict();
export type AiMotionAnswer = z.infer<typeof AiMotionAnswerSchema>;
const text = (max: number) => z.string().trim().min(1).max(max);
export const MotionPickAnswerSchema = z
  .object({
    slot: z.enum(motionSlots),
    preset: z.enum(pickableMotionIds).nullable(),
    custom: AiMotionAnswerSchema.nullable(),
    why: text(30),
    ref: z.string().trim().max(40).nullable(),
  })
  .strict();
/** What the model answers per direction: up to six picks and the page-level interactions. */
export const DirectionMotionAnswerSchema = z
  .object({
    picks: z.array(MotionPickAnswerSchema).max(6),
    nav: z.enum(navStyles).nullable(),
    galleryViews: z.boolean(),
    // A 3D signature scene drawn with three.js (stageScene.ts), or null.
    scene: z.object({ kind: z.enum(stageScenes), strength: num(0.2, 1), why: text(30), ref: z.string().trim().max(40).nullable() }).strict().nullable(),
    refs: z.array(z.object({ name: text(40), learned: text(30) }).strict()).max(2),
        // The whole site as one 3D world (worldScene.ts), only when it truly suits this site; else null.
    world: z.object({ light: z.enum(worldLights), shelves: z.enum(worldShelves), wall: z.enum(worldWalls), stock: WorldFillSchema, props: z.array(WorldPropSchema).max(12), why: text(30) }).strict().nullable().default(null),
    // The interactive kind's idea: the site's own action as something the visitor does (Interact.tsx).
    idea: z.object({ verb: text(8), options: z.array(z.object({ label: text(10), line: text(24), close: text(24) }).strict()).min(2).max(4), screens: z.array(IxScreenSchema).min(1).max(8), shots: z.array(IxShotSchema).max(6), carry: IxCarrySchema.nullable(), why: text(30) }).strict().nullable().default(null),
    // This direction's own opening words, a different angle from the other two.
    copy: z.object({ headline: text(30), sub: text(48) }).strict().nullable().default(null),
  })
  .strict();
export type DirectionMotionAnswer = z.infer<typeof DirectionMotionAnswerSchema>;

/** Kept on a direction (and on the site): what was asked, already checked. */
export const MotionPickSchema = z
  .object({
    slot: z.enum(motionSlots),
    preset: z.enum(pickableMotionIds).optional(),
    custom: AiMotionAnswerSchema.optional(),
    why: text(30),
    ref: z.string().max(40).optional(),
  })
  .strict();
export type MotionPick = z.infer<typeof MotionPickSchema>;
export const DirectionMotionSchema = z
  .object({
    picks: z.array(MotionPickSchema).max(6),
    nav: z.enum(navStyles).optional(),
    galleryViews: z.boolean().optional(),
    scene: z.object({ kind: z.enum(stageScenes), strength: z.number().min(0.2).max(1), why: text(30), ref: z.string().max(40).optional() }).strict().optional(),
    refs: z.array(z.object({ name: text(40), learned: text(30), url: z.string().url().max(300).optional() }).strict()).max(2),
    pieces: z.array(z.object({ section: text(20), piece: z.enum(sectionPieces), why: text(30) }).strict()).max(6).optional(),
    world: z.object({ light: z.enum(worldLights), shelves: z.enum(worldShelves), wall: z.enum(worldWalls), stock: WorldFillSchema.optional(), props: z.array(WorldPropSchema).max(12).optional(), why: text(30) }).strict().optional(),
    // Which of the three kinds this direction is (set by its position, see asKind).
    kind: z.enum(directionKinds).optional(),
    idea: z.object({ verb: text(8), options: z.array(z.object({ label: text(10), line: text(24), close: text(24).optional() }).strict()).min(2).max(4), open: z.enum(ixOpens).optional(), mark: z.enum(ixMarks).optional(), cut: z.enum(ixCuts).optional(), build: z.enum(ixBuilds).optional(), screens: z.array(IxScreenSchema).max(8).optional(), shots: z.array(IxShotSchema).max(6).optional(), carry: IxCarrySchema.nullable().optional(), why: text(30) }).strict().optional(),
    copy: z.object({ headline: text(30), sub: text(48) }).strict().optional(),
  })
  .strict();
export type DirectionMotion = z.infer<typeof DirectionMotionSchema>;

/**
 * A direction's motion as one of the three kinds. The 3D one always has a world (the showroom
 * suits any subject when none was named); the flat ones never do, and only the interactive one
 * keeps its pieces.
 */
export function asKind(m: DirectionMotion | null, kind: DirectionKind): DirectionMotion {
  const { world, pieces, scene, idea, ...rest } = m ?? { picks: [], refs: [] };
  // The interactive one always has an idea to act out; a plain one stands in when none was given.
  if (kind === "interactive") return { ...rest, kind, ...(pieces ? { pieces } : {}), idea: idea ?? { verb: "換個畫面", options: [{ label: "第一眼", line: "先看看這裡" }, { label: "再看看", line: "換個角度" }, { label: "換一張", line: "還有這一面" }], why: "點一下，整個首屏跟著換" } };
  if (kind === "world") return { ...rest, kind, world: world ?? { light: "day", shelves: "objects", wall: "pictures", why: "用網站自己的照片佈置" } };
  return { ...rest, kind, ...(scene ? { scene } : {}) };
}

/** A known reference: a site the request named (inspiration board or design cases). */
export type KnownRef = { name: string; url?: string };
const plainWords = (s: string) => !/[<>{}`]|https?:|www\.|@/i.test(s);
const sameRef = (a: string, b: string) => {
  const k = (s: string) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").trim();
  return k(a) === k(b) || k(a).includes(k(b)) || k(b).includes(k(a));
};
/**
 * The model's answer, cleaned: a pick needs exactly one of preset or custom; references survive
 * only when they name a site the request gave (nothing invented), with that site's address.
 */
export function cleanDirectionMotion(input: unknown, known: readonly KnownRef[]): DirectionMotion | null {
  // Answers saved before set pieces existed have none.
  const parsed = DirectionMotionAnswerSchema.safeParse(input);
  if (!parsed.success) return null;
  const a = parsed.data;
  const find = (name: string | null) => (name ? known.find((k) => sameRef(k.name, name) || (k.url && sameRef(k.url, name))) : undefined);
  const picks: MotionPick[] = a.picks.flatMap((p) => {
    if (!!p.preset === !!p.custom || !plainWords(p.why) || (p.custom && !plainWords(p.custom.name))) return [];
    const ref = find(p.ref)?.name;
    return [{ slot: p.slot, ...(p.preset ? { preset: p.preset } : {}), ...(p.custom ? { custom: p.custom } : {}), why: p.why, ...(ref ? { ref } : {}) }];
  });
  const refs = a.refs.flatMap((r) => { const k = find(r.name); return k && plainWords(r.learned) ? [{ name: k.name, learned: r.learned, ...(k.url ? { url: k.url } : {}) }] : []; });
  const scene = a.scene && plainWords(a.scene.why) ? { kind: a.scene.kind, strength: a.scene.strength, why: a.scene.why, ...(find(a.scene.ref)?.name ? { ref: find(a.scene.ref)!.name } : {}) } : undefined;
  const world = a.world && plainWords(a.world.why) ? a.world : undefined;
  const say = (x: string) => plainWords(x);
  const idea = a.idea && say(a.idea.verb) && say(a.idea.why) && a.idea.options.every((o) => say(o.label) && say(o.line) && say(o.close)) && (!a.idea.carry?.word || say(a.idea.carry.word)) ? a.idea : undefined;
  const copy = a.copy && say(a.copy.headline) && say(a.copy.sub) ? a.copy : undefined;
  return { picks, ...(world ? { world } : {}), ...(idea ? { idea } : {}), ...(copy ? { copy } : {}), ...(a.nav ? { nav: a.nav } : {}), ...(a.galleryViews ? { galleryViews: true } : {}), ...(scene ? { scene } : {}), refs };
}

const isHero = (s: PageNode) => s.role === "hero";
const cardGroup = (n: PageNode) => (n.type === "grid" || n.type === "stack" || n.type === "container") && (n.children?.filter((c) => c.type === "card").length ?? 0) >= 2;
/** The elements a slot names, section by section (locked sections and their motions are left alone). */
function slotTargets(page: PageSpec, slot: MotionSlot): PageNode[] {
  const out: PageNode[] = [];
  const sections = [...page.sections, ...(page.subpages ?? []).flatMap((p) => p.sections)];
  for (const s of sections) {
    if (s.lock?.motion) continue;
    const walk = (n: PageNode, depth: number) => {
      const hero = isHero(s);
      const hit =
        (slot === "sections" && depth === 0) ||
        (slot === "hero-title" && hero && n.type === "heading" && n.level === 1) ||
        (slot === "hero-image" && hero && n.type === "image") ||
        (slot === "headings" && !hero && n.type === "heading") ||
        (slot === "buttons" && n.type === "button") ||
        (slot === "images" && !hero && n.type === "image") ||
        (slot === "cards" && n.type === "card") ||
        (slot === "card-groups" && cardGroup(n)) ||
        (slot === "gallery" && s.role === "gallery" && depth > 0 && (n.children?.filter((c) => c.type === "image").length ?? 0) >= 2);
      if (hit) out.push(n);
      n.children?.forEach((c) => walk(c, depth + 1));
    };
    walk(s, 0);
  }
  return out;
}
function instanceFor(pick: MotionPick, node: PageNode): MotionInstance | null {
  try {
    if (pick.preset) return targetReason(node, pick.preset) ? null : createMotion(pick.preset, node.id);
    if (pick.custom) {
      if (targetReason(node, "ai-motion")) return null;
      const { name, ...rest } = pick.custom;
      return createMotion("ai-motion", node.id, { ...rest, name: name.slice(0, 12) });
    }
  } catch { /* invalid controls: not placed */ }
  return null;
}
const piecePool = {
  cards: ["pinned-story-panels", "card-stack-shuffle", "horizontal-scroll-gallery", "card-deck-fan", "grid-diagonal-turn", "sticky-section-morph"],
  images: ["layered-parallax", "perspective-tilt", "dolly-frame", "grid-diagonal-turn", "cinematic-image-pan"],
  other: ["cursor-trail-particles"],
} as const;
/** The first group of two or more cards (or pictures) in a section. */
function pieceGroup(s: PageNode, type: "card" | "image"): PageNode | undefined {
  let hit: PageNode | undefined;
  const walk = (n: PageNode) => { if (hit) return; if ((n.children?.length ?? 0) >= 2 && n.children!.every((c) => c.type === type)) hit = n; else n.children?.forEach(walk); };
  walk(s);
  return hit;
}
function pieceTargets(s: PageNode, piece: SectionPiece): PageNode[] {
  if (pieceOnSection.has(piece)) return [s];
  if (pieceOnImages.has(piece)) { const out: PageNode[] = []; const walk = (n: PageNode) => { if (n.type === "image") out.push(n); n.children?.forEach(walk); }; walk(s); return out; }
  const g = pieceGroup(s, "card") ?? pieceGroup(s, "image");
  return g ? [g] : [];
}
export type MotionResult = { page: PageSpec; placed: { pick: MotionPick; count: number }[]; missed: MotionPick[]; sceneMissed?: string };
/**
 * Places a direction's motion on a page: each pick on its slot's elements that have no motion yet
 * (the owner's own motions win) and accept it; the page-level navigation and gallery switch too.
 */
export function applyDirectionMotion(input: PageSpec, m: DirectionMotion | null | undefined, seed = ""): MotionResult {
  if (!m) return { page: input, placed: [], missed: [] };
  // The direction's own opening words replace the first headline and the line under it.
  let page = input;
  if (m.copy) {
    let h = false, s = false;
    const say = (n: PageNode): PageNode => {
      if (!h && n.type === "heading") { h = true; return { ...n, content: m.copy!.headline }; }
      if (h && !s && n.type === "paragraph") { s = true; return { ...n, content: m.copy!.sub }; }
      return n.children ? { ...n, children: n.children.map(say) } : n;
    };
    page = { ...page, sections: page.sections.map((sec) => (isHero(sec) ? say(sec) : sec)) };
  }
  if (m.kind === "interactive" && m.idea) page = { ...page, extras: { ...page.extras, interact: { verb: m.idea.verb, options: m.idea.options, ...(m.idea.open ? { open: m.idea.open } : {}), ...(m.idea.mark ? { mark: m.idea.mark } : {}), ...(m.idea.cut ? { cut: m.idea.cut } : {}), ...(m.idea.build ? { build: m.idea.build } : {}), ...(m.idea.screens?.length ? { screens: m.idea.screens } : {}), ...(m.idea.shots?.length ? { shots: m.idea.shots } : {}), ...(m.idea.carry ? { carry: m.idea.carry } : {}) } } };
  // A whole-page world is the direction's motion: the page keeps only its navigation and button
  // feedback, and the world does the rest.
  if (m.world) {
    const press = new Map<string, MotionInstance>();
    for (const pick of m.picks.filter((p) => p.slot === "buttons")) for (const n of slotTargets(page, "buttons")) { if (n.effects.length || press.has(n.id)) continue; const e = instanceFor(pick, n); if (e) press.set(n.id, e); }
    const set = (n: PageNode): PageNode => { const e = press.get(n.id); const next = e ? { ...n, effects: [e] } : n; return next.children ? { ...next, children: next.children.map(set) } : next; };
    const navStyle: NavStyle | undefined = m.nav && page.chrome?.nav !== false ? m.nav : undefined;
    return { page: { ...page, sections: page.sections.map(set), ...(navStyle ? { chrome: { nav: true, footer: page.chrome?.footer ?? true, ...page.chrome, navStyle } } : {}), extras: { ...page.extras, world: { light: m.world.light, shelves: m.world.shelves, wall: m.world.wall, ...(m.world.stock ? { stock: m.world.stock } : {}), ...(m.world.props?.length ? { props: m.world.props } : {}) } } }, placed: [], missed: [] };
  }
  const add = new Map<string, MotionInstance>();
  const taken = new Set<string>();
  const placed: MotionResult["placed"] = [], missed: MotionPick[] = [];
  // Set pieces first: every section past the opening gets one interactive piece, the direction's
  // own choice or, where it named none (or its choice does not fit), one that suits the content,
  // varied by direction. Everything inside a piece is left to it.
  const sceneRole = m.scene ? stageSceneSection[m.scene.kind] : undefined;
  let turn = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  // Only where a direction names its pieces: the interactive kind styles its own sections
  // (Interact.tsx), and the generic pieces fought with that (run11: a cramped scroller on the steps).
  if (m.pieces?.length) page.sections.forEach((s) => {
    if (!s.role || s.role === "hero" || s.role === "footer" || s.lock?.motion) return;
    const own = m.pieces?.find((p) => p.section === s.role)?.piece;
    const kind = pieceGroup(s, "card") ? "cards" : pieceGroup(s, "image") ? "images" : "other";
    const pool = (piecePool[kind] as readonly SectionPiece[]).filter((p) => !(s.role === sceneRole && (pieceOnImages.has(p) || kind === "images")));
    const order = [...(own ? [own] : []), ...pool.slice(turn % Math.max(1, pool.length)), ...pool];
    turn += 1;
    for (const piece of order) {
      const targets = pieceTargets(s, piece).filter((n) => !n.effects.length && !add.has(n.id) && !taken.has(n.id));
      const made = targets.flatMap((n) => { try { return targetReason(n, piece) ? [] : [[n, createMotion(piece, n.id)] as const]; } catch { return []; } });
      if (!made.length) continue;
      for (const [n, e] of made) { add.set(n.id, e); if (!pieceOnImages.has(piece)) (n.children ?? []).forEach(function mark(c: PageNode) { taken.add(c.id); c.children?.forEach(mark); }); }
      break;
    }
  });
  for (const pick of m.picks) {
    let count = 0;
    for (const n of slotTargets(page, pick.slot)) {
      if (n.effects.length || add.has(n.id) || taken.has(n.id)) continue;
      const e = instanceFor(pick, n);
      if (!e || combinationReason([e])) continue;
      add.set(n.id, e); count++;
    }
    (count ? placed.push({ pick, count }) : missed.push(pick));
  }
  // Motion floor: whatever the picks left still gets a visible scroll entrance in the direction's
  // own manner (sideways, tilted or rising, after its signature), so the whole page moves, not only
  // the opening (owner feedback 2026-12-01). Owner motions and locked sections are still left alone.
  const sig = m.picks.find((p) => p.custom)?.custom;
  const manner = sig && Math.abs(sig.fromX) >= 24 ? "side" : sig && (Math.abs(sig.fromRotateX) >= 10 || Math.abs(sig.fromRotateY) >= 10) ? "tilt" : "rise";
  const base = { trigger: "in-view", fromX: 0, fromY: 0, fromScale: 1, fromRotate: 0, fromRotateX: 0, fromRotateY: 0, fromOpacity: 0, fromBlur: 0, clip: "none", origin: "center", delayMs: 0, easing: "ease-out", staggerMs: 0 } as const;
  const floor: [MotionSlot, NonNullable<MotionPick["custom"]>][] = [
    ["headings", { ...base, name: "標題進場", ...(manner === "side" ? { fromX: -72 } : manner === "tilt" ? { fromRotateX: -40, origin: "bottom" } : { fromY: 56 }), durationMs: 820 }],
    ["card-groups", { ...base, name: "卡片依序", ...(manner === "side" ? { fromX: 64 } : manner === "tilt" ? { fromRotateY: -24, origin: "left" } : { fromY: 72 }), durationMs: 760, staggerMs: 120 }],
    ["images", { ...base, name: "照片揭開", fromOpacity: 1, fromScale: 1.12, clip: manner === "side" ? "left" : "up", durationMs: 1100 }],
  ];
  for (const [slot, custom] of floor)
    for (const n of slotTargets(page, slot)) {
      if (n.effects.length || add.has(n.id) || taken.has(n.id)) continue;
      const e = instanceFor({ slot, custom, why: "" }, n);
      if (e && !combinationReason([e])) add.set(n.id, e);
    }
  const put = (n: PageNode): PageNode => {
    const e = add.get(n.id);
    const next = e ? { ...n, effects: [e] } : n;
    return next.children ? { ...next, children: next.children.map(put) } : next;
  };
  const hasGallery = [...page.sections].some((s) => s.role === "gallery");
  // The 3D scene needs its section, with pictures where it draws them.
  const pictures = (s: PageNode): number => (s.type === "image" ? 1 : 0) + (s.children ?? []).reduce((a, c) => a + pictures(c), 0);
  const sceneHome = m.scene ? page.sections.find((s) => s.role === stageSceneSection[m.scene!.kind] && !s.lock?.motion) : undefined;
  const sceneFits = !!m.scene && !!sceneHome && (m.scene.kind === "light-dust" || pictures(sceneHome) >= (m.scene.kind === "floating-gallery" ? 2 : 1));
  const nav: NavStyle | undefined = m.nav && page.chrome?.nav !== false ? m.nav : undefined;
  const out: PageSpec = {
    ...page,
    sections: page.sections.map(put),
    ...(page.subpages ? { subpages: page.subpages.map((p) => ({ ...p, sections: p.sections.map(put) })) } : {}),
    ...(nav ? { chrome: { nav: true, footer: page.chrome?.footer ?? true, ...page.chrome, navStyle: nav } } : {}),
    ...(m.galleryViews && hasGallery || sceneFits ? { extras: { ...page.extras, ...(m.galleryViews && hasGallery ? { galleryViews: true } : {}), ...(sceneFits ? { stage: { scene: m.scene!.kind, section: sceneHome!.role!, strength: m.scene!.strength } } : {}) } } : {}),
  };
  return { page: out, placed, missed, ...(m.scene && !sceneFits ? { sceneMissed: `「${m.scene.why}」的 3D 場景沒有地方放` } : {}) };
}

/** One line per placed pick, for the owner to read on the candidate. */
export function describeMotion(m: DirectionMotion | null | undefined): string[] {
  if (!m) return [];
  return [
    ...(m.kind ? [`類型：${directionKindLabels[m.kind]}`] : []),
    ...(m.idea && m.kind === "interactive" ? [`巧思：「${m.idea.verb}」，${m.idea.why}`] : []),
    ...(m.copy ? [`首屏文字：「${m.copy.headline}」`] : []),
    ...(m.world ? [`整頁 3D 世界：${worldWallLabels[m.world.wall]}、架上放${worldShelfLabels[m.world.shelves]}（${worldLightLabels[m.world.light]}），${m.world.why}`] : []),
    ...(m.scene && !m.world ? [`3D 場景：${stageSceneLabels[m.scene.kind]}，${m.scene.why}${m.scene.ref ? `（參考 ${m.scene.ref}）` : ""}`] : []),
    ...m.picks.map((p) => `${slotLabels[p.slot]}：${p.custom ? p.custom.name + "（AI 設計）" : motionCatalog[p.preset!].nameZh}，${p.why}${p.ref ? `（參考 ${p.ref}）` : ""}`),
  ];
}
