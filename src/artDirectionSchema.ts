import { z } from "zod";

// The art direction data (artDirection.ts applies it). No imports from the page schema.
export const heroMotions = ["fade-in", "blur-in", "slide-up", "split-line-assembly", "letter-assembly", "character-decode"] as const;
export const headingMotions = ["fade-in", "slide-up", "blur-in", "hand-drawn-highlight", "accent-stroke"] as const;
export const actionMotions = ["hover-lift", "press-feedback", "shine-sweep", "magnetic-control"] as const;
export const imageMotions = ["dolly-frame", "color-wake", "image-reveal", "blur-in"] as const;

// Finer control the AI can set per candidate (design-first prompting: lock type, crop, rhythm and
// the phone layout as part of the system, not as an afterthought). Each value maps to a small,
// checked set of CSS rules in artDetail.css; nothing is drawn or copied.
export const artDetailValues = {
  // Type: display scale and how Chinese headlines are set (tracking and leading for CJK).
  scale: ["quiet", "editorial", "poster"],
  // How the opening picture is cropped.
  crop: ["portrait", "landscape", "square", "panorama"],
  // Photo treatment so pictures speak the palette's language.
  photo: ["natural", "warm", "mono", "duotone"],
  // The phone layout of the opening, decided on its own (not the desktop stacked).
  mobile: ["image-first", "poster", "column", "overlay"],
  // Decorative language: one purposeful device for headings and lists.
  ornament: ["hairline", "index", "numbers", "none"],
  // Cross-section rhythm: tinted bands, one strong band, or hairlines only.
  rhythm: ["alternate", "band", "quiet"],
  // Brand mark: the site's name set large once (footer), or none.
  mark: ["footer-wordmark", "none"],
} as const;
export const ArtDetailSchema = z.object({
  scale: z.enum(artDetailValues.scale),
  crop: z.enum(artDetailValues.crop),
  photo: z.enum(artDetailValues.photo),
  mobile: z.enum(artDetailValues.mobile),
  ornament: z.enum(artDetailValues.ornament),
  rhythm: z.enum(artDetailValues.rhythm),
  mark: z.enum(artDetailValues.mark),
}).strict();
export type ArtDetail = z.infer<typeof ArtDetailSchema>;

export const ArtDirectionSchema = z.object({
  thesis: z.string().trim().min(2).max(40),
  typeSystem: z.enum(["editorial-serif", "grotesk", "mono-accent", "quiet-sans"]),
  space: z.enum(["tight", "balanced", "generous"]),
  imagery: z.enum(["full-bleed", "framed", "rounded", "contained"]),
  signature: z.enum(["rule-lines", "oversized-numbers", "edge-type", "offset-captions", "none"]),
  accent: z.enum(["one-accent", "monochrome"]),
  motion: z.object({
    hero: z.enum(heroMotions).nullable(),
    headings: z.enum(headingMotions).nullable(),
    actions: z.enum(actionMotions).nullable(),
    images: z.enum(imageMotions).nullable(),
  }).strict(),
  // Optional for answers saved before it existed; trusted code derives it when missing.
  detail: ArtDetailSchema.nullable().optional(),
}).strict();
export type ArtDirection = z.infer<typeof ArtDirectionSchema>;

export const artLabels = {
  typeSystem: { "editorial-serif": "襯線雜誌標題", grotesk: "緊湊黑體大字", "mono-accent": "等寬字點綴", "quiet-sans": "安靜黑體" },
  space: { tight: "緊湊", balanced: "適中", generous: "大量留白" },
  imagery: { "full-bleed": "照片滿版", framed: "照片留邊框", rounded: "圓角照片", contained: "照片完整不裁" },
  signature: { "rule-lines": "細線分隔", "oversized-numbers": "超大編號", "edge-type": "字貼邊裁切", "offset-captions": "錯位圖說", none: "不加特殊手法" },
  accent: { "one-accent": "只用一個強調色", monochrome: "單色" },
  photo: { natural: "照片原色", warm: "照片偏暖", mono: "黑白照片", duotone: "照片套品牌色" },
  mobile: { "image-first": "手機先看照片", poster: "手機海報大字", column: "手機窄欄錯位", overlay: "手機字壓在照片上" },
} as const;


/**
 * The finer detail in effect: the AI's own choice when it gave one, otherwise read from the
 * seven lines it did choose (so earlier answers render with the same intent).
 */
export function detailOf(a: ArtDirection): ArtDetail {
  if (a.detail) return a.detail;
  const mono = a.accent === "monochrome";
  return {
    scale: a.typeSystem === "grotesk" ? "poster" : a.typeSystem === "quiet-sans" ? "quiet" : "editorial",
    crop: a.imagery === "contained" ? "landscape" : a.imagery === "full-bleed" ? "portrait" : "portrait",
    photo: mono ? "mono" : a.imagery === "full-bleed" && a.typeSystem === "grotesk" ? "duotone" : a.typeSystem === "editorial-serif" ? "warm" : "natural",
    mobile: a.imagery === "full-bleed" ? "poster" : a.imagery === "contained" || a.signature === "offset-captions" ? "column" : "image-first",
    ornament: a.signature === "rule-lines" ? "hairline" : a.signature === "oversized-numbers" ? "numbers" : a.signature === "offset-captions" ? "index" : "none",
    rhythm: a.space === "tight" ? "band" : a.space === "generous" ? "quiet" : "alternate",
    mark: mono ? "none" : "footer-wordmark",
  };
}

/** Characters in the longest phrase between punctuation (Latin counts about half), 4 to 12. */
export function phraseLength(text: string) {
  const parts = text.split(/(?<=[，。、！？；：,.!?;:])|\s+/u);
  const len = (p: string) => [...p].reduce((n, ch) => n + (/[\u3000-\u9fff\uff00-\uffef]/u.test(ch) ? 1 : 0.55), 0);
  return Math.min(12, Math.max(4, Math.ceil(Math.max(...parts.map(len)))));
}
