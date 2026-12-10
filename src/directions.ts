import { z } from "zod";
import { assignPlans, ComposeSchema, distinctCompositions, planIds, planText, type PlanId } from "./compositionPlan";
import { ArtDirectionSchema, detailOf } from "./artDirectionSchema";
import { applyArt } from "./artDirection";
import { preferredPlans } from "./preferences";
import { DesignStrategyAnswerSchema, DesignStrategySchema, SectionTokensSchema, sectionTokenKeys, presentTokens, checkStrategy, type DesignStrategy } from "./designStrategy";
import { DesignTokensSchema, type DesignTokens } from "./designTokens";
import { repairTokens } from "./designSystem";
import { applyDirectionMotion, asKind, cleanDirectionMotion, directionKinds, DirectionMotionAnswerSchema, DirectionMotionSchema, type KnownRef } from "./directionMotion";
import { allSections, conceptIds, conceptText, pickableThemes, themeLabels, type Brand, type ConceptId, type PageNode, type PageSpec, type ThemeId } from "./pageSpec";

// Diverge, then converge (docs/WORKFLOW_STUDY.md): ask a few questions, show three clearly
// different directions side by side, then three variants of the chosen one. The person picks.

/** The default "AI look" (docs/WORKFLOW_STUDY.md). All avoided unless the author allows one. */
export const avoidIds = ["purple-gradient", "glow", "emoji", "rounded", "sparkle", "cheap-3d", "beige-orange"] as const;
export type AvoidId = (typeof avoidIds)[number];
export const avoidLabels: Record<AvoidId, string> = {
  "purple-gradient": "紫藍漸層",
  glow: "發光特效",
  emoji: "emoji",
  rounded: "太圓的介面",
  sparkle: "AI 閃亮圖示",
  "cheap-3d": "廉價 3D 圖",
  "beige-orange": "米色配橘色",
};
export const lightnessIds = ["light", "dark", "editorial", "bold"] as const;
export type Lightness = (typeof lightnessIds)[number];
export const lightnessLabels: Record<Lightness, string> = { light: "淺色乾淨", dark: "深色", editorial: "雜誌感", bold: "大膽色塊" };
export const heroIds = ["photo", "product", "type"] as const;
export type HeroPref = (typeof heroIds)[number];
export const heroLabels: Record<HeroPref, string> = { photo: "大字配照片", product: "一句話配作品畫面", type: "只有超大字" };

/** The extra answers asked before generating (all optional). */
export const AskSchema = z
  .object({
    refs: z.string().trim().max(80).optional(),
    avoid: z.array(z.enum(avoidIds)).max(avoidIds.length).optional(),
    lightness: z.array(z.enum(lightnessIds)).max(lightnessIds.length).optional(),
    hero: z.enum(heroIds).optional(),
  })
  .strict();
export type Ask = z.infer<typeof AskSchema>;

export const compositionIds = ["tidy", "editorial"] as const;
/** One design direction: fixed choices plus a short name and reason shown to the author. */
export const DirectionSchema = z
  .object({
    name: z.string().trim().min(1).max(12),
    why: z.string().trim().min(1).max(60),
    concept: z.enum([...conceptIds, "none"]),
    theme: z.enum(pickableThemes),
    composition: z.enum(compositionIds),
    // Its own geometry (compositionPlan.ts); filled in by trusted code when missing.
    plan: z.enum(planIds).nullable().optional(),
    // The AI's own combination per area and its art direction; checked, with presets as fallback.
    compose: ComposeSchema.nullable().optional(),
    art: ArtDirectionSchema.nullable().optional(),
    // Stage 3 (2026-12-01): a direction with a design strategy and tokens. When present, the site
    // is drawn from the tokens (designTokens.ts) and the fields above are neutral defaults.
    strategy: DesignStrategySchema.nullable().optional(),
    tokens: DesignTokensSchema.nullable().optional(),
    sectionTokens: z.array(SectionTokensSchema).max(3).nullable().optional(),
    // How the site moves and which references it learned from (directionMotion.ts).
    motion: DirectionMotionSchema.nullable().optional(),
  })
  .strict();
export type Direction = z.infer<typeof DirectionSchema>;

// Every token key present and nullable (structured output), from the all-optional token schema.
const nullableTokens = (keys?: readonly string[]) => z.object(Object.fromEntries(Object.entries(DesignTokensSchema.shape).filter(([k]) => !keys || keys.includes(k)).map(([k, v]) => [k, (v as unknown as { unwrap: () => z.ZodTypeAny }).unwrap().nullable()]))).strict();
/** What the model answers for one direction (strict structured output: every key, null when unset). */
export const TokenDirectionAnswerSchema = z
  .object({
    name: z.string().trim().min(1).max(12),
    why: z.string().trim().min(1).max(60),
    strategy: DesignStrategyAnswerSchema,
    tokens: nullableTokens(),
    sections: z.array(z.object({ section: SectionTokensSchema.shape.section, tokens: nullableTokens(sectionTokenKeys) }).strict()).max(3),
    compose: ComposeSchema,
    motion: DirectionMotionAnswerSchema,
  })
  .strict();
export type TokenDirectionAnswer = z.infer<typeof TokenDirectionAnswerSchema>;

/**
 * Turns the model's token directions into Directions: tokens without nulls, every decision checked
 * against them (unrendered ones become gaps), neutral values for the older look fields.
 */
export function tokenDirections(input: unknown, known: readonly KnownRef[] = []): Direction[] | null {
  const parsed = z.array(TokenDirectionAnswerSchema).length(3).safeParse(input);
  if (!parsed.success) return null;
  const out = parsed.data.map((a, i): Direction => {
    // Pure black and neon accents are repaired here (designSystem.ts); the idea is untouched.
    const present = presentTokens(a.tokens as Record<string, unknown>);
    const tokens = present ? repairTokens(present) : present;
    const sectionTokens = a.sections.flatMap((x) => { const t = presentTokens(x.tokens as Record<string, unknown>); return t ? [{ section: x.section, tokens: t }] : []; });
    const checked = checkStrategy(a.strategy as DesignStrategy, tokens, sectionTokens, true);
    // Always the three kinds, by position: 3D world, interactive, motion only.
    const motion = asKind(cleanDirectionMotion(a.motion, known), directionKinds[i]);
    return { name: a.name, why: a.why, concept: "none", theme: "classic", composition: "tidy", plan: null, compose: a.compose, art: null, strategy: checked.strategy, tokens: tokens ?? null, sectionTokens, motion };
  });
  if (out.some((d) => !plain(d.name) || !plain(d.why) || !d.tokens)) return null;
  // Three different designs, not one recoloured: token sets and structures must not all match.
  const keys = new Set(out.map((d) => JSON.stringify([d.tokens, d.compose])));
  return keys.size === 3 ? out : null;
}
// Shown words must be plain: no links, addresses, code or markup.
const plain = (s: string) => !/[<>{}`]|https?:|www\.|@|\.(com|tw|net|org)\b/i.test(s);
/** Keeps exactly three valid, different directions from an AI answer, or nothing. */
export function cleanDirections(input: unknown): Direction[] | null {
  const parsed = z.array(DirectionSchema).length(3).safeParse(input);
  if (!parsed.success) return null;
  // Token directions (stage 3) differ by their tokens and structure; the older looks by concept,
  // theme and composition.
  if (parsed.data.every((d) => d.tokens)) {
    const keys = new Set(parsed.data.map((d) => JSON.stringify([d.tokens, d.compose])));
    if (keys.size !== 3 || parsed.data.some((d) => !plain(d.name) || !plain(d.why))) return null;
    return withPlans(parsed.data, 1);
  }
  // A concept brings its own arrangement; the editorial composition applies only without one.
  parsed.data = parsed.data.map((d) => (d.concept !== "none" ? { ...d, composition: "tidy" as const } : d));
  const keys = new Set(parsed.data.map((d) => d.concept + d.theme + d.composition));
  if (keys.size !== 3 || parsed.data.some((d) => !plain(d.name) || !plain(d.why))) return null;
  return withPlans(parsed.data, 1);
}

type Combo = { concept: ConceptId | "none"; theme: (typeof pickableThemes)[number]; composition: "tidy" | "editorial"; light: Lightness; photos?: number; hero?: HeroPref; moods: string[]; name: string };
// Reviewed combinations; each reads clearly different from the others.
const combos: Combo[] = [
  { concept: "exhibition", theme: "midnight", composition: "tidy", light: "dark", photos: 2, hero: "photo", moods: ["質感", "簡約", "專業"], name: "展覽空間" },
  { concept: "none", theme: "mono", composition: "editorial", light: "light", hero: "type", moods: ["簡約", "專業", "清爽"], name: "雜誌大字" },
  { concept: "archive", theme: "classic", composition: "tidy", light: "editorial", hero: "product", moods: ["專業", "科技感", "簡約"], name: "研究檔案" },
  { concept: "gallery-wall", theme: "classic", composition: "tidy", light: "light", photos: 3, hero: "photo", moods: ["溫暖", "自然", "清爽"], name: "作品牆" },
  { concept: "darkroom", theme: "midnight", composition: "tidy", light: "dark", photos: 2, hero: "photo", moods: ["科技感", "質感"], name: "暗場" },
  { concept: "poster", theme: "ocean", composition: "tidy", light: "bold", hero: "type", moods: ["活潑", "科技感"], name: "單色海報" },
  { concept: "none", theme: "midnight", composition: "editorial", light: "dark", photos: 1, hero: "photo", moods: ["科技感", "專業"], name: "夜色編排" },
  { concept: "generative-grid", theme: "classic", composition: "tidy", light: "bold", moods: ["活潑", "科技感"], name: "生成網格" },
  { concept: "none", theme: "forest", composition: "editorial", light: "editorial", moods: ["自然", "溫暖"], name: "書頁編排" },
  { concept: "none", theme: "classic", composition: "editorial", light: "light", photos: 1, hero: "photo", moods: ["溫暖", "活潑", "清爽"], name: "清爽編排" },
];
const whyFor = (c: Combo) =>
  (c.concept !== "none" ? conceptText[c.concept].idea : c.composition === "editorial" ? "每一段排法不同，大字和照片互相壓疊" : "整齊清楚，一眼看懂") + "，" + themeLabels[c.theme] + "色調";

/** Gives every direction its own composition plan: three different geometries, never one shared. */
export function withPlans(ds: Direction[], pictures: number): Direction[] {
  const plans = assignPlans(ds.map((d) => d.plan ?? undefined), pictures, (o) => preferredPlans(o));
  // The AI may combine parts freely; if two candidates would look alike, the presets are used.
  const composes = distinctCompositions(ds.map((d) => d.compose ?? undefined), plans);
  return ds.map((d, i) => ({ ...d, plan: plans[i], compose: composes[i] }));
}
const imagesIn = (page: PageSpec) => allSections(page).reduce((n, s) => n + JSON.stringify(s).split('"type":"image"').length - 1, 0);

/** Three different directions worked out on this device from the answers and the page content. */
export function localDirections(page: PageSpec, brief?: { mood?: string; ask?: Ask } | null): Direction[] {
  const images = allSections(page).reduce((n, s) => n + JSON.stringify(s).split('"type":"image"').length - 1, 0);
  const want = brief?.ask?.lightness ?? [];
  const scored = combos
    .map((c, i) => {
      let score = -i * 0.01;
      if (want.includes(c.light)) score += 3;
      if (c.photos && images < c.photos) score -= 6;
      if (c.photos && images >= c.photos) score += 1;
      if (brief?.ask?.hero && c.hero === brief.ask.hero) score += 1.5;
      if (brief?.mood && c.moods.includes(brief.mood)) score += 2;
      return { c, score };
    })
    .sort((a, b) => b.score - a.score);
  // Three picks that differ in lightness or concept, so the comparison is a real choice.
  const picks: Combo[] = [];
  for (const { c } of scored) {
    if (picks.length === 3) break;
    if (picks.some((p) => p.light === c.light && (p.concept === c.concept || p.theme === c.theme))) continue;
    picks.push(c);
  }
  for (const { c } of scored) if (picks.length < 3 && !picks.includes(c)) picks.push(c);
  return withPlans(picks.map((c) => ({ name: c.name, why: whyFor(c), concept: c.concept, theme: c.theme, composition: c.composition })), images);
}

/** Three variants of one direction: the direction as is, then two type pairings and accents. */
export type Variant = { label: string; brand: Partial<Brand>; tokens?: DesignTokens };
const darkThemes: ThemeId[] = ["midnight"];
export function variantsFor(d: Direction): Variant[] {
  // A token direction varies its own tokens: another heading voice, then its two colours swapped.
  if (d.tokens) {
    const t = d.tokens;
    const font = t.headingFont === "serif" ? "display" : "serif";
    return [
      { label: "原本", brand: {} },
      { label: font === "serif" ? "襯線標題" : "黑體標題", brand: {}, tokens: { headingFont: font } },
      { label: "換強調色", brand: {}, tokens: t.accent2 ? { accent: t.accent2, accent2: t.accent ?? t.accent2 } : { accent: t.ink ?? "#15161a" } },
    ];
  }
  const dark = darkThemes.includes(d.theme) || d.concept === "darkroom";
  const accents = dark ? ["#e8c547", "#7cc6a4"] : d.concept === "poster" ? ["#0f7b5f", "#c8102e"] : ["#1f4fd8", "#0f7b5f"];
  return [
    { label: "原本", brand: {} },
    { label: "襯線標題", brand: { primary: accents[0], headingFont: "serif", headingFontLatin: "classic" } },
    { label: "等寬標題", brand: { primary: accents[1], headingFont: "sans", headingFontLatin: "mono" } },
  ];
}
export const variantAccent = (v: Variant) => v.brand.primary;

/**
 * A token direction on a page: the site's tokens, its strategy, and the listed section roles' own
 * tokens. Anything the owner already set on a section keeps winning; the owner's brand wins at
 * render time (brandOverTokens). A direction without tokens leaves the page as it is.
 */
export function withDesign(page: PageSpec, d: Direction | null | undefined, v?: Variant): PageSpec {
  if (!d?.tokens) return page;
  const own = new Map((d.sectionTokens ?? []).map((x) => [x.section as string, x.tokens]));
  const mark = (s: PageNode): PageNode => (s.role && own.has(s.role) ? { ...s, design: { ...own.get(s.role), ...s.design } } : s);
  // Its motion lands where elements accept it; a pick that reaches nothing becomes a gap.
  const moved = applyDirectionMotion(page, d.motion, d.name);
  const missed = [...moved.missed.map((p) => `「${p.why}」沒有地方可以放`.slice(0, 40)), ...(moved.sceneMissed ? [moved.sceneMissed.slice(0, 40)] : [])];
  const strategy = d.strategy && missed.length ? { ...d.strategy, gaps: [...d.strategy.gaps, ...missed].filter((g, i, all) => all.indexOf(g) === i).slice(0, 6) } : d.strategy;
  return {
    ...moved.page,
    design: { ...d.tokens, ...v?.tokens },
    ...(strategy ? { strategy } : {}),
    sections: moved.page.sections.map(mark),
    ...(moved.page.subpages ? { subpages: moved.page.subpages.map((p) => ({ ...p, sections: p.sections.map(mark) })) } : {}),
  };
}

/** The page in one direction and variant; the author's own brand choices always win. */
export function applyDirection(page: PageSpec, d: Direction, v: Variant | undefined): PageSpec {
  if (d.tokens) {
    const { concept: _c, composition: _m, plan: _p, compose: _k, artDirection: _a, ...rest } = page;
    return withDesign({ ...rest, ...(d.compose ? { compose: d.compose } : {}) }, d, v);
  }
  const own = page.brand ?? { colors: [] };
  const extra = Object.fromEntries(Object.entries(v?.brand ?? {}).filter(([k]) => own[k as keyof Brand] === undefined));
  const brand = Object.keys(extra).length ? { ...own, ...extra } : page.brand;
  const { concept: _c, composition: _m, plan: _p, compose: _k, ...rest } = applyArt(page, d.art ?? undefined);
  return {
    ...rest,
    theme: d.theme,
    ...(d.concept !== "none" ? { concept: d.concept } : {}),
    ...(d.composition === "editorial" ? { composition: "editorial" as const } : {}),
    ...(d.plan ? { plan: d.plan } : {}),
    ...(d.compose ? { compose: d.compose } : {}),
    ...(brand ? { brand } : {}),
  };
}
/** The opening section and the one after it: enough to judge a direction. */
export function firstTwo(page: PageSpec): PageSpec {
  const { subpages: _s, home: _h, ...rest } = page;
  const sections = page.sections.slice(0, 2);
  // Links into the dropped part (a later section, another page) would make the thumbnail invalid
  // (找不到連結目標): they point at the top instead. Draft geometry keeps only what is shown.
  const kept = new Set<string>();
  const collect = (n: PageNode) => { kept.add(n.id); n.children?.forEach(collect); };
  sections.forEach(collect);
  const relink = (n: PageNode): PageNode => ({ ...n, ...(n.href?.startsWith("#") && !kept.has(n.href.slice(1)) ? { href: "#" + sections[0].id } : {}), ...(n.children ? { children: n.children.map(relink) } : {}) });
  const layout = rest.draftLayout ? { ...rest.draftLayout, items: rest.draftLayout.items.filter((i) => kept.has(i.id)) } : undefined;
  return { ...rest, ...(layout ? { draftLayout: layout } : {}), sections: sections.map(relink), ...(page.chrome ? { chrome: { ...page.chrome, footer: false } } : {}) };
}

const lightOf = (theme: ThemeId, concept?: string): Lightness =>
  theme === "midnight" || concept === "darkroom" ? "dark" : concept === "poster" || concept === "generative-grid" ? "bold" : concept === "archive" || theme === "forest" ? "editorial" : "light";
/** The page as built becomes the first direction; two clearly different ones join it. */
/**
 * 保留構圖 / 保留位置: the layout skeleton is the author's; the art is the AI's. A direction keeps
 * its theme and art direction (type, spacing, photo treatment, ornament, rhythm, motion) and loses
 * only what moves things: the design concept, the composition plan and full-bleed pictures.
 */
export function keepLayout(d: Direction): Direction {
  const art = d.art ? { ...d.art, imagery: d.art.imagery === "full-bleed" ? "framed" as const : d.art.imagery } : d.art;
  return { ...d, concept: "none", composition: "tidy", plan: null, compose: null, art };
}
/**
 * Three candidates on one kept composition must be three art directions, not one in three colours
 * (2026-12-01: the model gave all three the same type, picture treatment and finish). The first
 * keeps its direction; in the others, every choice that repeats an earlier candidate's moves to the
 * next unused value, so they differ in type voice, scale, picture treatment, ornament, rhythm,
 * signature and opening motion. Nothing here moves an element.
 */
export function spreadArts(ds: Direction[]): Direction[] {
  type Art = NonNullable<Direction["art"]>;
  const next = <T,>(options: readonly T[], used: T[], now: T): T => (used.includes(now) ? options.find((o) => !used.includes(o)) ?? now : now);
  const done: Art[] = [];
  return ds.map((d) => {
    if (!d.art) return d;
    const a = d.art, det = detailOf(a);
    const u = <K extends keyof Art>(k: K) => done.map((x) => x[k]);
    const ud = <K extends keyof ReturnType<typeof detailOf>>(k: K) => done.map((x) => detailOf(x)[k]);
    const art: Art = !done.length ? { ...a, detail: det } : {
      ...a,
      typeSystem: next(["editorial-serif", "grotesk", "mono-accent", "quiet-sans"] as const, u("typeSystem"), a.typeSystem),
      imagery: next(["framed", "rounded", "contained"] as const, u("imagery") as ("framed" | "rounded" | "contained")[], a.imagery as "framed" | "rounded" | "contained"),
      signature: next(["rule-lines", "oversized-numbers", "offset-captions", "edge-type"] as const, u("signature") as never[], a.signature as never),
      space: next(["generous", "balanced", "tight"] as const, u("space"), a.space),
      motion: { ...a.motion, hero: next(["fade-in", "split-line-assembly", "blur-in", "slide-up"] as const, done.map((x) => x.motion.hero) as never[], (a.motion.hero ?? "fade-in") as never) },
      detail: {
        ...det,
        scale: next(["editorial", "poster", "quiet"] as const, ud("scale"), det.scale),
        // Only gentle treatments are spread: black-and-white or duotone would repaint the owner's own work.
        photo: next(["natural", "warm"] as const, ud("photo"), det.photo),
        ornament: next(["hairline", "index", "numbers", "none"] as const, ud("ornament"), det.ornament),
        rhythm: next(["alternate", "quiet", "band"] as const, ud("rhythm"), det.rhythm),
      },
    };
    done.push(art);
    return { ...d, art };
  });
}
// Three art directions for the same layout when no AI directions came back: different type,
// spacing, photo treatment and finish on the page's own palette (the brand still wins).
const keepArts: { name: string; why: string; art: NonNullable<Direction["art"]> }[] = [
  { name: "雜誌襯線", why: "襯線大標、寬鬆留白、細線分隔", art: { thesis: "安靜的雜誌感", typeSystem: "editorial-serif", space: "generous", imagery: "framed", signature: "rule-lines", accent: "one-accent", motion: { hero: "fade-in", headings: null, actions: "hover-lift", images: "image-reveal" }, detail: { scale: "editorial", crop: "landscape", photo: "natural", mobile: "image-first", ornament: "hairline", rhythm: "quiet", mark: "none" } } },
  { name: "清楚黑體", why: "緊湊黑體、編號標題、一條色帶", art: { thesis: "直接清楚的資訊", typeSystem: "grotesk", space: "balanced", imagery: "contained", signature: "oversized-numbers", accent: "one-accent", motion: { hero: "slide-up", headings: "accent-stroke", actions: "press-feedback", images: "blur-in" }, detail: { scale: "poster", crop: "square", photo: "warm", mobile: "column", ornament: "numbers", rhythm: "band", mark: "footer-wordmark" } } },
];
/**
 * Two themes unlike the current one that stay unlike it under any brand colour: warm paper (forest)
 * and either the dark page or, when the site is already dark, a hero filled with the brand colour (ocean).
 */
export function alternativeThemes(current: (typeof pickableThemes)[number]): [(typeof pickableThemes)[number], (typeof pickableThemes)[number]] {
  if (current === "midnight") return ["forest", "ocean"];
  return [current === "forest" ? "mono" : "forest", "midnight"];
}
export function styleDirections(page: PageSpec): Direction[] {
  const theme = (page.theme && (pickableThemes as readonly string[]).includes(page.theme) ? page.theme : "classic") as (typeof pickableThemes)[number];
  return [
    { name: "原本的樣子", why: "照你的版面與目前的美術設定", concept: "none", theme, composition: "tidy", plan: null, compose: null, ...(page.artDirection ? { art: page.artDirection } : {}) },
    // Each alternative also takes a different theme from the current one (light, dark, plain white),
    // or the three thumbnails differ only in headline weight (2026-11-29 acceptance: 「怎麼都長一樣」).
    // The brand's own heading font wins over the direction's, so the words must not promise another.
    ...keepArts.map((k, i) => ({ name: page.brand?.headingFont ? k.name.replace("襯線", "留白") : k.name, why: page.brand?.headingFont ? k.why.replace("襯線大標", "品牌字大標").replace("緊湊黑體", "緊湊大標") : k.why, concept: "none" as const, theme: alternativeThemes(theme)[i], composition: "tidy" as const, plan: null, compose: null, art: k.art })),
  ];
}
/** Directions for a kept layout: the AI's own (geometry removed) when they still differ, else local ones. */
export function keptDirections(page: PageSpec, fromAi?: Direction[] | null): Direction[] {
  if (fromAi?.length === 3) {
    const ds = spreadArts(fromAi.map(keepLayout));
    // Token directions share theme "classic" and no art; their tokens are what tells them apart
    // (2026-11-30: the real AI's three strategy directions were all replaced by presets here).
    const keys = new Set(ds.map((d) => d.theme + JSON.stringify(d.art ?? null) + JSON.stringify(d.tokens ?? null)));
    if (keys.size === 3) return ds;
  }
  return styleDirections(page);
}
export function directionsFor(page: PageSpec, brief?: { mood?: string; ask?: Ask } | null): Direction[] {
  if (page.layoutFreedom === "keep" || page.layoutFreedom === "exact") return keptDirections(page);
  const current: Direction = {
    name: page.concept ? conceptText[page.concept].name : themeLabels[page.theme ?? "classic"] + (page.composition === "editorial" ? "編排" : "整齊"),
    // Only claim the description when there is one (2026-12-01).
    why: page.concept ? conceptText[page.concept].idea : (brief?.mood ? "照你的描述選的色調" : "依網站內容選的色調") + "，每一段" + (page.composition === "editorial" ? "排法不同" : "整齊排好"),
    concept: page.concept ?? "none",
    theme: page.theme && page.theme !== "sunrise" ? page.theme : "classic",
    composition: page.composition === "editorial" ? "editorial" : "tidy",
  };
  const light = lightOf(current.theme, page.concept);
  const others = localDirections(page, brief).concat(localDirections(page, { mood: brief?.mood }))
    .filter((d) => !(d.concept === current.concept && d.theme === current.theme && d.composition === current.composition));
  const picks: Direction[] = [current];
  for (const d of others) {
    if (picks.length === 3) break;
    if (picks.some((p) => p.concept === d.concept && p.theme === d.theme && p.composition === d.composition)) continue;
    if (lightOf(d.theme, d.concept === "none" ? undefined : d.concept) === light && picks.length === 1 && others.some((o) => lightOf(o.theme, o.concept) !== light)) continue;
    picks.push(d);
  }
  for (const d of others) if (picks.length < 3 && !picks.some((p) => p.concept === d.concept && p.theme === d.theme && p.composition === d.composition)) picks.push(d);
  // The page as built keeps its plan (if it has one); the others get the two remaining geometries.
  return withPlans(picks.map((d, i) => ({ ...d, plan: i === 0 ? page.plan : undefined })), imagesIn(page));
}
export const sameDirection = (d: Direction, theme: ThemeId | undefined, concept: string | undefined, composition: string | undefined, plan?: PlanId) =>
  (!d.plan || !plan || d.plan === plan) && d.theme === theme && (d.concept === "none" ? !concept : d.concept === concept) && (d.composition === "editorial") === (composition === "editorial");

export { planText };
