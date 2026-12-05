import type { Compose } from "./compositionPlan";
import type { DesignTokens } from "./designTokens";
import type { PageNode, PageSpec } from "./pageSpec";
import { allSections } from "./pageSpec";

// The design system in words (2026-12-05). A direction's tokens are numbers; the owner and the
// later AI edits read them better as "name (#hex) role". The names come from the colour itself,
// so the same colour always gets the same name and nothing is asked of the model.
//
// The second half checks a generated direction against the looks we stay away from (three equal
// cards, a second loud accent, AI purple, stock phrases). Pure black is repaired because the fix
// cannot change the design's idea; the rest are reported as they are.

type Hsl = { h: number; s: number; l: number };
export function hsl(hex: string): Hsl {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: Math.min(1, s), l };
}
const hues: [number, string][] = [[12, "紅"], [40, "橘"], [65, "黃"], [90, "黃綠"], [150, "綠"], [185, "青綠"], [210, "青藍"], [250, "藍"], [290, "紫"], [345, "桃紅"], [361, "紅"]];
/** A short Traditional Chinese name for a colour, the same for the same colour every time. */
export function colourName(value: string): string {
  const { h, s, l } = hsl(value);
  if (s < 0.08) return l < 0.04 ? "純黑" : l < 0.16 ? "墨黑" : l < 0.35 ? "炭灰" : l < 0.6 ? "石灰" : l < 0.85 ? "銀灰" : l < 0.97 ? "霧白" : "純白";
  const warm = h < 75 || h >= 330;
  if (s < 0.25 || (l > 0.9 && s < 0.6)) {
    if (l > 0.85) return warm ? "暖米白" : "冷霧白";
    if (l > 0.55) return warm ? "亞麻灰" : "霧藍灰";
    if (l > 0.25) return warm ? "暖灰褐" : "石板灰";
    return warm ? "深咖啡" : "深墨藍";
  }
  const hue = hues.find(([end]) => h < end)![1];
  const tone = l < 0.25 ? "深" : l > 0.78 ? "淡" : s < 0.45 ? "霧" : s > 0.85 ? "鮮" : l < 0.4 ? "暗" : "";
  return tone + hue;
}

const colourRoles = [
  ["paper", "底色", "頁面背景"],
  ["ink", "文字", "標題與內文"],
  ["accent", "強調", "按鈕與重點"],
  ["accent2", "點綴", "少量使用"],
  ["surface", "卡片", "卡片與色帶"],
] as const;
const fontNames = { sans: "黑體", serif: "襯線", rounded: "圓體", mono: "等寬", display: "展示黑體", hand: "手寫感" } as const;

/** The design system as short lines: every colour as role, name, #hex and use; then type and shape. */
export function designSystemLines(t: DesignTokens | null | undefined): string[] {
  if (!t) return [];
  const out: string[] = colourRoles.flatMap(([key, role, use]) => (t[key] ? [`${role}：${colourName(t[key]!)}（${t[key]!.toLowerCase()}）${use}`] : []));
  const type = [t.headingFont ? `標題${fontNames[t.headingFont]}` : "", t.headingWeight ? `粗細 ${t.headingWeight}` : "", t.bodyFont ? `內文${fontNames[t.bodyFont]}` : "", t.measure ? `每行約 ${t.measure} 字` : ""].filter(Boolean);
  if (type.length) out.push("字體：" + type.join("、"));
  const shape = [
    t.radius === undefined ? "" : t.radius === 0 ? "直角" : t.radius <= 6 ? "微圓角" : t.radius <= 16 ? "圓角" : t.radius <= 32 ? "大圓角" : "膠囊形",
    t.shadow === undefined ? "" : t.shadow === "none" ? "沒有陰影" : t.shadow === "soft" ? "柔和陰影" : "硬邊陰影",
    t.density === undefined ? "" : t.density < 0.34 ? "留白寬鬆" : t.density < 0.67 ? "疏密適中" : "排得緊湊",
  ].filter(Boolean);
  if (shape.length) out.push("形狀：" + shape.join("、"));
  return out;
}

/**
 * The one repair that cannot change a design's idea: pure black becomes near-black. A vivid
 * accent is left alone (a strong yellow on a dark page is a choice, not a fault). Returns the
 * same object when nothing needed changing.
 */
export function repairTokens<T extends DesignTokens>(t: T): T {
  const out: DesignTokens = { ...t };
  for (const key of ["paper", "ink", "surface"] as const) if (out[key]?.toLowerCase() === "#000000") out[key] = "#101010";
  return (Object.keys(out) as (keyof DesignTokens)[]).some((k) => out[k] !== t[k]) ? (out as T) : t;
}

/** Stock phrases that make copy read as machine-written. */
export const stockPhrases = ["打造", "賦能", "一站式", "無縫", "引領", "解鎖", "極致", "顛覆", "釋放潛能"] as const;
const emoji = /\p{Extended_Pictographic}/u;

type Checked = { tokens?: DesignTokens | null; compose?: Compose | null; motion?: { copy?: { headline: string; sub: string } } | null };
const cardsIn = (n: PageNode): number[] => {
  const kids = "children" in n && Array.isArray(n.children) ? (n.children as PageNode[]) : [];
  const own = kids.filter((k) => k.type === "card").length;
  return [...(own ? [own] : []), ...kids.flatMap(cardsIn)];
};
/** True when some section of the page shows exactly three cards together. */
export const hasCardTrio = (page: PageSpec) => allSections(page).some((s) => cardsIn(s).includes(3));

/**
 * What a generated set of directions does that we stay away from, one list per direction, in
 * words the owner can read. `purple` false = the author allowed purple (brief.ask.avoid without it).
 */
export function lintDirections(directions: readonly Checked[], page: PageSpec | null, purple = true): string[][] {
  const trio = page ? hasCardTrio(page) : false;
  const fonts = directions.map((d) => d.tokens?.headingFont);
  const sameFont = directions.length > 1 && fonts.every((f) => f && f === fonts[0]);
  const allCentred = directions.length > 1 && directions.every((d) => d.compose?.hero === "stack-center");
  return directions.map((d) => {
    const out: string[] = [];
    const a = d.tokens?.accent ? hsl(d.tokens.accent) : null, b = d.tokens?.accent2 ? hsl(d.tokens.accent2) : null;
    if (purple && a && a.h >= 245 && a.h <= 300 && a.s >= 0.45) out.push("強調色偏紫藍，容易像 AI 預設");
    if (a && b && a.s >= 0.55 && b.s >= 0.55 && Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h)) >= 50) out.push("有兩個搶眼的強調色");
    for (const key of ["paper", "ink"] as const) if (d.tokens?.[key]?.toLowerCase() === "#000000") out.push("用了純黑");
    if (trio && d.compose?.features === "cards") out.push("三張等寬卡片並排");
    const copy = d.motion?.copy ? d.motion.copy.headline + d.motion.copy.sub : "";
    const stock = stockPhrases.find((p) => copy.includes(p));
    if (stock) out.push(`首屏文字有套話「${stock}」`);
    if (emoji.test(copy)) out.push("首屏文字有 emoji");
    if (sameFont) out.push("三個方向的標題字相同");
    if (allCentred) out.push("三個方向的首屏都置中");
    return out;
  });
}

// Take one aspect from another direction (2026-12-05, after stitch-skills' variants by aspect):
// 「顏色留著，只換構圖」 without another generation. Free: every value already came with the answer.
export const mixAspects = ["color", "type", "layout"] as const;
export type MixAspect = (typeof mixAspects)[number];
export const mixLabels: Record<MixAspect, string> = { color: "顏色", type: "字體", layout: "構圖" };
const aspectKeys: Record<Exclude<MixAspect, "layout">, (keyof DesignTokens)[]> = {
  color: ["paper", "ink", "accent", "accent2", "surface"],
  type: ["typeScale", "bodySize", "headingWeight", "bodyWeight", "headingTracking", "headingCase", "leading", "measure", "headingFont", "bodyFont"],
};
type Mixable = { tokens?: DesignTokens | null; sectionTokens?: { section: string; tokens: DesignTokens }[] | null; compose?: Compose | null; plan?: string | null };
/** The base direction with the named aspects taken from other directions; the rest is untouched. */
export function mixDirection<D extends Mixable>(base: D, from: Partial<Record<MixAspect, D | null | undefined>>): D {
  let out: D = base;
  for (const aspect of ["color", "type"] as const) {
    const other = from[aspect];
    if (!other?.tokens || !base.tokens || other === base) continue;
    const keys = aspectKeys[aspect];
    const without = (t: DesignTokens) => Object.fromEntries(Object.entries(t).filter(([k]) => !keys.includes(k as keyof DesignTokens))) as DesignTokens;
    const taken = Object.fromEntries(keys.flatMap((k) => (other.tokens![k] === undefined ? [] : [[k, other.tokens![k]]]))) as DesignTokens;
    // A section's own values of this aspect belonged to the old palette or type; they go with it.
    const sections = (out.sectionTokens ?? []).map((x) => ({ ...x, tokens: without(x.tokens) })).filter((x) => Object.keys(x.tokens).length);
    out = { ...out, tokens: { ...without(out.tokens!), ...taken }, sectionTokens: sections };
  }
  const lay = from.layout;
  if (lay && lay !== base && lay.compose) out = { ...out, compose: lay.compose, plan: lay.plan ?? null };
  return out;
}
