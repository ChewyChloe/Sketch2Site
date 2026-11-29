import { z } from "zod";
import { logoImageUrl, unsplashImageUrl } from "./assetRef";

// The data of AI material fill (smartFill.ts), with no imports besides zod so the draft and page
// schemas can use it without a cycle.

export const generationModes = ["faithful", "fill", "create"] as const;
export type GenerationMode = (typeof generationModes)[number];
export const modeText: Record<GenerationMode, { name: string; idea: string }> = {
  faithful: { name: "忠實還原", idea: "保留你的文字、圖片和版面，不新增內容，也不補空白" },
  fill: { name: "智慧補全", idea: "保留你已寫的內容，只補還空著的標題、文字、按鈕與圖片" },
  create: { name: "自由創作", idea: "除了補全，AI 也可以提議新增區塊與元素，你逐項決定要不要" },
};

/** Facts the AI must not invent; it marks them for the author instead. */
export const factKinds = ["address", "phone", "email", "hours", "price", "date", "link", "review", "award", "people", "numbers"] as const;
export const factLabels: Record<(typeof factKinds)[number], string> = {
  address: "地址", phone: "電話", email: "電子郵件", hours: "營業時間", price: "價格", date: "活動日期", link: "連結",
  review: "顧客評價", award: "得獎紀錄", people: "人員資格", numbers: "數據",
};

export const AssetBriefSchema = z.object({
  role: z.enum(["hero", "brand", "product", "space", "illustration", "texture", "decoration", "portfolio-cover", "gallery", "people", "icon"]),
  subject: z.string().trim().min(2).max(60),
  style: z.enum(["photo", "illustration", "graphic"]),
  direction: z.string().trim().max(60),
  color: z.string().trim().max(40),
  light: z.string().trim().max(40),
  material: z.string().trim().max(40),
  subjectPosition: z.enum(["left", "center", "right", "top", "bottom"]),
  negativeSpace: z.enum(["left", "right", "top", "bottom", "none"]),
  ratio: z.enum(["21:9", "16:9", "3:2", "4:3", "1:1", "4:5", "3:4", "9:16"]),
  crop: z.string().trim().max(40),
  mobileCrop: z.string().trim().max(40),
  consistency: z.string().trim().max(60),
  avoid: z.string().trim().max(60),
  // English search words for licensed picture search (subject, then colour, light and mood).
  query: z.string().trim().max(60).optional(),
  // Real products, shops, people and works must be the author's own photos; an AI picture may only
  // stand in as a labelled sketch.
  mustBeReal: z.boolean(),
}).strict();
export type AssetBrief = z.infer<typeof AssetBriefSchema>;

/** Starter sections the AI may propose: none that would need facts (prices, partners, numbers, contact). */
export const proposalTemplates = ["features", "gallery", "collage", "faq", "cta"] as const;
export const ProposalSchema = z.object({
  template: z.enum(proposalTemplates),
  // Why this section helps this site (shown to the author), one short sentence.
  why: z.string().trim().min(4).max(60),
  // Text for the section's text parts, in order (see outline.fill.proposalSlots).
  texts: z.array(z.string().trim().min(1).max(200)).max(12),
  pending: z.array(z.enum(factKinds)).max(6),
}).strict();
export type Proposal = z.infer<typeof ProposalSchema>;

/**
 * The picture brief as the model writes it (few words, inside the 16 KB request); trusted code
 * expands it to the full AssetBrief kept on the draft (smartFill.applyFill).
 */
export const ModelBriefSchema = z.object({
  ref: z.string().regex(/^b\d{1,3}$/),
  alt: z.string().trim().min(2).max(60),
  role: AssetBriefSchema.shape.role,
  subject: AssetBriefSchema.shape.subject,
  style: AssetBriefSchema.shape.style,
  ratio: AssetBriefSchema.shape.ratio,
  // Direction, colour, light and material in one phrase.
  look: z.string().trim().max(60),
  crop: z.string().trim().max(40),
  // English search words: the subject first, then colour, light or mood (e.g. "pour over coffee warm wood morning light").
  query: z.string().trim().max(60),
  mustBeReal: z.boolean(),
}).strict();
export type ModelBrief = z.infer<typeof ModelBriefSchema>;
export const expandBrief = ({ ref: _r, alt: _a, look, crop, query, ...b }: ModelBrief): AssetBrief => ({
  ...b, ...(query ? { query } : {}), direction: look, color: "", light: "", material: "", subjectPosition: "center", negativeSpace: "none",
  crop, mobileCrop: crop, consistency: "", avoid: "",
});

/** What the model may return for blanks (part of the one generation request). */
export const FillAnswerSchema = z.object({
  fill: z.array(z.object({
    ref: z.string().regex(/^b\d{1,3}$/),
    // May come back empty; an empty text is refused for that element only (applyFill).
    text: z.string().trim().max(400),
    pending: z.array(z.enum(factKinds)).max(6),
  }).strict()).max(40),
  imageBriefs: z.array(ModelBriefSchema).max(20),
  // 自由創作 only (empty otherwise): up to two new sections built from starter sections, each with
  // its purpose; the author accepts or rejects each one (proposals.ts).
  proposals: z.array(ProposalSchema).max(2).default([]),
  // A name for the site when the author has not given one (a suggestion, shown, never forced).
  siteName: z.string().trim().max(30).nullable(),
}).strict();
export type FillAnswer = z.infer<typeof FillAnswerSchema>;

/** Where AI content came from, kept on the draft and the site (page.aiContent). */
export const AiContentSchema = z.object({
  kind: z.enum(["text", "image-brief", "proposed"]),
  pending: z.array(z.enum(factKinds)).max(6).optional(),
  brief: AssetBriefSchema.optional(),
}).strict();
export type AiContent = z.infer<typeof AiContentSchema>;


/** Where a licensed picture came from (kept with the picture, shown where required, exported in CREDITS.md). */
const OpenverseCredit = z.object({
  source: z.literal("openverse"),
  id: z.string().uuid(),
  title: z.string().max(120),
  creator: z.string().max(80).nullable(),
  creatorUrl: z.string().url().max(500).nullable(),
  license: z.enum(["cc0", "pdm"]),
  licenseVersion: z.string().max(10).nullable(),
  licenseUrl: z.string().url().max(300).nullable(),
  landingUrl: z.string().url().max(500),
  provider: z.string().max(30),
}).strict();
const onHost = (host: string) => (u: string) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname === host; } catch { return false; } };
// Unsplash License: free use, hotlinked from images.unsplash.com, photographer and Unsplash credited.
const UnsplashCredit = z.object({
  source: z.literal("unsplash"),
  id: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/),
  title: z.string().max(120),
  creator: z.string().max(80),
  creatorUrl: z.string().max(500).refine(onHost("unsplash.com")),
  landingUrl: z.string().max(500).refine(onHost("unsplash.com")),
  imageUrl: z.string().max(700).regex(unsplashImageUrl),
  license: z.literal("unsplash"),
}).strict();
// Logo.dev: the brand's own logo, shown from img.logo.dev; "Logos provided by Logo.dev" on the site.
const LogoCredit = z.object({
  source: z.literal("logodev"),
  domain: z.string().max(100),
  title: z.string().max(60),
  imageUrl: z.string().max(400).regex(logoImageUrl),
  license: z.literal("trademark"),
}).strict();
// OpenAI Images: made for this site on the owner's request.
const GeneratedCredit = z.object({
  source: z.literal("openai"),
  title: z.string().max(120),
  model: z.string().max(40),
  createdAt: z.string().max(40),
  license: z.literal("generated"),
}).strict();
export const AssetCreditSchema = z.discriminatedUnion("source", [OpenverseCredit, UnsplashCredit, LogoCredit, GeneratedCredit]);
export type AssetCredit = z.infer<typeof AssetCreditSchema>;
export type OpenverseAssetCredit = z.infer<typeof OpenverseCredit>;
export const licenseNames: Record<AssetCredit["license"], string> = { cc0: "CC0", pdm: "公有領域", unsplash: "Unsplash 授權", trademark: "品牌標誌", generated: "AI 生成" };
/** One short line for the editor: who, licence, where. */
export function creditWords(c: AssetCredit) {
  if (c.source === "openverse") return { who: c.creator ?? c.title, href: c.landingUrl, licence: licenseNames[c.license], where: "Openverse" };
  if (c.source === "unsplash") return { who: c.creator, href: c.landingUrl, licence: licenseNames.unsplash, where: "Unsplash" };
  if (c.source === "logodev") return { who: c.title, href: "https://logo.dev", licence: licenseNames.trademark, where: "Logo.dev" };
  return { who: "AI 生成", href: null, licence: c.model, where: "OpenAI" };
}
