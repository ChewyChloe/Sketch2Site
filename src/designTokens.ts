import { z } from "zod";

// Design tokens (stage 1, 2026-12-01): bounded, continuous design decisions instead of a few
// fixed looks. They can sit on the site, a page, a section, a group or one element; each level
// holds only what it changes and inherits the rest, because every value is rendered as a CSS
// custom property on that level's element and CSS inheritance does the rest. The same CSS runs in
// the React export.
//
// A page that carries tokens is marked data-design; the older aesthetic rules (B-class in
// docs/research/DESIGN_GENERATION_ARCHITECTURE_20261201.md §4) stay off it, while pages without
// tokens keep their exact look. Nothing here is a quality rule: those are in siteQuality.css.

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const n = (min: number, max: number) => z.number().min(min).max(max);
const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const DesignTokensSchema = z
  .object({
    // Type
    typeScale: n(1.05, 1.9),        // each heading step = body × scale^level
    bodySize: n(13, 22),            // px at desktop
    headingWeight: int(100, 900),
    bodyWeight: int(300, 700),
    headingTracking: n(-0.06, 0.2), // em
    headingCase: z.enum(["none", "upper"]),
    leading: n(1.15, 2.1),
    measure: int(14, 70),           // characters per line for running text
    headingFont: z.enum(["sans", "serif", "rounded", "mono", "display", "hand"]),
    bodyFont: z.enum(["sans", "serif", "rounded", "mono"]),
    // Colour (contrast is enforced by the quality floor at render time)
    paper: hex,
    ink: hex,
    accent: hex,
    accent2: hex,
    surface: hex,
    // Space
    density: n(0, 1),               // 0 airy … 1 packed
    // Shape
    radius: int(0, 48),
    border: n(0, 8),
    borderStyle: z.enum(["solid", "dashed", "double"]),
    shadow: z.enum(["none", "soft", "hard"]),
    shadowOffset: int(0, 16),
    // Pictures
    imageFrame: int(0, 28),         // a printed border around pictures, px
    imageTilt: n(-6, 6),            // degrees, alternating
    imageFilter: z.enum(["none", "warm", "mono", "duotone", "contrast"]),
    imageRadius: int(0, 999),
    // Ornament
    numerals: z.boolean(),          // section numbers
    rules: n(0, 6),                 // section rule weight, px
    labels: z.enum(["none", "mono", "tag", "sticker"]),
    texture: z.enum(["none", "paper", "grain", "dots", "grid"]),
    // Arrangement
    align: z.enum(["start", "center"]),
    mobileColumns: z.union([z.literal(1), z.literal(2)]),
    lastCard: z.enum(["keep", "span"]),
    headingBreak: z.enum(["balance", "manual", "none"]),
  })
  .partial()
  .strict();
export type DesignTokens = z.infer<typeof DesignTokensSchema>;

const fontStacks: Record<NonNullable<DesignTokens["headingFont"]>, string> = {
  sans: '"Inter", "Noto Sans TC", system-ui, sans-serif',
  serif: '"EB Garamond", Georgia, "Noto Serif TC", serif',
  // Huninn (粉圓) gives Chinese the rounded voice too (2026-12-01: Chinese stayed plain sans).
  rounded: '"Arial Rounded MT Bold", "Huninn", "jf-openhuninn-2.0", "Noto Sans TC", sans-serif',
  mono: '"Space Mono", ui-monospace, "Noto Sans TC", monospace',
  display: '"Hanken Grotesk", "Inter", "Noto Sans TC", sans-serif',
  // No handwritten Chinese font is bundled: Huninn is the closest; a hand-lettered look stays a gap.
  hand: '"Comic Neue", "Chalkboard SE", "Huninn", "jf-openhuninn-2.0", "Noto Sans TC", cursive',
};
const shadows = (kind: DesignTokens["shadow"], offset: number) =>
  kind === "hard" ? `${offset}px ${offset}px 0 var(--d-ink)` : kind === "soft" ? `0 ${Math.max(2, offset)}px ${Math.max(8, offset * 3)}px rgb(0 0 0 / .14)` : "none";
// Styles the AI picks never turn photos fully black and white: people look lifeless in grey
// (owner feedback 2026-12-01). Only the owner's own picture filter (mono/noir) does that.
const filters: Record<NonNullable<DesignTokens["imageFilter"]>, string> = {
  none: "none", warm: "sepia(.18) saturate(1.05)", mono: "saturate(.55) contrast(1.06)", duotone: "saturate(.7) sepia(.22) contrast(1.1)", contrast: "contrast(1.25) saturate(1.1)",
};

/** CSS custom properties for one level; only the tokens set at that level. */
export function tokensToCss(t: DesignTokens | undefined): Record<string, string> {
  if (!t) return {};
  const v: Record<string, string> = {};
  const set = (k: string, value: string | number | undefined) => { if (value !== undefined) v[k] = String(value); };
  set("--d-scale", t.typeScale);
  set("--d-body", t.bodySize !== undefined ? `${t.bodySize}px` : undefined);
  set("--d-h-weight", t.headingWeight);
  set("--d-weight", t.bodyWeight);
  set("--d-h-tracking", t.headingTracking !== undefined ? `${t.headingTracking}em` : undefined);
  set("--d-h-case", t.headingCase === "upper" ? "uppercase" : t.headingCase === "none" ? "none" : undefined);
  set("--d-leading", t.leading);
  set("--d-measure", t.measure !== undefined ? `${t.measure}ch` : undefined);
  set("--d-h-font", t.headingFont && fontStacks[t.headingFont]);
  set("--d-font", t.bodyFont && fontStacks[t.bodyFont]);
  set("--d-paper", t.paper); set("--d-ink", t.ink); set("--d-accent", t.accent); set("--d-accent2", t.accent2); set("--d-surface", t.surface);
  set("--d-density", t.density);
  set("--d-radius", t.radius !== undefined ? `${t.radius}px` : undefined);
  set("--d-border", t.border !== undefined ? `${t.border}px` : undefined);
  set("--d-border-style", t.borderStyle);
  if (t.shadow !== undefined || t.shadowOffset !== undefined) set("--d-shadow", shadows(t.shadow ?? "hard", t.shadowOffset ?? 4));
  set("--d-img-frame", t.imageFrame !== undefined ? `${t.imageFrame}px` : undefined);
  set("--d-img-tilt", t.imageTilt !== undefined ? `${t.imageTilt}deg` : undefined);
  set("--d-img-filter", t.imageFilter && filters[t.imageFilter]);
  set("--d-img-radius", t.imageRadius !== undefined ? `${t.imageRadius}px` : undefined);
  set("--d-numerals", t.numerals === undefined ? undefined : t.numerals ? "1" : "0");
  set("--d-rules", t.rules !== undefined ? `${t.rules}px` : undefined);
  set("--d-align", t.align);
  set("--d-mobile-cols", t.mobileColumns);
  return v;
}

/** Keyword tokens that CSS selects on (attribute values), for the level they are set on. */
export function tokenAttrs(t: DesignTokens | undefined): Record<string, string> {
  if (!t) return {};
  const a: Record<string, string> = {};
  if (t.labels) a["data-d-labels"] = t.labels;
  if (t.texture) a["data-d-texture"] = t.texture;
  if (t.numerals !== undefined) a["data-d-numerals"] = t.numerals ? "on" : "off";
  if (t.lastCard) a["data-d-last"] = t.lastCard;
  if (t.headingBreak) a["data-d-break"] = t.headingBreak;
  if (t.align) a["data-d-align"] = t.align;
  return a;
}
